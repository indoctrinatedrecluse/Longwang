import { CString, FFIType, dlopen, ptr, type Pointer } from "bun:ffi";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type {
	ConflictResolutionStrategy,
	ExtensionLogEntry,
	ExtensionResolutionSummary,
	LicenseTier,
	LongwangExtensionRecord,
} from "../shared/extensionTypes";
import type { LicenseMode } from "../shared/licenseTypes";
import { BUILTIN_EXTENSIONS } from "./builtinExtensions";
import { resolveExtensions } from "./extensionResolver";
import { evalWren } from "./nativeCore";
import type { SqliteStore } from "./sqliteStore";

const TERMINAL_AND_CORE_EXCLUDED_IDS = new Set([
	"longwang.four-seas-conpty",
	"longwang.ui-polyglot-runner",
	"longwang.night-pearl-crdt",
	"longwang.wren-oracles",
]);

export function requiresPaidLicenseForExtension(
	ext: Pick<LongwangExtensionRecord, "id" | "category" | "license">,
): boolean {
	if (ext.category === "language" || ext.category === "theme-helper") {
		return false;
	}
	if (TERMINAL_AND_CORE_EXCLUDED_IDS.has(ext.id)) {
		return false;
	}
	if (ext.license?.requiresPaid === false) {
		return false;
	}
	if (ext.license?.requiresPaid === true) {
		return true;
	}
	return ext.category === "ui-editor" || ext.category === "ui-ide";
}

interface LoadedDllExtension {
	record: LongwangExtensionRecord;
	run: (source: string) => string;
}

function toCString(str: string): { buf: Buffer; ptr: Pointer; byteLen: number } {
	const raw = Buffer.from(str, "utf8");
	const buf = Buffer.allocUnsafe(raw.length + 1);
	raw.copy(buf);
	buf[raw.length] = 0;
	return { buf, ptr: ptr(buf), byteLen: raw.length };
}

export class ExtensionManager {
	private store: SqliteStore;
	private extensions = new Map<string, LongwangExtensionRecord>();
	private dllHandlers = new Map<string, LoadedDllExtension>();
	private logs: ExtensionLogEntry[] = [];
	private userExtDir: string;
	private globalLicenseMode: LicenseMode = "trial";
	private resolution: ExtensionResolutionSummary = {
		strategy: "user-first",
		resolvedCapabilities: {},
		resolvedCommands: [],
		resolvedSnippets: [],
		resolvedLanguages: [],
		resolvedUiSlots: [],
		resolvedGrammars: {},
		conflicts: [],
	};

	constructor(
		store: SqliteStore,
		userExtDir = join(homedir(), ".longwang", "extensions"),
		initialLicenseMode: LicenseMode = "trial",
	) {
		this.store = store;
		this.userExtDir = userExtDir;
		this.globalLicenseMode = initialLicenseMode;
		mkdirSync(this.userExtDir, { recursive: true });
	}

	getGlobalLicenseMode(): LicenseMode {
		return this.globalLicenseMode;
	}

	isPaidLicenseActive(): boolean {
		return (
			this.globalLicenseMode === "user" ||
			this.globalLicenseMode === "dev" ||
			this.globalLicenseMode === "admin"
		);
	}

	setGlobalLicenseMode(mode: LicenseMode) {
		this.globalLicenseMode = mode;
		for (const ext of this.extensions.values()) {
			this.applyLicenseState(ext);
		}
		this.log(
			"longwang.license",
			mode === "trial" ? "warn" : "info",
			mode === "trial"
				? "License mode -> Trial (UI studios locked; languages & terminal active)"
				: `License mode -> ${mode.toUpperCase()} (All UI studios unlocked)`,
		);
		this.recomputeResolution();
		return this.getListAndLogs();
	}

	private log(
		extensionId: string,
		level: ExtensionLogEntry["level"],
		message: string,
	) {
		this.logs.unshift({
			timestamp: new Date().toISOString(),
			extensionId,
			level,
			message,
		});
		if (this.logs.length > 150) {
			this.logs.length = 150;
		}
	}

	private isEnabledInStore(id: string): boolean {
		const saved = this.store.getExtensionEnabled(id);
		return saved === null ? true : saved;
	}

	getStrategy(): ConflictResolutionStrategy {
		const raw = this.store.getSession("extensionStrategy");
		if (
			raw === "user-first" ||
			raw === "native-first" ||
			raw === "builtin-first"
		) {
			return raw;
		}
		return "user-first";
	}

