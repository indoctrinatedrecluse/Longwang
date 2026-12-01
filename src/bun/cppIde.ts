import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import type {
	CppBuildResult,
	CppDiagnosticItem,
	CppProjectInfo,
	CppSymbolLocation,
	CppToolchainInfo,
	LspDiagnostic,
} from "../shared/rpcSchema";
import { getCppOutline, listWorkspaceFiles } from "./nativeCore";

function findVsInstallPath(): string | null {
	const vswhere =
		"C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe";
	if (!existsSync(vswhere)) return null;
	try {
		const res = Bun.spawnSync([
			vswhere,
			"-latest",
			"-property",
			"installationPath",
		]);
		const out = res.stdout.toString().trim();
		return out.length > 0 && existsSync(out) ? out : null;
	} catch {
		return null;
	}
}

export function detectCppToolchain(): CppToolchainInfo {
	const vsPath = findVsInstallPath();
	let cmakePath = Bun.which("cmake");
	let ninjaPath = Bun.which("ninja");
	let ctestPath = Bun.which("ctest");
	let clangFormatPath = Bun.which("clang-format");
	let clangdPath = Bun.which("clangd");
	let vcvarsPath: string | null = null;
	const gppPath = Bun.which("g++");

	if (vsPath) {
		const vc = join(vsPath, "VC\\Auxiliary\\Build\\vcvars64.bat");
		if (existsSync(vc)) vcvarsPath = vc;

		const vsCmake = join(
			vsPath,
			"Common7\\IDE\\CommonExtensions\\Microsoft\\CMake\\CMake\\bin\\cmake.exe",
		);
		if (!cmakePath && existsSync(vsCmake)) cmakePath = vsCmake;

		const vsCtest = join(
			vsPath,
			"Common7\\IDE\\CommonExtensions\\Microsoft\\CMake\\CMake\\bin\\ctest.exe",
		);
		if (!ctestPath && existsSync(vsCtest)) ctestPath = vsCtest;

		const vsNinja = join(
			vsPath,
			"Common7\\IDE\\CommonExtensions\\Microsoft\\CMake\\Ninja\\ninja.exe",
		);
		if (!ninjaPath && existsSync(vsNinja)) ninjaPath = vsNinja;

		const vsClangFormat = join(
			vsPath,
			"VC\\Tools\\Llvm\\x64\\bin\\clang-format.exe",
		);
		if (!clangFormatPath && existsSync(vsClangFormat)) {
			clangFormatPath = vsClangFormat;
		}

		const vsClangd = join(vsPath, "VC\\Tools\\Llvm\\x64\\bin\\clangd.exe");
		if (!clangdPath && existsSync(vsClangd)) {
			clangdPath = vsClangd;
		}
	}

	return {
		vsPath,
		vcvarsPath,
		cmakePath,
		ninjaPath,
		ctestPath,
		clangFormatPath,
		clangdPath,
		gppPath,
	};
}

function findCMakeRoot(workspaceRoot: string): string | null {
	const direct = join(workspaceRoot, "CMakeLists.txt");
	if (existsSync(direct)) return workspaceRoot;
	const nativeSub = join(workspaceRoot, "native", "CMakeLists.txt");
	if (existsSync(nativeSub)) return join(workspaceRoot, "native");
	return null;
}

