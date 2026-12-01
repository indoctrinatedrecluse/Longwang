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
	ExtensionLogEntry,
	LongwangExtensionRecord,
} from "../shared/extensionTypes";
import { evalWren } from "./nativeCore";
import type { SqliteStore } from "./sqliteStore";

interface LoadedDllExtension {
	record: LongwangExtensionRecord;
	run: (source: string) => string;
}

const BUILTIN_EXTENSIONS: Omit<LongwangExtensionRecord, "enabled" | "status">[] = [
	{
		id: "longwang.cpp-dragon-kiln",
		name: "Dragon Kiln C/C++23 IDE",
		hanzi: "龍窯鍛造",
		version: "0.2.0",
		author: "Longwang Core",
		description:
			"CMake + Ninja + MSVC/Clangd orchestration, CTest runner, clang-format, header/source swap, and native C++23 outline.",
		kind: "builtin",
		sourcePath: "builtin://cpp-dragon-kiln",
		capabilities: ["cmake", "msvc", "clangd", "clang-format", "cpp-outline"],
	},
	{
		id: "longwang.wren-oracles",
		name: "Wren 0.4.0 Buffer Oracles",
		hanzi: "神文腳本",
		version: "0.2.0",
		author: "Longwang Core",
		description:
			"Embedded Wren scripting VM with live Editor bindings for buffer inspection and transformations.",
		kind: "builtin",
		sourcePath: "builtin://wren-oracles",
		capabilities: ["wren-vm", "buffer-transform"],
	},
	{
		id: "longwang.night-pearl-crdt",
		name: "Night-Pearl Loro CRDT & Piece Table",
		hanzi: "夜明珠歷",
		version: "0.2.0",
		author: "Longwang Core",
		description:
			"Native C++23 memory-mapped Piece Table paired with Loro CRDT binary time-travel checkpoints.",
		kind: "builtin",
		sourcePath: "builtin://night-pearl-crdt",
		capabilities: ["piece-table", "loro-crdt", "snapshots"],
	},
	{
		id: "longwang.four-seas-conpty",
		name: "Four Seas ConPTY Shell",
		hanzi: "四海終端",
		version: "0.2.0",
		author: "Longwang Core",
		description:
			"Native Windows PseudoConsole terminal host with non-blocking ring-buffered I/O.",
		kind: "builtin",
		sourcePath: "builtin://four-seas-conpty",
		capabilities: ["conpty", "terminal"],
	},
	{
		id: "longwang.dragon-snippets",
		name: "Dragon Polyglot & C++23 Snippets",
		hanzi: "龍紋代碼段",
		version: "0.2.0",
		author: "Longwang Core",
		description:
			"C++23 (std::expected, std::jthread, concepts, CMakeLists) and TypeScript smart completion snippets.",
		kind: "builtin",
		sourcePath: "builtin://dragon-snippets",
		capabilities: ["snippets", "autocomplete"],
		contributions: {
			snippets: [
				{
					label: "cpp23-main",
					detail: "C++23 <print> entrypoint",
					languages: ["cpp", "c"],
					body: "#include <print>\n\nint main() {\n\tstd::println(\"Longwang C++23 ready\");\n\treturn 0;\n}\n",
				},
				{
					label: "cpp23-class",
					detail: "C++23 rule-of-zero class template",
					languages: ["cpp"],
					body: "class ${1:DragonEntity} {\npublic:\n\texplicit ${1:DragonEntity}() = default;\n\nprivate:\n\t${2}\n};\n",
				},
				{
					label: "cpp23-jthread",
					detail: "C++23 std::jthread stop_token worker",
					languages: ["cpp"],
					body: "std::jthread worker([](std::stop_token st) {\n\twhile (!st.stop_requested()) {\n\t\t${1}\n\t}\n});\n",
				},
				{
					label: "cpp23-expected",
					detail: "C++23 std::expected return function",
					languages: ["cpp"],
					body: "std::expected<${1:int}, std::string> ${2:compute}() {\n\treturn ${3:0};\n}\n",
				},
			],
		},
	},
];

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

	constructor(store: SqliteStore, userExtDir = join(homedir(), ".longwang", "extensions")) {
		this.store = store;
		this.userExtDir = userExtDir;
		mkdirSync(this.userExtDir, { recursive: true });
	}

	private log(extensionId: string, level: ExtensionLogEntry["level"], message: string) {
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

	scanAll(workspaceRoot?: string): {
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
	} {
		this.extensions.clear();
		this.dllHandlers.clear();

		// 1. Built-in modular packs
		for (const item of BUILTIN_EXTENSIONS) {
			const enabled = this.isEnabledInStore(item.id);
			this.extensions.set(item.id, {
				...item,
				enabled,
				status: enabled ? "active" : "disabled",
			});
		}
		this.log("longwang.core", "info", `Loaded ${BUILTIN_EXTENSIONS.length} built-in extension packs.`);

		// 2. Scan native DLL extension folders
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

		return {
			extensions: [...this.extensions.values()],
			logs: [...this.logs],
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
				sourcePath: dllPath,
				enabled,
				status: enabled ? "active" : "disabled",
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
			this.log(record.id, "info", `Loaded native C++23 DLL plugin from ${dllPath}`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.extensions.set(fallbackId, {
				id: fallbackId,
				name: basename(dllPath),
				version: "0.0.0",
				author: "Unknown",
				description: "Failed to load native DLL extension.",
				kind: "native-dll",
				sourcePath: dllPath,
				enabled: false,
				status: "error",
				error: msg,
				capabilities: [],
			});
			this.log(fallbackId, "error", `Failed loading ${dllPath}: ${msg}`);
		}
	}

	private loadJsonPackExtension(filePath: string): void {
		const fallbackId = `pack.${basename(filePath)}`;
		try {
			const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<LongwangExtensionRecord>;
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
				sourcePath: filePath,
				enabled,
				status: enabled ? "active" : "disabled",
				capabilities: parsed.capabilities ?? ["lwext-pack"],
				contributions: parsed.contributions,
			};
			this.extensions.set(id, record);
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
				sourcePath: filePath,
				enabled: false,
				status: "error",
				error: msg,
				capabilities: [],
			});
			this.log(fallbackId, "error", `Manifest error in ${filePath}: ${msg}`);
		}
	}

	setEnabled(id: string, enabled: boolean): {
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
	} {
		this.store.setExtensionEnabled(id, enabled);
		const existing = this.extensions.get(id);
		if (existing && existing.status !== "error") {
			existing.enabled = enabled;
			existing.status = enabled ? "active" : "disabled";
			this.log(id, "info", enabled ? "Extension enabled" : "Extension disabled");
		}
		return {
			extensions: [...this.extensions.values()],
			logs: [...this.logs],
		};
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
			this.log(id, res.ok ? "info" : "error", `Executed .lwext command "${cmd.title}"`);
			return {
				ok: res.ok,
				output: res.ok ? res.output : res.error,
				transformedText: res.hasTransform ? res.transformedText : undefined,
			};
		}

		return { ok: false, output: `Extension ${id} has no runnable command.` };
	}

	createSampleLwextPack(name: string): {
		ok: boolean;
		filePath: string;
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
	} {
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
			description: "User-authored .lwext extension pack with a Wren buffer command and C++23 snippet.",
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
		const scanned = this.scanAll();
		return { ok: true, filePath, ...scanned };
	}

	getListAndLogs(): {
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
		userExtDir: string;
	} {
		return {
			extensions: [...this.extensions.values()],
			logs: [...this.logs],
			userExtDir: this.userExtDir,
		};
	}
}