	private recomputeResolution(): void {
		const strategy = this.getStrategy();
		const pins = this.store.getExtensionOverrides();
		this.resolution = resolveExtensions(
			[...this.extensions.values()],
			strategy,
			pins,
		);
		for (const c of this.resolution.conflicts) {
			this.log(
				c.winnerId,
				"warn",
				`Conflict on ${c.key} (${c.contenders.length} contenders) -> ${c.winnerId} (${c.resolutionMode})`,
			);
		}
	}

	private applyLicenseState(record: LongwangExtensionRecord): LongwangExtensionRecord {
		const paidRequired = requiresPaidLicenseForExtension(record);
		const paidActive = this.isPaidLicenseActive();
		const savedLic = this.store.getExtensionLicense(record.id);

		if (paidRequired) {
			const tier: LicenseTier =
				record.license?.tier === "enterprise" ? "enterprise" : "pro";
			const entitled = paidActive && (savedLic ? savedLic.entitled : true);
			record.license = {
				...record.license,
				tier,
				requiresPaid: true,
				entitled,
				featureGate: record.license?.featureGate ?? "paid-studio",
			};
		} else if (savedLic && record.license) {
			record.license = {
				...record.license,
				requiresPaid: false,
				entitled: savedLic.entitled,
				tier: savedLic.tier,
			};
		} else if (record.license) {
			record.license = {
				...record.license,
				requiresPaid: false,
				entitled: true,
			};
		}

		if (record.license && !record.license.entitled) {
			record.status = "license-locked";
		} else if (record.status !== "error") {
			record.status = record.enabled ? "active" : "disabled";
		}
		return record;
	}

	scanAll(workspaceRoot?: string): {
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
		resolution: ExtensionResolutionSummary;
	} {
		this.extensions.clear();
		this.dllHandlers.clear();

		for (const item of BUILTIN_EXTENSIONS) {
			const enabled = this.isEnabledInStore(item.id);
			const rec: LongwangExtensionRecord = {
				...item,
				license: item.license ? { ...item.license } : undefined,
				enabled,
				status: enabled ? "active" : "disabled",
			};
			this.extensions.set(item.id, this.applyLicenseState(rec));
		}
		this.log(
			"longwang.core",
			"info",
			`Loaded ${BUILTIN_EXTENSIONS.length} modular built-in packs.`,
		);

		const dllDirs = [
			resolve(process.cwd(), "native/build/extensions"),
			resolve(import.meta.dir, "../bin/extensions"),
			resolve(dirname(process.execPath), "../Resources/app/bin/extensions"),
			this.userExtDir,
		];
		if (workspaceRoot) {
			dllDirs.push(join(workspaceRoot, ".longwang", "extensions"));
		}

		const visitedDirs = new Set<string>();
		for (const dir of dllDirs) {
			if (visitedDirs.has(dir) || !existsSync(dir)) continue;
			visitedDirs.add(dir);

			let entries: string[] = [];
			try {
				entries = readdirSync(dir);
			} catch {
				continue;
			}

			for (const file of entries) {
				const full = join(dir, file);
				const lower = file.toLowerCase();
				if (lower.endsWith(".dll")) {
					this.loadNativeDllExtension(full);
				} else if (lower.endsWith(".lwext.json") || lower.endsWith(".lwext")) {
					this.loadJsonPackExtension(full);
				}
			}
		}

		this.recomputeResolution();
		return {
			extensions: [...this.extensions.values()],
			logs: [...this.logs],
			resolution: this.resolution,
		};
	}

