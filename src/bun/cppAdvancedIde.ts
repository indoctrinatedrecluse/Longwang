import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type {
	CppFeatureProbeItem,
	CppIncludeGraphResult,
	CppIncludeNode,
	CppSanitizerPreset,
	CppScratchpadResult,
	CppStaticAnalysisResult,
	CppStaticFinding,
	CppStructFieldLayout,
	CppStructLayout,
} from "../shared/studioTypes";
import { inspectCppWorkspace, runCommandInEnv } from "./cppIde";
import { getCppOutline } from "./nativeCore";
import { resolveGnuStdFlag, resolveToolchains } from "./toolchainResolver";

// ---------------------------------------------------------------------------
// 1. clang-tidy / cppcheck Static Analysis
// ---------------------------------------------------------------------------
export async function runCppStaticAnalysis(params: {
	filePath: string;
	workspaceRoot: string;
	autoFix?: boolean;
}): Promise<CppStaticAnalysisResult> {
	const t0 = performance.now();
	const tc = resolveToolchains();
	const cpp = inspectCppWorkspace(params.workspaceRoot);

	if (tc.clangTidyPath) {
		const args = [params.filePath];
		if (params.autoFix) args.push("--fix");
		if (cpp.hasCompileCommands) {
			const buildDir =
				cpp.buildDir && existsSync(join(cpp.buildDir, "compile_commands.json"))
					? cpp.buildDir
					: params.workspaceRoot;
			args.push("-p", buildDir);
		} else {
			args.push("--", "-std=c++23", "-Wall");
		}
		const proc = Bun.spawn([tc.clangTidyPath, ...args], {
			cwd: params.workspaceRoot,
			stdout: "pipe",
			stderr: "pipe",
		});
		const [out, err, code] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		const rawOutput = `${out}\n${err}`.trim();
		const findings: CppStaticFinding[] = [];
		const re =
			/^(.+?):(\d+):(\d+):\s+(warning|error|note):\s+(.+?)\s*(?:\[([^\]]+)\])?$/gm;
		let m: RegExpExecArray | null;
		while ((m = re.exec(rawOutput)) !== null) {
			if (m[4] === "note") continue;
			findings.push({
				tool: "clang-tidy",
				filePath: m[1].trim(),
				line: Number.parseInt(m[2], 10),
				col: Number.parseInt(m[3], 10),
				severity: m[4] === "error" ? "error" : "warning",
				checkId: m[6] ?? "clang-tidy",
				message: m[5].trim(),
			});
		}
		return {
			ok: code === 0,
			toolUsed: basename(tc.clangTidyPath),
			elapsedMs: Math.round(performance.now() - t0),
			findings,
			rawOutput,
		};
	}

	if (tc.cppcheckPath) {
		const proc = Bun.spawn(
			[
				tc.cppcheckPath,
				"--enable=warning,style,performance,portability",
				"--std=c++23",
				"--template={file}|{line}|{severity}|{id}|{message}",
				params.filePath,
			],
			{ cwd: params.workspaceRoot, stdout: "pipe", stderr: "pipe" },
		);
		const [out, err, code] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		const rawOutput = `${out}\n${err}`.trim();
		const findings: CppStaticFinding[] = [];
		for (const line of rawOutput.split(/\r?\n/)) {
			const parts = line.split("|");
			if (parts.length < 5) continue;
			findings.push({
				tool: "cppcheck",
				filePath: parts[0],
				line: Number.parseInt(parts[1], 10) || 1,
				col: 1,
				severity: parts[2] === "error" ? "error" : "warning",
				checkId: parts[3],
				message: parts.slice(4).join("|"),
			});
		}
		return {
			ok: code === 0,
			toolUsed: "cppcheck",
			elapsedMs: Math.round(performance.now() - t0),
			findings,
			rawOutput,
		};
	}

	return {
		ok: false,
		toolUsed: "none",
		elapsedMs: 0,
		findings: [],
		rawOutput:
			"Neither clang-tidy.exe nor cppcheck.exe was detected by ToolchainResolver. Install LLVM or Cppcheck.",
	};
}

