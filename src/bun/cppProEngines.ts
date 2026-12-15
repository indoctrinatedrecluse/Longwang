import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { listWorkspaceFiles } from "./nativeCore";
import { resolveToolchains } from "./toolchainResolver";

export interface SanitizerCrashFrame {
	frameIdx: number;
	fn: string;
	filePath?: string;
	line?: number;
}

export interface SanitizerRunResult {
	ok: boolean;
	sanitizerKind: "asan+ubsan" | "asan" | "none";
	exitCode: number;
	summary: string;
	frames: SanitizerCrashFrame[];
	rawOutput: string;
}

export interface CppModuleEdge {
	file: string;
	exportsModule?: string;
	imports: string[];
}

export interface TemplateErrorChain {
	rootMessage: string;
	steps: Array<{ file: string; line: number; detail: string }>;
}

export interface CppPackageAuditItem {
	manager: "vcpkg" | "conan";
	name: string;
	version?: string;
	sourceFile: string;
}

export function unwindCppTemplateErrors(rawStderr: string): TemplateErrorChain[] {
	const lines = (rawStderr ?? "").replace(/\r\n/g, "\n").split("\n");
	const chains: TemplateErrorChain[] = [];
	let current: TemplateErrorChain | null = null;

	for (const line of lines) {
		const locMatch = /^(.+?):(\d+):(?:\d+:)?\s*(error|required from here|in instantiation of|note):\s*(.+)$/i.exec(
			line.trim(),
		);
		if (locMatch) {
			const [, file, lnStr, kind, detail] = locMatch;
			const ln = Number.parseInt(lnStr, 10) || 1;
			if (kind.toLowerCase() === "error") {
				if (current) chains.push(current);
				current = {
					rootMessage: `${path.basename(file)}:${ln}: ${detail}`,
					steps: [{ file, line: ln, detail }],
				};
			} else if (current) {
				current.steps.push({ file, line: ln, detail: `${kind}: ${detail}` });
			}
		} else if (/see reference to (?:function|class) template instantiation/i.test(line) && current) {
			current.steps.push({ file: "", line: 0, detail: line.trim() });
		}
	}
	if (current) chains.push(current);
	return chains;
}

export function parseSanitizerOutput(rawOutput: string): {
	summary: string;
	frames: SanitizerCrashFrame[];
} {
	const lines = (rawOutput ?? "").replace(/\r\n/g, "\n").split("\n");
	let summary = "";
	const frames: SanitizerCrashFrame[] = [];

	for (const line of lines) {
		if (
			!summary &&
			/(ERROR:\s*(?:AddressSanitizer|LeakSanitizer|UndefinedBehaviorSanitizer)|runtime error:)/i.test(line)
		) {
			summary = line.trim();
		}
		const frameMatch = /^\s*#(\d+)\s+0x[0-9a-f]+\s+in\s+([^\s]+(?:\([^)]*\))?)\s+(.+?):(\d+)/i.exec(
			line,
		);
		if (frameMatch) {
			frames.push({
				frameIdx: Number.parseInt(frameMatch[1], 10),
				fn: frameMatch[2],
				filePath: frameMatch[3],
				line: Number.parseInt(frameMatch[4], 10),
			});
		}
	}
	return { summary: summary || "No sanitizer fault signature detected.", frames };
}