	private loadNativeDllExtension(dllPath: string): void {
		const fallbackId = `native.${basename(dllPath, ".dll")}`;
		try {
			const lib = dlopen(dllPath, {
				lw_ext_free: { args: [FFIType.ptr], returns: FFIType.void },
				lw_ext_manifest: { args: [], returns: FFIType.ptr },
				lw_ext_run: { args: [FFIType.ptr, FFIType.u64], returns: FFIType.ptr },
			});

			const manifestPtr = lib.symbols.lw_ext_manifest() as Pointer | null;
			if (!manifestPtr) throw new Error("lw_ext_manifest returned null");
			const manifest = JSON.parse(new CString(manifestPtr).toString()) as {
				id: string;
				name: string;
				hanzi?: string;
				version: string;
				author: string;
				description: string;
				priority?: number;
				provides?: string[];
				activationEvents?: string[];
				capabilities?: string[];
			};

			const enabled = this.isEnabledInStore(manifest.id);
			const record: LongwangExtensionRecord = {
				id: manifest.id,
				name: manifest.name,
				hanzi: manifest.hanzi,
				version: manifest.version ?? "1.0.0",
				author: manifest.author ?? "Native DLL",
				description: manifest.description ?? "",
				kind: "native-dll",
				priority: manifest.priority ?? 150,
				sourcePath: dllPath,
				enabled,
				status: enabled ? "active" : "disabled",
				activationEvents: manifest.activationEvents ?? ["onLanguage:cpp"],
				provides: manifest.provides ?? ["auditor:cpp"],
				capabilities: manifest.capabilities ?? ["native-dll"],
			};

			this.extensions.set(record.id, record);
			this.dllHandlers.set(record.id, {
				record,
				run: (source: string) => {
					const c = toCString(source);
					const resPtr = lib.symbols.lw_ext_run(c.ptr, c.byteLen) as Pointer | null;
					if (!resPtr) return "";
					try {
						return new CString(resPtr).toString();
					} finally {
						lib.symbols.lw_ext_free(resPtr);
					}
				},
			});
			this.log(record.id, "info", `Loaded native DLL plugin from ${dllPath}`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.extensions.set(fallbackId, {
				id: fallbackId,
				name: basename(dllPath),
				version: "0.0.0",
				author: "Unknown",
				description: "Failed to load native DLL extension.",
				kind: "native-dll",
				priority: 0,
				sourcePath: dllPath,
				enabled: false,
				status: "error",
				error: msg,
				activationEvents: [],
				provides: [],
				capabilities: [],
			});
			this.log(fallbackId, "error", `Failed loading ${dllPath}: ${msg}`);
		}
	}

	private loadJsonPackExtension(filePath: string): void {
		const fallbackId = `pack.${basename(filePath)}`;
		try {
			const parsed = JSON.parse(
				readFileSync(filePath, "utf8"),
			) as Partial<LongwangExtensionRecord>;
			const id = parsed.id ?? fallbackId;
			const enabled = this.isEnabledInStore(id);
			const record: LongwangExtensionRecord = {
				id,
				name: parsed.name ?? basename(filePath),
				hanzi: parsed.hanzi,
				version: parsed.version ?? "1.0.0",
				author: parsed.author ?? "Community",
				description: parsed.description ?? "Longwang .lwext extension pack",
				kind: "lwext-pack",
				category: parsed.category,
				license: parsed.license,
				priority: parsed.priority ?? 200,
				sourcePath: filePath,
				enabled,
				status: enabled ? "active" : "disabled",
				activationEvents: parsed.activationEvents ?? ["onStartup"],
				provides: parsed.provides ?? [],
				capabilities: parsed.capabilities ?? ["lwext-pack"],
				contributions: parsed.contributions,
			};
			this.extensions.set(id, this.applyLicenseState(record));
			this.log(id, "info", `Loaded .lwext pack from ${filePath}`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.extensions.set(fallbackId, {
				id: fallbackId,
				name: basename(filePath),
				version: "0.0.0",
				author: "Unknown",
				description: "Invalid .lwext manifest JSON.",
				kind: "lwext-pack",
				priority: 0,
				sourcePath: filePath,
				enabled: false,
				status: "error",
				error: msg,
				activationEvents: [],
				provides: [],
				capabilities: [],
			});
			this.log(fallbackId, "error", `Manifest error in ${filePath}: ${msg}`);
		}
	}

	setEnabled(id: string, enabled: boolean) {
		this.store.setExtensionEnabled(id, enabled);
		const existing = this.extensions.get(id);
		if (existing && existing.status !== "error") {
			existing.enabled = enabled;
			this.applyLicenseState(existing);
			this.log(id, "info", enabled ? "Extension enabled" : "Extension disabled");
		}
		this.recomputeResolution();
		return this.getListAndLogs();
	}

	setLicense(id: string, entitled: boolean, tier?: LicenseTier, licenseKey?: string) {
		const existing = this.extensions.get(id);
		const resolvedTier = tier ?? existing?.license?.tier ?? "pro";
		this.store.setExtensionLicense(id, entitled, resolvedTier, licenseKey);
		if (existing) {
			existing.license = {
				...(existing.license ?? { tier: resolvedTier, entitled }),
				tier: resolvedTier,
				entitled,
			};
			this.applyLicenseState(existing);
			this.log(
				id,
				entitled ? "info" : "warn",
				entitled
					? `License activated (${resolvedTier})`
					: `Extension license locked (${resolvedTier})`,
			);
		}
		this.recomputeResolution();
		return this.getListAndLogs();
	}

	setStrategy(strategy: ConflictResolutionStrategy) {
		this.store.setSession("extensionStrategy", strategy);
		this.log("longwang.resolver", "info", `Conflict strategy -> ${strategy}`);
		this.recomputeResolution();
		return this.getListAndLogs();
	}

	pinConflictWinner(conflictKey: string, winnerId: string | null) {
		this.store.setExtensionOverride(conflictKey, winnerId);
		this.log(
			winnerId ?? "longwang.resolver",
			"info",
			winnerId
				? `Pinned ${winnerId} for ${conflictKey}`
				: `Cleared override for ${conflictKey}`,
		);
		this.recomputeResolution();
		return this.getListAndLogs();
	}

	isCapabilityEnabled(capability: string): boolean {
		return Boolean(this.resolution.resolvedCapabilities[capability]);
	}

	runExtension(
		id: string,
		bufferText: string,
		commandId?: string,
	): { ok: boolean; output: string; transformedText?: string } {
		const ext = this.extensions.get(id);
		if (!ext || !ext.enabled) {
			return { ok: false, output: `Extension ${id} is disabled or not found.` };
		}
		if (ext.license && !ext.license.entitled) {
			return {
				ok: false,
				output: `Extension ${id} is license-locked (${ext.license.tier}). Unlock it in Extension Manager.`,
			};
		}

		const dll = this.dllHandlers.get(id);
		if (dll) {
			const output = dll.run(bufferText);
			this.log(id, "info", `Executed native DLL hook (${bufferText.length} chars)`);
			return { ok: true, output };
		}

		const cmd =
			ext.contributions?.commands?.find((c) => !commandId || c.id === commandId) ??
			ext.contributions?.commands?.[0];
		if (cmd?.wrenScript) {
			const res = evalWren(cmd.wrenScript, bufferText);
			this.log(
				id,
				res.ok ? "info" : "error",
				`Executed .lwext command "${cmd.title}"`,
			);
			return {
				ok: res.ok,
				output: res.ok ? res.output : res.error,
				transformedText: res.hasTransform ? res.transformedText : undefined,
			};
		}

		return { ok: false, output: `Extension ${id} has no runnable command.` };
	}

	createSampleLwextPack(name: string) {
		const slug =
			name
				.toLowerCase()
				.replace(/[^a-z0-9-]+/g, "-")
				.replace(/^-|-$/g, "") || "custom-dragon-pack";
		const filePath = join(this.userExtDir, `${slug}.lwext.json`);
		const sample = {
			id: `user.${slug}`,
			name: name.trim() || "Custom Dragon Pack",
			hanzi: "龍印擴展",
			version: "1.0.0",
			author: "User",
			priority: 200,
			description:
				"User-authored .lwext pack adding a C++23 command and custom benchmark snippet.",
			activationEvents: ["onLanguage:cpp"],
			provides: ["snippets:cpp"],
			capabilities: ["lwext-pack", "wren-command", "snippets"],
			contributions: {
				commands: [
					{
						id: "header-guard",
						title: "Insert #pragma once & Longwang Banner",
						wrenScript: `if (!Editor.text.startsWith("#pragma once")) {\n  Editor.setText("#pragma once\\n// Forged in Longwang\\n\\n" + Editor.text)\n}\nSystem.print("Checked #pragma once guard.")`,
					},
				],
				snippets: [
					{
						label: "lw-bench",
						detail: "C++23 steady_clock benchmark scope",
						languages: ["cpp"],
						body: "const auto t0 = std::chrono::steady_clock::now();\n${1}\nconst auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - t0).count();\n",
					},
				],
			},
		};
		writeFileSync(filePath, JSON.stringify(sample, null, 2), "utf8");
		this.log(sample.id, "info", `Created new .lwext pack at ${filePath}`);
		return {
			ok: true,
			filePath,
			...this.scanAll(),
		};
	}

	getListAndLogs(): {
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
		userExtDir: string;
		resolution: ExtensionResolutionSummary;
	} {
		return {
			extensions: [...this.extensions.values()],
			logs: [...this.logs],
			userExtDir: this.userExtDir,
			resolution: this.resolution,
		};
	}
}
