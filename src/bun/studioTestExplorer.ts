import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type {
	DiscoveredTestCase,
	TestExecutionResult,
	TestFrameworkId,
	TestSuiteDiscoveryResult,
} from "../shared/studioTypes";
import { inspectCppWorkspace } from "./cppIde";
import { listWorkspaceFiles } from "./nativeCore";
import { resolveToolchains } from "./toolchainResolver";

export function discoverWorkspaceTests(
	rootPath: string,
): TestSuiteDiscoveryResult {
	const tc = resolveToolchains();
	const cpp = inspectCppWorkspace(rootPath);
	const frameworksDetected = new Set<TestFrameworkId>();
	const tests: DiscoveredTestCase[] = [];

	// 1. CTest discovery (from built build/ or CMakeLists.txt add_test scan)
	if (cpp.buildDir && tc.ctestPath && existsSync(cpp.buildDir)) {
		try {
			const res = Bun.spawnSync(
				[tc.ctestPath, "--test-dir", cpp.buildDir, "--show-only=json-v1"],
				{ cwd: rootPath, stdout: "pipe", stderr: "pipe" },
			);
			if (res.exitCode === 0) {
				const parsed = JSON.parse(res.stdout.toString());
				if (Array.isArray(parsed.tests) && parsed.tests.length > 0) {
					frameworksDetected.add("ctest");
					for (const t of parsed.tests) {
						tests.push({
							id: `ctest:${t.name}`,
							name: String(t.name),
							suite: "CTest",
							framework: "ctest",
							status: "idle",
						});
					}
				}
			}
		} catch {}
	}

	if (!frameworksDetected.has("ctest") && cpp.cmakeRoot) {
		try {
			const cmakeTxt = readFileSync(join(cpp.cmakeRoot, "CMakeLists.txt"), "utf8");
			const re = /\badd_test\s*\(\s*NAME\s+([A-Za-z0-9_.-]+)/g;
			let m: RegExpExecArray | null;
			while ((m = re.exec(cmakeTxt)) !== null) {
				frameworksDetected.add("ctest");
				tests.push({
					id: `ctest:${m[1]}`,
					name: m[1],
					suite: "CMakeLists.txt",
					framework: "ctest",
					filePath: join(cpp.cmakeRoot, "CMakeLists.txt"),
					status: "idle",
				});
			}
		} catch {}
	}

	// 2. Scan workspace files for Bun / Cargo / Go / Pytest cases
	const relFiles = listWorkspaceFiles(rootPath);
	for (const rel of relFiles) {
		const lower = rel.toLowerCase();
		const abs = join(rootPath, rel);

		if (
			lower.endsWith(".test.ts") ||
			lower.endsWith(".test.tsx") ||
			lower.endsWith(".spec.ts") ||
			lower.endsWith(".test.js")
		) {
			frameworksDetected.add("bun");
			try {
				const lines = readFileSync(abs, "utf8").split(/\r?\n/);
				lines.forEach((ln, idx) => {
					const m = /^\s*(?:test|it)\s*\(\s*["'`]([^"'`]+)["'`]/.exec(ln);
					if (m) {
						tests.push({
							id: `bun:${rel}::${m[1]}`,
							name: m[1],
							suite: basename(rel),
							framework: "bun",
							filePath: abs,
							line: idx + 1,
							status: "idle",
						});
					}
				});
			} catch {}
		} else if (lower.endsWith("_test.go")) {
			frameworksDetected.add("go");
			try {
				const lines = readFileSync(abs, "utf8").split(/\r?\n/);
				lines.forEach((ln, idx) => {
					const m = /^func\s+(Test[A-Za-z0-9_]+)\s*\(/.exec(ln.trim());
					if (m) {
						tests.push({
							id: `go:${rel}::${m[1]}`,
							name: m[1],
							suite: basename(rel),
							framework: "go",
							filePath: abs,
							line: idx + 1,
							status: "idle",
						});
					}
				});
			} catch {}
		} else if (lower.endsWith(".rs")) {
			try {
				const content = readFileSync(abs, "utf8");
				if (content.includes("#[test]")) {
					frameworksDetected.add("cargo");
					const lines = content.split(/\r?\n/);
					for (let i = 0; i < lines.length - 1; i++) {
						if (lines[i].includes("#[test]")) {
							const fnM = /fn\s+([A-Za-z0-9_]+)\s*\(/.exec(lines[i + 1] ?? "");
							if (fnM) {
								tests.push({
									id: `cargo:${fnM[1]}`,
									name: fnM[1],
									suite: basename(rel),
									framework: "cargo",
									filePath: abs,
									line: i + 2,
									status: "idle",
								});
							}
						}
					}
				}
			} catch {}
		} else if (
			(lower.startsWith("test_") || lower.endsWith("_test.py")) &&
			lower.endsWith(".py")
		) {
			frameworksDetected.add("pytest");
			try {
				const lines = readFileSync(abs, "utf8").split(/\r?\n/);
				lines.forEach((ln, idx) => {
					const m = /^def\s+(test_[A-Za-z0-9_]+)\s*\(/.exec(ln.trim());
					if (m) {
						tests.push({
							id: `pytest:${rel}::${m[1]}`,
							name: m[1],
							suite: basename(rel),
							framework: "pytest",
							filePath: abs,
							line: idx + 1,
							status: "idle",
						});
					}
				});
			} catch {}
		}
	}

	return {
		frameworksDetected: [...frameworksDetected],
		tests,
	};
}

export async function runWorkspaceTests(params: {
	rootPath: string;
	framework: TestFrameworkId;
	testName?: string;
	filePath?: string;
	testId?: string;
}): Promise<TestExecutionResult> {
	const t0 = performance.now();
	const tc = resolveToolchains();
	const cpp = inspectCppWorkspace(params.rootPath);

	let cmd: string[] = [];
	if (params.framework === "ctest") {
		if (!tc.ctestPath || !cpp.buildDir) {
			return {
				ok: false,
				exitCode: 1,
				elapsedMs: 0,
				output: "CTest executable or build directory not found. Run CMake Build first.",
				passedCount: 0,
				failedCount: 1,
				results: [],
			};
		}
		cmd = [tc.ctestPath, "--test-dir", cpp.buildDir, "--output-on-failure"];
		if (params.testName) cmd.push("-R", params.testName);
	} else if (params.framework === "bun") {
		const bunBin =
			tc.languageToolchains.find((t) => t.toolId === "bun")?.executablePath ??
			process.execPath;
		cmd = [bunBin, "test"];
		if (params.filePath) cmd.push(params.filePath);
		if (params.testName) cmd.push("-t", params.testName);
	} else if (params.framework === "cargo") {
		const cargo = tc.languageToolchains.find((t) => t.toolId === "cargo")?.executablePath;
		if (!cargo) {
			return { ok: false, exitCode: 1, elapsedMs: 0, output: "cargo.exe not found", passedCount: 0, failedCount: 1, results: [] };
		}
		cmd = [cargo, "test"];
		if (params.testName) cmd.push(params.testName);
	} else if (params.framework === "go") {
		const go = tc.languageToolchains.find((t) => t.toolId === "go")?.executablePath;
		if (!go) {
			return { ok: false, exitCode: 1, elapsedMs: 0, output: "go.exe not found", passedCount: 0, failedCount: 1, results: [] };
		}
		cmd = [go, "test", "./..."];
		if (params.testName) cmd.push("-run", params.testName);
	} else {
		const py = tc.languageToolchains.find((t) => t.toolId === "python")?.executablePath ?? "python";
		cmd = [py, "-m", "pytest", "-q"];
		if (params.testName) cmd.push("-k", params.testName);
	}

	const proc = Bun.spawn(cmd, {
		cwd: params.rootPath,
		stdout: "pipe",
		stderr: "pipe",
	});
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	const elapsedMs = Math.round(performance.now() - t0);
	const combined = `${out}\n${err}`.trim();

	let passedCount = 0;
	let failedCount = 0;
	if (params.framework === "bun") {
		const passM = /(\d+)\s+pass/.exec(combined);
		const failM = /(\d+)\s+fail/.exec(combined);
		passedCount = passM ? Number.parseInt(passM[1], 10) : code === 0 ? 1 : 0;
		failedCount = failM ? Number.parseInt(failM[1], 10) : code !== 0 ? 1 : 0;
	} else {
		passedCount = code === 0 ? 1 : 0;
		failedCount = code === 0 ? 0 : 1;
	}

	return {
		ok: code === 0,
		exitCode: code,
		elapsedMs,
		output: combined,
		passedCount,
		failedCount,
		results: params.testId
			? [
					{
						id: params.testId,
						status: code === 0 ? "passed" : "failed",
						durationMs: elapsedMs,
						output: combined,
					},
				]
			: [],
	};
}
