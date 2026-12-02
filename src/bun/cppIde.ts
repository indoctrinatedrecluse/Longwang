import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import type {
	CppBuildResult,
	CppDiagnosticItem,
	CppProjectInfo,
	CppSymbolLocation,
	LspDiagnostic,
} from "../shared/rpcSchema";
import type { CppSanitizerPreset } from "../shared/studioTypes";
import type { ResolvedCompiler } from "../shared/toolchainTypes";
import { getCppOutline, listWorkspaceFiles } from "./nativeCore";
import { resolveGnuStdFlag, resolveToolchains } from "./toolchainResolver";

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

export function inspectCppWorkspace(
	workspaceRoot: string,
	preferredCompilerId?: string,
	preferredShellId?: string,
): CppProjectInfo {
	const resolution = resolveToolchains(preferredCompilerId, preferredShellId);
	const cmakeRoot = findCMakeRoot(workspaceRoot);
	const buildDir = cmakeRoot ? join(cmakeRoot, "build") : null;
	const parsed = cmakeRoot
		? parseCMakeTargets(join(cmakeRoot, "CMakeLists.txt"))
		: { targets: [], hasTests: false };

	const compileCommandsExists =
		existsSync(join(workspaceRoot, "compile_commands.json")) ||
		(buildDir ? existsSync(join(buildDir, "compile_commands.json")) : false);

	return {
		toolchain: resolution,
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

export async function runCommandInEnv(
	cmdLine: string,
	cwd: string,
	vcvarsPath?: string | null,
): Promise<{ exitCode: number; output: string }> {
	// Write a transient .cmd script so Bun.spawn does not escape quotes with backslashes on Windows cmd.exe /c.
	const scriptPath = join(
		tmpdir(),
		`longwang-cmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.cmd`,
	);
	const cleanVcvars = vcvarsPath
		? vcvarsPath.trim().replace(/^"(.*)"$/, "$1")
		: null;
	const lines = ["@echo off"];
	if (cleanVcvars) {
		lines.push(`call "${cleanVcvars}" > nul || exit /b %ERRORLEVEL%`);
	}
	lines.push(cmdLine);
	writeFileSync(scriptPath, `${lines.join("\r\n")}\r\n`, "utf8");
	try {
		const proc = Bun.spawn(["cmd.exe", "/d", "/c", scriptPath], {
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
	} finally {
		try {
			unlinkSync(scriptPath);
		} catch {
			// Ignore cleanup failures
		}
	}
}

function pickCompiler(
	preferredId?: string,
): { compiler: ResolvedCompiler | null; resolution: ReturnType<typeof resolveToolchains> } {
	const resolution = resolveToolchains(preferredId);
	const compiler =
		resolution.compilers.find((c) => c.id === resolution.activeCompilerId) ??
		resolution.compilers[0] ??
		null;
	return { compiler, resolution };
}

export async function buildCppWorkspace(
	workspaceRoot: string,
	config: "Debug" | "Release" | "RelWithDebInfo",
	target?: string,
	preferredCompilerId?: string,
): Promise<CppBuildResult> {
	const t0 = performance.now();
	const info = inspectCppWorkspace(workspaceRoot, preferredCompilerId);
	const { compiler, resolution } = pickCompiler(preferredCompilerId);

	if (!info.cmakeRoot || !info.buildDir || !resolution.cmakePath) {
		return {
			ok: false,
			exitCode: 1,
			elapsedMs: 0,
			output: "CMakeLists.txt or CMake executable not found.",
			diagnostics: [],
			executables: [],
		};
	}

	const cmake = resolution.cmakePath;
	const generatorFlags: string[] = [];
	if (resolution.ninjaPath) {
		generatorFlags.push(
			`-G Ninja`,
			`-DCMAKE_MAKE_PROGRAM="${resolution.ninjaPath}"`,
		);
	} else if (compiler?.kind === "mingw" && resolution.makePath) {
		generatorFlags.push(
			`-G "MinGW Makefiles"`,
			`-DCMAKE_MAKE_PROGRAM="${resolution.makePath}"`,
		);
	}

	const compilerFlags: string[] = [];
	if (compiler && compiler.kind !== "msvc") {
		compilerFlags.push(`-DCMAKE_CXX_COMPILER="${compiler.cxxPath}"`);
		if (compiler.cPath) {
			compilerFlags.push(`-DCMAKE_C_COMPILER="${compiler.cPath}"`);
		}
	}

	const targetFlag = target ? `--target ${target}` : "";
	const vcvars = compiler?.kind === "msvc" ? compiler.vcvarsPath : null;

	const cmd = [
		`"${cmake}" -S "${info.cmakeRoot}" -B "${info.buildDir}" ${generatorFlags.join(" ")} ${compilerFlags.join(" ")} -DCMAKE_BUILD_TYPE=${config} -DCMAKE_EXPORT_COMPILE_COMMANDS=ON`,
		`"${cmake}" --build "${info.buildDir}" --config ${config} ${targetFlag}`,
	].join(" && ");

	const { exitCode, output } = await runCommandInEnv(cmd, info.cmakeRoot, vcvars);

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
	const { exitCode, output } = await runCommandInEnv(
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

export function resolveTargetExecutable(
	executables: string[],
	targetName?: string,
): string | null {
	if (executables.length === 0) return null;
	if (targetName?.trim()) {
		const needle = targetName.trim().toLowerCase();
		const exact = executables.find(
			(exe) => basename(exe, extname(exe)).toLowerCase() === needle,
		);
		if (exact) return exact;
		const fuzzy = executables.find((exe) =>
			basename(exe, extname(exe)).toLowerCase().includes(needle),
		);
		if (fuzzy) return fuzzy;
	}
	return executables[0] ?? null;
}

export async function compileAndRunSingleCpp(
	filePath: string,
	preferredCompilerId?: string,
	cppStandard: "c++23" | "c++20" | "c++17" = "c++23",
	args = "",
	sanitizerPreset: CppSanitizerPreset = "none",
): Promise<CppBuildResult> {
	const t0 = performance.now();
	const { compiler } = pickCompiler(preferredCompilerId);
	if (!compiler) {
		return {
			ok: false,
			exitCode: 1,
			elapsedMs: 0,
			output: "No C/C++ compiler found (checked PATH, Visual Studio, LLVM, MinGW, MSYS2, Cygwin).",
			diagnostics: [],
			executables: [],
		};
	}

	const dir = dirname(filePath);
	const base = basename(filePath, extname(filePath));
	const outExe = join(dir, `${base}.longwang.exe`);
	const isC = extname(filePath).toLowerCase() === ".c";
	const argSuffix = args.trim() ? ` ${args.trim()}` : "";

	let cmd: string;
	let vcvars: string | null | undefined = null;

	if (compiler.kind === "msvc") {
		const msvcStd =
			cppStandard === "c++23"
				? "/std:c++latest"
				: cppStandard === "c++20"
					? "/std:c++20"
					: "/std:c++17";
		const stdFlag = isC ? "/std:c17" : `${msvcStd} /EHsc`;
		const extraFlag =
			sanitizerPreset === "asan-ubsan"
				? "/fsanitize=address /Zi /Od"
				: sanitizerPreset === "perf-o3"
					? "/O2 /GL"
					: "";
		cmd = `cl.exe /nologo ${stdFlag} ${extraFlag} /W4 /utf-8 "${filePath}" /Fe:"${outExe}" && "${outExe}"${argSuffix}`;
		vcvars = compiler.vcvarsPath;
	} else {
		const driver = isC && compiler.cPath ? compiler.cPath : compiler.cxxPath;
		const stdFlag = isC ? "-std=c11" : resolveGnuStdFlag(driver, cppStandard);
		const extraFlag =
			sanitizerPreset === "asan-ubsan"
				? "-fsanitize=address,undefined -fno-omit-frame-pointer -g -O1"
				: sanitizerPreset === "tsan"
					? "-fsanitize=thread -g -O1"
					: sanitizerPreset === "perf-o3"
						? "-O3 -march=native"
						: "";
		cmd = `"${driver}" ${stdFlag} ${extraFlag} -Wall -Wextra "${filePath}" -o "${outExe}" && "${outExe}"${argSuffix}`;
	}

	const { exitCode, output } = await runCommandInEnv(cmd, dir, vcvars);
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
	const tc = resolveToolchains();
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

export function createCompanionHeaderOrSource(
	filePath: string,
	workspaceRoot: string,
): { ok: boolean; path: string; created: boolean } {
	const existing = findCompanionHeaderOrSource(filePath, workspaceRoot);
	if (existing) {
		return { ok: true, path: existing, created: false };
	}

	const ext = extname(filePath).toLowerCase();
	const stem = basename(filePath, extname(filePath));
	const dir = dirname(filePath);
	const isHeader = HEADER_EXTS.includes(ext);

	const targetPath = isHeader
		? join(dir, `${stem}.cpp`)
		: join(dir, `${stem}.hpp`);
	const content = isHeader
		? `#include "${basename(filePath)}"\n\n`
		: `#pragma once\n\nnamespace dragon {\n\n} // namespace dragon\n`;
	writeFileSync(targetPath, content, "utf8");
	return { ok: true, path: targetPath, created: true };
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
	const { exitCode, output } = await runCommandInEnv(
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