// ---------------------------------------------------------------------------
// 2. Recursive C++ #include Graph & Header Guard Auditor
// ---------------------------------------------------------------------------
function hasGuardOrPragma(src: string): boolean {
	return (
		/^\s*#\s*pragma\s+once\b/m.test(src) ||
		(/^\s*#\s*ifndef\s+[A-Z0-9_]+/m.test(src) && /^\s*#\s*define\s+[A-Z0-9_]+/m.test(src))
	);
}

export function analyzeCppIncludeGraph(
	rootFile: string,
	workspaceRoot: string,
): CppIncludeGraphResult {
	const nodes: CppIncludeNode[] = [];
	const seenGlobal = new Set<string>();
	const duplicateIncludes = new Set<string>();

	let rootHasPragmaOnce = false;
	if (existsSync(rootFile)) {
		try {
			rootHasPragmaOnce = hasGuardOrPragma(readFileSync(rootFile, "utf8"));
		} catch {}
	}

	const walk = (filePath: string, depth: number, stack: Set<string>) => {
		if (depth > 4 || !existsSync(filePath)) return;
		const src = readFileSync(filePath, "utf8");
		const outline = getCppOutline(src);
		const curDir = dirname(filePath);
		const seenHere = new Set<string>();

		for (const inc of outline.includes) {
			if (depth === 1) {
				if (seenHere.has(inc.header)) duplicateIncludes.add(inc.header);
				seenHere.add(inc.header);
			}
			let resolved: string | null = null;
			if (!inc.system) {
				const candidates = [
					resolve(curDir, inc.header),
					resolve(workspaceRoot, inc.header),
					resolve(workspaceRoot, "include", inc.header),
					resolve(workspaceRoot, "src", inc.header),
				];
				resolved = candidates.find((c) => existsSync(c)) ?? null;
			}
			const isCycle = resolved ? stack.has(resolved.toLowerCase()) : false;
			let guarded: boolean | undefined;
			if (resolved) {
				try {
					guarded = hasGuardOrPragma(readFileSync(resolved, "utf8"));
				} catch {}
			}
			nodes.push({
				header: inc.header,
				resolvedPath: resolved,
				system: inc.system,
				depth,
				line: inc.line,
				cycle: isCycle || undefined,
				hasHeaderGuard: guarded,
			});

			if (resolved && !isCycle && !seenGlobal.has(resolved.toLowerCase())) {
				seenGlobal.add(resolved.toLowerCase());
				const nextStack = new Set(stack);
				nextStack.add(resolved.toLowerCase());
				walk(resolved, depth + 1, nextStack);
			}
		}
	};

	walk(rootFile, 1, new Set([rootFile.toLowerCase()]));
	return {
		rootFile,
		rootHasPragmaOnce,
		duplicateIncludes: [...duplicateIncludes],
		nodes,
	};
}

export function ensurePragmaOnceHeader(filePath: string): {
	ok: boolean;
	updatedText?: string;
} {
	if (!existsSync(filePath)) return { ok: false };
	const src = readFileSync(filePath, "utf8");
	if (/^\s*#\s*pragma\s+once\b/m.test(src)) {
		return { ok: true, updatedText: src };
	}
	const updatedText = `#pragma once\n\n${src}`;
	writeFileSync(filePath, updatedText, "utf8");
	return { ok: true, updatedText };
}

// ---------------------------------------------------------------------------
// 3. Struct / Class Memory Layout, Padding & Alignment Estimator (ABI Model)
// ---------------------------------------------------------------------------
function typeMetrics64(rawType: string): { size: number; align: number } {
	const t = rawType
		.replace(/\b(?:const|volatile|mutable|static|constexpr)\b/g, "")
		.trim()
		.replace(/\s+/g, " ");

	// Array suffix `[N]`
	const arrM = /\[(\d+)\]$/.exec(t);
	if (arrM) {
		const count = Math.max(1, Number.parseInt(arrM[1], 10));
		const elem = typeMetrics64(t.slice(0, arrM.index));
		return { size: elem.size * count, align: elem.align };
	}

	if (t.includes("*") || t.includes("&") || /\buintptr_t\b|\bintptr_t\b|\bsize_t\b|\bptrdiff_t\b/.test(t)) {
		return { size: 8, align: 8 };
	}
	if (/\b(?:bool|char|uint8_t|int8_t|std::byte)\b/.test(t)) return { size: 1, align: 1 };
	if (/\b(?:short|uint16_t|int16_t|char16_t|wchar_t)\b/.test(t)) return { size: 2, align: 2 };
	if (/\b(?:int|unsigned|float|uint32_t|int32_t|char32_t)\b/.test(t) && !t.includes("long long")) {
		return { size: 4, align: 4 };
	}
	if (/\b(?:long long|double|uint64_t|int64_t)\b/.test(t)) return { size: 8, align: 8 };
	if (/\blong double\b/.test(t)) return { size: 16, align: 16 };
	if (/\bstd::string\b/.test(t)) return { size: 32, align: 8 };
	if (/\bstd::string_view\b/.test(t) || /\bstd::span\b/.test(t)) return { size: 16, align: 8 };
	if (/\bstd::vector\b/.test(t)) return { size: 24, align: 8 };
	if (/\bstd::unique_ptr\b/.test(t)) return { size: 8, align: 8 };
	if (/\bstd::shared_ptr\b/.test(t)) return { size: 16, align: 8 };
	return { size: 8, align: 8 };
}

export function inspectCppStructLayouts(source: string): CppStructLayout[] {
	const layouts: CppStructLayout[] = [];
	const structRe = /\b(?:struct|class)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::[^{]*)?\{([\s\S]*?)\}\s*;/g;
	let m: RegExpExecArray | null;

	while ((m = structRe.exec(source)) !== null) {
		const structName = m[1];
		const body = m[2];
		const fields: CppStructFieldLayout[] = [];
		let offset = 0;
		let maxAlign = 1;

		const lines = body.split(/;|\n/);
		for (const rawLine of lines) {
			const clean = rawLine
				.replace(/\/\/.*$/, "")
				.replace(/\/\*[\s\S]*?\*\//g, "")
				.trim();
			if (
				!clean ||
				clean.startsWith("public:") ||
				clean.startsWith("private:") ||
				clean.startsWith("protected:") ||
				clean.includes("(") ||
				clean.startsWith("using ") ||
				clean.startsWith("typedef ") ||
				clean.startsWith("static ")
			) {
				continue;
			}
			const noInit = clean.split("=")[0].split("{")[0].trim();
			const fieldM = /^(.+?)\s+([A-Za-z_][A-Za-z0-9_]*(?:\[\d+\])?)$/.exec(noInit);
			if (!fieldM) continue;

			let typeName = fieldM[1].trim();
			let fieldName = fieldM[2].trim();
			const arrSuffix = /(\[\d+\])$/.exec(fieldName);
			if (arrSuffix) {
				typeName = `${typeName}${arrSuffix[1]}`;
				fieldName = fieldName.slice(0, arrSuffix.index);
			}

			const { size, align } = typeMetrics64(typeName);
			maxAlign = Math.max(maxAlign, align);
			const rem = offset % align;
			const paddingBefore = rem === 0 ? 0 : align - rem;
			offset += paddingBefore;
			fields.push({
				name: fieldName,
				typeName,
				offset,
				size,
				align,
				paddingBefore,
			});
			offset += size;
		}

		if (fields.length === 0) continue;
		const tailRem = offset % maxAlign;
		const tailPadding = tailRem === 0 ? 0 : maxAlign - tailRem;
		const totalSize = Math.max(1, offset + tailPadding);
		layouts.push({
			structName,
			totalSize,
			alignment: maxAlign,
			tailPadding,
			source: "abi-model",
			fields,
		});
	}

	return layouts;
}

// ---------------------------------------------------------------------------
// 4. C++23 Interactive Scratchpad & Compiler Standard Macro Probe
// ---------------------------------------------------------------------------
export async function probeAndRunCppScratchpad(params: {
	code?: string;
	probeMacrosOnly?: boolean;
	cppStandard?: "c++23" | "c++20" | "c++17";
	sanitizerPreset?: CppSanitizerPreset;
	preferredCompilerId?: string;
}): Promise<CppScratchpadResult> {
	const t0 = performance.now();
	const tc = resolveToolchains(params.preferredCompilerId);
	const comp =
		tc.compilers.find((c) => c.id === params.preferredCompilerId) ??
		tc.compilers[0];
	if (!comp) {
		return {
			ok: false,
			compilerUsed: "none",
			exitCode: 1,
			elapsedMs: 0,
			stdout: "",
			stderr: "No C++ compiler found.",
		};
	}

	const dir = join(tmpdir(), "longwang_scratch");
	mkdirSync(dir, { recursive: true });
	const srcPath = join(dir, "scratch.cpp");
	const exePath = join(dir, "scratch.exe");
	const std = params.cppStandard ?? "c++23";

	const probeSource = `
#include <iostream>
#if __has_include(<version>)
#include <version>
#endif
int main() {
    std::cout << "__cplusplus=" << __cplusplus << "\\n";
#ifdef __cpp_concepts
    std::cout << "__cpp_concepts=" << __cpp_concepts << "\\n";
#endif
#ifdef __cpp_lib_expected
    std::cout << "__cpp_lib_expected=" << __cpp_lib_expected << "\\n";
#endif
#ifdef __cpp_lib_print
    std::cout << "__cpp_lib_print=" << __cpp_lib_print << "\\n";
#endif
#ifdef __cpp_lib_ranges
    std::cout << "__cpp_lib_ranges=" << __cpp_lib_ranges << "\\n";
#endif
#ifdef __cpp_lib_format
    std::cout << "__cpp_lib_format=" << __cpp_lib_format << "\\n";
#endif
    return 0;
}
`;
	const sourceText = params.probeMacrosOnly
		? probeSource
		: (params.code?.trim() || probeSource);
	writeFileSync(srcPath, sourceText, "utf8");

	let cmdLine: string;
	let vcvars: string | null | undefined = null;
	if (comp.kind === "msvc") {
		const msvcStd =
			std === "c++23"
				? "/std:c++latest"
				: std === "c++20"
					? "/std:c++20"
					: "/std:c++17";
		const extra =
			params.sanitizerPreset === "asan-ubsan"
				? "/fsanitize=address"
				: params.sanitizerPreset === "perf-o3"
					? "/O2"
					: "";
		cmdLine = `cl.exe /nologo ${msvcStd} /EHsc /utf-8 ${extra} "${srcPath}" /Fe:"${exePath}" && "${exePath}"`;
		vcvars = comp.vcvarsPath;
	} else {
		const gnuStd = resolveGnuStdFlag(comp.cxxPath, std);
		const extra =
			params.sanitizerPreset === "asan-ubsan"
				? "-fsanitize=address,undefined -g"
				: params.sanitizerPreset === "tsan"
					? "-fsanitize=thread -g"
					: params.sanitizerPreset === "perf-o3"
						? "-O3"
						: "";
		cmdLine = `"${comp.cxxPath}" ${gnuStd} ${extra} "${srcPath}" -o "${exePath}" && "${exePath}"`;
	}

	const { exitCode: code, output: rawOut } = await runCommandInEnv(cmdLine, dir, vcvars);
	const stdout = rawOut;
	const stderr = "";

	let featureProbes: CppFeatureProbeItem[] | undefined;
	if (params.probeMacrosOnly && code === 0) {
		const kv = new Map<string, string>();
		for (const ln of stdout.split(/\r?\n/)) {
			const [k, v] = ln.split("=");
			if (k && v) kv.set(k.trim(), v.trim());
		}
		const defs: Array<[string, string]> = [
			["__cplusplus", "C++ Standard Macro"],
			["__cpp_concepts", "C++20/23 Concepts"],
			["__cpp_lib_ranges", "std::ranges"],
			["__cpp_lib_format", "std::format"],
			["__cpp_lib_expected", "C++23 std::expected"],
			["__cpp_lib_print", "C++23 std::print"],
		];
		featureProbes = defs.map(([macro, label]) => ({
			macro,
			label,
			value: kv.get(macro) ?? "not defined",
			supported: kv.has(macro),
		}));
	}

	return {
		ok: code === 0,
		compilerUsed: comp.name,
		exitCode: code,
		elapsedMs: Math.round(performance.now() - t0),
		stdout: stdout.trim(),
		stderr: stderr.trim(),
		featureProbes,
	};
}