function parseCMakeTargets(cmakeListsPath: string): {
	targets: string[];
	hasTests: boolean;
} {
	try {
		const content = readFileSync(cmakeListsPath, "utf8");
		const targets = new Set<string>();
		const reTarget =
			/\b(?:add_executable|add_library)\s*\(\s*([A-Za-z0-9_.-]+)/g;
		let m: RegExpExecArray | null;
		while ((m = reTarget.exec(content)) !== null) {
			targets.add(m[1]);
		}
		const hasTests =
			/\benable_testing\s*\(/.test(content) || /\badd_test\s*\(/.test(content);
		return { targets: [...targets], hasTests };
	} catch {
		return { targets: [], hasTests: false };
	}
}

function findExecutablesInBuild(buildDir: string): string[] {
	if (!existsSync(buildDir)) return [];
	const results: string[] = [];
	try {
		for (const entry of readdirSync(buildDir, { withFileTypes: true })) {
			if (entry.isFile() && entry.name.toLowerCase().endsWith(".exe")) {
				results.push(join(buildDir, entry.name));
			}
		}
	} catch {}
	return results;
}

export function inspectCppWorkspace(workspaceRoot: string): CppProjectInfo {
	const toolchain = detectCppToolchain();
	const cmakeRoot = findCMakeRoot(workspaceRoot);
	const buildDir = cmakeRoot ? join(cmakeRoot, "build") : null;
	const parsed = cmakeRoot
		? parseCMakeTargets(join(cmakeRoot, "CMakeLists.txt"))
		: { targets: [], hasTests: false };

	const compileCommandsExists =
		existsSync(join(workspaceRoot, "compile_commands.json")) ||
		(buildDir ? existsSync(join(buildDir, "compile_commands.json")) : false);

	return {
		toolchain,
		cmakeRoot,
		buildDir,
		hasCMake: cmakeRoot !== null,
		hasClangFormatConfig: existsSync(join(workspaceRoot, ".clang-format")),
		hasCompileCommands: compileCommandsExists,
		hasTests: parsed.hasTests,
		targets: parsed.targets,
		executables: buildDir ? findExecutablesInBuild(buildDir) : [],
	};
}

export function parseCompilerDiagnostics(
	output: string,
	baseDir: string,
): CppDiagnosticItem[] {
	const items: CppDiagnosticItem[] = [];
	const seen = new Set<string>();

	// MSVC format: D:\path\file.cpp(69,12): error C2653: message
	const msvcRe =
		/^([A-Za-z]:[^(\r\n]+|[^(\r\n]+)\((\d+)(?:,(\d+))?\)\s*:\s*(fatal error|error|warning|note)\s*([A-Z]*\d*)\s*:\s*(.+)$/gm;
	let m: RegExpExecArray | null;
	while ((m = msvcRe.exec(output)) !== null) {
		const rawPath = m[1].trim();
		const filePath = resolve(baseDir, rawPath);
		const line = Math.max(1, Number(m[2]));
		const col = Math.max(1, Number(m[3] ?? "1"));
		const sevRaw = m[4].toLowerCase();
		const severity: CppDiagnosticItem["severity"] = sevRaw.includes("error")
			? "error"
			: sevRaw.includes("warn")
				? "warning"
				: "info";
		const code = m[5]?.trim();
		const msg = code ? `${code}: ${m[6].trim()}` : m[6].trim();
		const key = `${filePath}:${line}:${col}:${msg}`;
		if (!seen.has(key)) {
			seen.add(key);
			items.push({ filePath, line, col, severity, message: msg });
		}
	}

	// Clang / GCC format: file.cpp:69:12: error: message
	const gccRe =
		/^([A-Za-z]:[^:\r\n]+|[^:\r\n]+\.(?:c|cc|cpp|cxx|h|hpp|hxx)):(\d+):(\d+):\s*(fatal error|error|warning|note):\s*(.+)$/gm;
	while ((m = gccRe.exec(output)) !== null) {
		const filePath = resolve(baseDir, m[1].trim());
		const line = Math.max(1, Number(m[2]));
		const col = Math.max(1, Number(m[3]));
		const sevRaw = m[4].toLowerCase();
		const severity: CppDiagnosticItem["severity"] = sevRaw.includes("error")
			? "error"
			: sevRaw.includes("warn")
				? "warning"
				: "info";
		const msg = m[5].trim();
		const key = `${filePath}:${line}:${col}:${msg}`;
		if (!seen.has(key)) {
			seen.add(key);
			items.push({ filePath, line, col, severity, message: msg });
		}
	}

	return items;
}

export function groupCppDiagnosticsByFile(
	items: CppDiagnosticItem[],
): Record<string, LspDiagnostic[]> {
	const map: Record<string, LspDiagnostic[]> = {};
	for (const item of items) {
		if (!map[item.filePath]) map[item.filePath] = [];
		map[item.filePath].push({
			line: item.line - 1,
			col: item.col - 1,
			endLine: item.line - 1,
			endCol: item.col,
			severity: item.severity,
			message: item.message,
			source: "C++23 Compiler",
		});
	}
	return map;
}

async function runInVcEnv(cmdLine: string, cwd: string): Promise<{
	exitCode: number;
	output: string;
}> {
	const tc = detectCppToolchain();
	const wrapped = tc.vcvarsPath
		? `call "${tc.vcvarsPath}" > nul && ${cmdLine}`
		: cmdLine;
	const proc = Bun.spawn(["cmd.exe", "/c", wrapped], {
		cwd,
		stdout: "pipe",
		stderr: "pipe",
	});
	const [stdoutText, stderrText, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return {
		exitCode,
		output: [stdoutText, stderrText].filter(Boolean).join("\n"),
	};
}

export async function buildCppWorkspace(
	workspaceRoot: string,
	config: "Debug" | "Release" | "RelWithDebInfo",
	target?: string,
): Promise<CppBuildResult> {
	const t0 = performance.now();
	const info = inspectCppWorkspace(workspaceRoot);
	if (!info.cmakeRoot || !info.buildDir || !info.toolchain.cmakePath) {
		return {
			ok: false,
			exitCode: 1,
			elapsedMs: 0,
			output: "CMakeLists.txt or CMake executable not found.",
			diagnostics: [],
			executables: [],
		};
	}

	const cmake = info.toolchain.cmakePath;
	const ninjaFlag = info.toolchain.ninjaPath
		? `-G Ninja -DCMAKE_MAKE_PROGRAM="${info.toolchain.ninjaPath}"`
		: "";
	const targetFlag = target ? `--target ${target}` : "";

	const cmd = [
		`"${cmake}" -S "${info.cmakeRoot}" -B "${info.buildDir}" ${ninjaFlag} -DCMAKE_BUILD_TYPE=${config} -DCMAKE_EXPORT_COMPILE_COMMANDS=ON`,
		`"${cmake}" --build "${info.buildDir}" --config ${config} ${targetFlag}`,
	].join(" && ");

	const { exitCode, output } = await runInVcEnv(cmd, info.cmakeRoot);

	// Mirror compile_commands.json to workspaceRoot for clangd discovery
	const ccSrc = join(info.buildDir, "compile_commands.json");
	const ccDest = join(workspaceRoot, "compile_commands.json");
	if (existsSync(ccSrc) && ccSrc !== ccDest) {
		try {
			copyFileSync(ccSrc, ccDest);
		} catch {}
	}

	const diagnostics = parseCompilerDiagnostics(output, info.cmakeRoot);
	return {
		ok: exitCode === 0,
		exitCode,
		elapsedMs: Math.round(performance.now() - t0),
		output,
		diagnostics,
		executables: findExecutablesInBuild(info.buildDir),
	};
}

export async function runCppCTests(
	workspaceRoot: string,
): Promise<CppBuildResult> {
	const t0 = performance.now();
	const info = inspectCppWorkspace(workspaceRoot);
	if (!info.buildDir || !info.toolchain.ctestPath) {
		return {
			ok: false,
			exitCode: 1,
			elapsedMs: 0,
			output: "CTest or build directory not found. Run Build first.",
			diagnostics: [],
			executables: [],
		};
	}
	const { exitCode, output } = await runInVcEnv(
		`"${info.toolchain.ctestPath}" --test-dir "${info.buildDir}" --output-on-failure`,
		info.cmakeRoot ?? workspaceRoot,
	);
	return {
		ok: exitCode === 0,
		exitCode,
		elapsedMs: Math.round(performance.now() - t0),
		output,
		diagnostics: [],
		executables: findExecutablesInBuild(info.buildDir),
	};
}

export async function compileAndRunSingleCpp(
	filePath: string,
): Promise<CppBuildResult> {
	const t0 = performance.now();
	const tc = detectCppToolchain();
	const dir = dirname(filePath);
	const base = basename(filePath, extname(filePath));
	const outExe = join(dir, `${base}.longwang.exe`);
	const isC = extname(filePath).toLowerCase() === ".c";

	let cmd: string;
	if (tc.vcvarsPath) {
		const stdFlag = isC ? "/std:c17" : "/std:c++latest /EHsc";
		cmd = `cl.exe /nologo ${stdFlag} /W4 /utf-8 "${filePath}" /Fe:"${outExe}" && "${outExe}"`;
	} else if (tc.gppPath) {
		cmd = `"${tc.gppPath}" -std=c++23 -Wall -Wextra "${filePath}" -o "${outExe}" && "${outExe}"`;
	} else {
		return {
			ok: false,
			exitCode: 1,
			elapsedMs: 0,
			output: "Neither MSVC (vcvars64.bat) nor g++ was found.",
			diagnostics: [],
			executables: [],
		};
	}

	const { exitCode, output } = await runInVcEnv(cmd, dir);
	return {
		ok: exitCode === 0,
		exitCode,
		elapsedMs: Math.round(performance.now() - t0),
		output,
		diagnostics: parseCompilerDiagnostics(output, dir),
		executables: existsSync(outExe) ? [outExe] : [],
	};
}

export async function formatCppSource(
	filePath: string,
	source: string,
	workspaceRoot: string,
): Promise<{ ok: boolean; formatted: string; error?: string }> {
	const tc = detectCppToolchain();
	if (!tc.clangFormatPath) {
		return {
			ok: false,
			formatted: source,
			error: "clang-format.exe not found in PATH or Visual Studio LLVM.",
		};
	}

	const hasLocalConfig = existsSync(join(workspaceRoot, ".clang-format"));
	const args = [
		tc.clangFormatPath,
		`--assume-filename=${filePath}`,
		...(hasLocalConfig ? [] : ["--style=LLVM"]),
	];

	const proc = Bun.spawn(args, {
		cwd: workspaceRoot,
		stdin: new Blob([source]),
		stdout: "pipe",
		stderr: "pipe",
	});
	const [stdoutText, stderrText, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	if (code !== 0) {
		return { ok: false, formatted: source, error: stderrText.trim() };
	}
	return { ok: true, formatted: stdoutText };
}

const HEADER_EXTS = [".hpp", ".h", ".hxx", ".hh"];
const SOURCE_EXTS = [".cpp", ".cc", ".cxx", ".c"];

export function findCompanionHeaderOrSource(
	filePath: string,
	workspaceRoot: string,
): string | null {
	const ext = extname(filePath).toLowerCase();
	const stem = basename(filePath, extname(filePath));
	const dir = dirname(filePath);

	const targetExts = HEADER_EXTS.includes(ext)
		? SOURCE_EXTS
		: SOURCE_EXTS.includes(ext)
			? HEADER_EXTS
			: null;
	if (!targetExts) return null;

	const searchDirs = [
		dir,
		join(workspaceRoot, "src"),
		join(workspaceRoot, "include"),
		join(workspaceRoot, "native", "src"),
		join(workspaceRoot, "native", "include"),
		join(dirname(dir), "src"),
		join(dirname(dir), "include"),
	];

	for (const d of searchDirs) {
		for (const candidateExt of targetExts) {
			const candidate = join(d, `${stem}${candidateExt}`);
			if (existsSync(candidate)) {
				return candidate;
			}
		}
	}
	return null;
}

export async function cleanCppWorkspace(
	workspaceRoot: string,
): Promise<CppBuildResult> {
	const t0 = performance.now();
	const info = inspectCppWorkspace(workspaceRoot);
	if (!info.buildDir || !info.toolchain.cmakePath) {
		return {
			ok: false,
			exitCode: 1,
			elapsedMs: 0,
			output: "No CMake build directory found to clean.",
			diagnostics: [],
			executables: [],
		};
	}
	const { exitCode, output } = await runInVcEnv(
		`"${info.toolchain.cmakePath}" --build "${info.buildDir}" --target clean`,
		info.cmakeRoot ?? workspaceRoot,
	);
	return {
		ok: exitCode === 0,
		exitCode,
		elapsedMs: Math.round(performance.now() - t0),
		output: output || "Cleaned build artifacts.",
		diagnostics: [],
		executables: findExecutablesInBuild(info.buildDir),
	};
}

export function scaffoldCpp23Project(
	workspaceRoot: string,
	projectName = "dragon_app",
): { ok: boolean; entryFile: string; error?: string } {
	const safeName =
		projectName.replace(/[^A-Za-z0-9_-]+/g, "_") || "dragon_app";
	try {
		const srcDir = join(workspaceRoot, "src");
		const incDir = join(workspaceRoot, "include");
		const testsDir = join(workspaceRoot, "tests");
		mkdirSync(srcDir, { recursive: true });
		mkdirSync(incDir, { recursive: true });
		mkdirSync(testsDir, { recursive: true });

		const cmakePath = join(workspaceRoot, "CMakeLists.txt");
		if (!existsSync(cmakePath)) {
			writeFileSync(
				cmakePath,
				`cmake_minimum_required(VERSION 3.25)
project(${safeName} LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

add_executable(${safeName}
  src/main.cpp
)
target_include_directories(${safeName} PRIVATE "\${CMAKE_CURRENT_SOURCE_DIR}/include")

if(MSVC)
  target_compile_options(${safeName} PRIVATE /W4 /utf-8 /permissive-)
endif()

enable_testing()
add_executable(${safeName}_tests tests/smoke_test.cpp)
target_include_directories(${safeName}_tests PRIVATE "\${CMAKE_CURRENT_SOURCE_DIR}/include")
add_test(NAME ${safeName}_smoke COMMAND ${safeName}_tests)
`,
				"utf8",
			);
		}

		const headerPath = join(incDir, "dragon.hpp");
		if (!existsSync(headerPath)) {
			writeFileSync(
				headerPath,
				`#pragma once

#include <string_view>

namespace dragon {

class SeaRealm {
public:
    explicit SeaRealm(std::string_view name) : name_(name) {}
    [[nodiscard]] std::string_view name() const noexcept { return name_; }

private:
    std::string_view name_;
};

} // namespace dragon
`,
				"utf8",
			);
		}

		const mainPath = join(srcDir, "main.cpp");
		if (!existsSync(mainPath)) {
			writeFileSync(
				mainPath,
				`#include "dragon.hpp"
#include <iostream>

int main() {
    dragon::SeaRealm realm("Donghai Crystal Palace");
    std::cout << "Longwang C++23 Ready: " << realm.name() << "\\n";
    return 0;
}
`,
				"utf8",
			);
		}

		const testPath = join(testsDir, "smoke_test.cpp");
		if (!existsSync(testPath)) {
			writeFileSync(
				testPath,
				`#include "dragon.hpp"
#include <cassert>

int main() {
    dragon::SeaRealm realm("East Sea");
    assert(realm.name() == "East Sea");
    return 0;
}
`,
				"utf8",
			);
		}

		writeClangFormatConfig(workspaceRoot, "LLVM");
		return { ok: true, entryFile: mainPath };
	} catch (err) {
		return {
			ok: false,
			entryFile: "",
			error: err instanceof Error ? err.message : String(err),
		};
	}
}

export function writeClangFormatConfig(
	workspaceRoot: string,
	style: "LLVM" | "Google" | "Chromium" | "Microsoft" = "LLVM",
): { ok: boolean; path: string } {
	const target = join(workspaceRoot, ".clang-format");
	const content = `BasedOnStyle: ${style}
IndentWidth: 4
ColumnLimit: 100
AllowShortFunctionsOnASingleLine: Inline
PointerAlignment: Left
`;
	writeFileSync(target, content, "utf8");
	return { ok: true, path: target };
}

export function findCppSymbolLocations(
	workspaceRoot: string,
	symbolName: string,
): CppSymbolLocation[] {
	const clean = symbolName.trim();
	if (!clean) return [];
	const files = listWorkspaceFiles(workspaceRoot, 3000).filter((f) =>
		/\.(c|cc|cpp|cxx|h|hh|hpp|hxx)$/i.test(f),
	);
	const results: CppSymbolLocation[] = [];

	for (const rel of files) {
		const full = resolve(workspaceRoot, rel);
		try {
			const src = readFileSync(full, "utf8");
			if (!src.includes(clean)) continue;
			const outline = getCppOutline(src);
			for (const sym of outline.symbols) {
				const shortName = sym.name.split("::").pop() ?? sym.name;
				if (sym.name === clean || shortName === clean) {
					results.push({
						filePath: full,
						relPath: rel,
						line: sym.line,
						kind: sym.kind,
						name: sym.name,
						detail: sym.detail,
					});
				}
			}
		} catch {}
		if (results.length >= 25) break;
	}
	return results;
}