export async function runCppWithSanitizer(params: {
	filePath: string;
	cppStandard?: "c++23" | "c++20" | "c++17";
	preferredCompilerId?: string;
}): Promise<SanitizerRunResult> {
	const compilers = resolveToolchains().compilers;
	const chosen =
		compilers.find((c) => c.id === params.preferredCompilerId) ??
		compilers.find((c) => c.kind === "clang" || c.kind === "mingw") ??
		compilers[0];
	if (!chosen) {
		return {
			ok: false,
			sanitizerKind: "none",
			exitCode: -1,
			summary: "No C++ compiler detected on host.",
			frames: [],
			rawOutput: "",
		};
	}

	const scratch = path.join(tmpdir(), "longwang-san");
	mkdirSync(scratch, { recursive: true });
	const outExe = path.join(scratch, `san_${Date.now()}.exe`);
	const stdFlag =
		chosen.kind === "msvc"
			? `/std:${params.cppStandard ?? "c++23"}`
			: `-std=${params.cppStandard ?? "c++23"}`;
	const sanFlags =
		chosen.kind === "msvc"
			? ["/fsanitize=address", "/Zi", "/EHsc", params.filePath, `/Fe:${outExe}`]
			: [stdFlag, "-O1", "-g", "-fsanitize=address,undefined", "-fno-omit-frame-pointer", params.filePath, "-o", outExe];

	const compile = Bun.spawnSync([chosen.cxxPath, ...sanFlags], {
		cwd: path.dirname(params.filePath),
		stdout: "pipe",
		stderr: "pipe",
	});
	const compileLog = `${new TextDecoder().decode(compile.stdout)}\n${new TextDecoder().decode(compile.stderr)}`.trim();
	if (compile.exitCode !== 0) {
		return {
			ok: false,
			sanitizerKind: chosen.kind === "msvc" ? "asan" : "asan+ubsan",
			exitCode: compile.exitCode,
			summary: "Sanitizer build failed.",
			frames: [],
			rawOutput: compileLog,
		};
	}

	const run = Bun.spawnSync([outExe], {
		cwd: path.dirname(params.filePath),
		stdout: "pipe",
		stderr: "pipe",
	});
	const combined = `${new TextDecoder().decode(run.stdout)}\n${new TextDecoder().decode(run.stderr)}`.trim();
	const parsed = parseSanitizerOutput(combined);
	return {
		ok: run.exitCode === 0,
		sanitizerKind: chosen.kind === "msvc" ? "asan" : "asan+ubsan",
		exitCode: run.exitCode,
		summary: run.exitCode === 0 ? "Clean execution under sanitizer (0 faults)" : parsed.summary,
		frames: parsed.frames,
		rawOutput: combined,
	};
}

export function scanCppModuleGraph(rootPath: string): CppModuleEdge[] {
	const files = listWorkspaceFiles(rootPath, 3000).filter((f) =>
		/\.(ixx|cppm|mpp|cpp|cc|cxx)$/i.test(f),
	);
	const edges: CppModuleEdge[] = [];
	for (const rel of files.slice(0, 400)) {
		try {
			const text = readFileSync(path.join(rootPath, rel), "utf8");
			const exp = /^\s*export\s+module\s+([A-Za-z_][\w.:]*)\s*;/m.exec(text)?.[1];
			const imps: string[] = [];
			const impRe = /^\s*(?:export\s+)?import\s+([A-Za-z_<"][\w.:>"\/-]*)\s*;/gm;
			let m: RegExpExecArray | null;
			while ((m = impRe.exec(text)) !== null) {
				imps.push(m[1]);
			}
			if (exp || imps.length > 0) {
				edges.push({ file: rel, exportsModule: exp, imports: imps });
			}
		} catch {}
	}
	return edges;
}

export function inspectCppPackages(rootPath: string): {
	vcpkgExe: string | null;
	conanExe: string | null;
	packages: CppPackageAuditItem[];
} {
	const vcpkgExe = Bun.which("vcpkg");
	const conanExe = Bun.which("conan");
	const packages: CppPackageAuditItem[] = [];

	const vcpkgJson = path.join(rootPath, "vcpkg.json");
	if (existsSync(vcpkgJson)) {
		try {
			const parsed = JSON.parse(readFileSync(vcpkgJson, "utf8"));
			for (const dep of parsed.dependencies ?? []) {
				const name = typeof dep === "string" ? dep : dep?.name;
				if (name) {
					packages.push({
						manager: "vcpkg",
						name: String(name),
						version: typeof dep === "object" ? dep["version>="] : undefined,
						sourceFile: "vcpkg.json",
					});
				}
			}
		} catch {}
	}

	const conanTxt = path.join(rootPath, "conanfile.txt");
	if (existsSync(conanTxt)) {
		try {
			const lines = readFileSync(conanTxt, "utf8").split(/\r?\n/);
			let inReqs = false;
			for (const line of lines) {
				const t = line.trim();
				if (t.startsWith("[")) {
					inReqs = t.toLowerCase() === "[requires]";
					continue;
				}
				if (inReqs && t && !t.startsWith("#")) {
					const [name, version] = t.split("/");
					packages.push({ manager: "conan", name, version, sourceFile: "conanfile.txt" });
				}
			}
		} catch {}
	}

	return { vcpkgExe, conanExe, packages };
}

export function writeDotClangTidy(rootPath: string, preset: "modernize" | "strict" | "llvm"): string {
	const checks =
		preset === "strict"
			? "cppcoreguidelines-*,modernize-*,performance-*,bugprone-*,readability-*"
			: preset === "llvm"
				? "llvm-*,modernize-*,bugprone-*"
				: "modernize-*,performance-*,bugprone-*";
	const content = `Checks: '${checks}'\nWarningsAsErrors: ''\nHeaderFilterRegex: '.*'\nFormatStyle: file\n`;
	const target = path.join(rootPath, ".clang-tidy");
	writeFileSync(target, content, "utf8");
	return target;
}
