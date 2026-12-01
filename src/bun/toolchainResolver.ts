import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type {
	ResolvedCompiler,
	ResolvedShell,
	ToolchainResolutionReport,
} from "../shared/toolchainTypes";

const COMMON_TOOL_DIRS = [
	"C:\\Program Files\\LLVM\\bin",
	"C:\\Program Files (x86)\\LLVM\\bin",
	"C:\\Program Files\\CMake\\bin",
	"C:\\MinGW\\bin",
	"C:\\MinGW64\\bin",
	"C:\\msys64\\ucrt64\\bin",
	"C:\\msys64\\mingw64\\bin",
	"C:\\msys64\\clang64\\bin",
	"C:\\msys64\\usr\\bin",
	"C:\\cygwin64\\bin",
	"C:\\cygwin\\bin",
	"C:\\TDM-GCC-64\\bin",
	"C:\\Program Files\\Git\\bin",
	"C:\\Program Files\\Git\\usr\\bin",
	"C:\\Program Files\\PowerShell\\7",
	"C:\\ProgramData\\chocolatey\\bin",
];

function findVsInstallPaths(): string[] {
	const found: string[] = [];
	const vswhere =
		"C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe";
	if (existsSync(vswhere)) {
		try {
			const res = Bun.spawnSync([
				vswhere,
				"-all",
				"-products",
				"*",
				"-property",
				"installationPath",
			]);
			for (const line of res.stdout.toString().split(/\r?\n/)) {
				const trimmed = line.trim();
				if (trimmed && existsSync(trimmed)) found.push(trimmed);
			}
		} catch {}
	}

	for (const base of [
		"C:\\Program Files\\Microsoft Visual Studio",
		"C:\\Program Files (x86)\\Microsoft Visual Studio",
	]) {
		if (!existsSync(base)) continue;
		try {
			for (const year of readdirSync(base)) {
				for (const ed of ["Enterprise", "Professional", "Community", "BuildTools"]) {
					const cand = join(base, year, ed);
					if (existsSync(cand) && !found.includes(cand)) {
						found.push(cand);
					}
				}
			}
		} catch {}
	}
	return found;
}

function findMsvcClExe(vsRoot: string): string | null {
	const msvcRoot = join(vsRoot, "VC\\Tools\\MSVC");
	if (!existsSync(msvcRoot)) return null;
	try {
		const versions = readdirSync(msvcRoot).sort().reverse();
		for (const ver of versions) {
			const cl = join(msvcRoot, ver, "bin\\Hostx64\\x64\\cl.exe");
			if (existsSync(cl)) return cl;
		}
	} catch {}
	return null;
}

function resolveExecutable(
	names: string[],
	extraDirs: string[] = [],
): { path: string; source: "PATH" | "fallback-dir" } | null {
	for (const n of names) {
		const hit = Bun.which(n);
		if (hit && existsSync(hit)) {
			return { path: hit, source: "PATH" };
		}
	}
	for (const dir of [...extraDirs, ...COMMON_TOOL_DIRS]) {
		for (const n of names) {
			const full = join(dir, n);
			if (existsSync(full)) {
				return { path: full, source: "fallback-dir" };
			}
		}
	}
	return null;
}

function probeVersion(exePath: string, args: string[]): string {
	try {
		const res = Bun.spawnSync([exePath, ...args], {
			stdout: "pipe",
			stderr: "pipe",
		});
		const combined = `${res.stdout.toString()}\n${res.stderr.toString()}`.trim();
		const firstLine = combined.split(/\r?\n/).find((l) => l.trim().length > 0);
		return firstLine ? firstLine.trim().slice(0, 90) : "detected";
	} catch {
		return "detected";
	}
}

export function resolveToolchains(
	preferredCompilerId?: string,
	preferredShellId?: string,
): ToolchainResolutionReport {
	const vsPaths = findVsInstallPaths();
	const vsExtraDirs: string[] = [];
	for (const vs of vsPaths) {
		vsExtraDirs.push(
			join(vs, "Common7\\IDE\\CommonExtensions\\Microsoft\\CMake\\CMake\\bin"),
			join(vs, "Common7\\IDE\\CommonExtensions\\Microsoft\\CMake\\Ninja"),
			join(vs, "VC\\Tools\\Llvm\\x64\\bin"),
		);
	}

	const compilers: ResolvedCompiler[] = [];

	// 1. MSVC (via vswhere / VS fallback dirs)
	for (const vs of vsPaths) {
		const vcvars = join(vs, "VC\\Auxiliary\\Build\\vcvars64.bat");
		const cl = findMsvcClExe(vs);
		if (existsSync(vcvars) && cl) {
			compilers.push({
				id: "msvc",
				kind: "msvc",
				name: "MSVC (Visual Studio x64)",
				cxxPath: cl,
				cPath: cl,
				vcvarsPath: vcvars,
				source: "vswhere",
				version: `VS ${vs.split("\\").slice(-2).join(" ")}`,
			});
			break;
		}
	}

	// 2. Clang++ (PATH + LLVM + VS LLVM + MSYS2 Clang64)
	const clangPlus = resolveExecutable(["clang++.exe", "clang++"], vsExtraDirs);
	if (clangPlus) {
		const clangC = resolveExecutable(["clang.exe", "clang"], vsExtraDirs);
		compilers.push({
			id: "clang",
			kind: "clang",
			name: "Clang++ (LLVM)",
			cxxPath: clangPlus.path,
			cPath: clangC?.path ?? null,
			source: clangPlus.source,
			version: probeVersion(clangPlus.path, ["--version"]),
		});
	}

	// 3. MinGW / GCC (PATH + C:\MinGW\bin + MSYS2 + Cygwin)
	const gpp = resolveExecutable(["g++.exe", "g++"], vsExtraDirs);
	if (gpp) {
		const gcc = resolveExecutable(["gcc.exe", "gcc"], vsExtraDirs);
		compilers.push({
			id: "mingw",
			kind: "mingw",
			name: "GCC / MinGW g++",
			cxxPath: gpp.path,
			cPath: gcc?.path ?? null,
			source: gpp.source,
			version: probeVersion(gpp.path, ["--version"]),
		});
	}

	// Terminals / Shells Discovery
	const shells: ResolvedShell[] = [];

	const pwsh = resolveExecutable(["pwsh.exe", "pwsh"]);
	if (pwsh) {
		shells.push({
			id: "pwsh",
			name: "PowerShell 7 (pwsh)",
			executablePath: pwsh.path,
			args: ["-NoLogo"],
			commandLine: `"${pwsh.path}" -NoLogo`,
			source: pwsh.source,
		});
	}

	const winPs = resolveExecutable(
		["powershell.exe"],
		["C:\\Windows\\System32\\WindowsPowerShell\\v1.0"],
	);
	if (winPs) {
		shells.push({
			id: "powershell",
			name: "Windows PowerShell",
			executablePath: winPs.path,
			args: ["-NoLogo"],
			commandLine: `"${winPs.path}" -NoLogo`,
			source: winPs.source,
		});
	}

	const cmd = resolveExecutable(["cmd.exe"], ["C:\\Windows\\System32"]);
	if (cmd) {
		shells.push({
			id: "cmd",
			name: "Command Prompt (cmd.exe)",
			executablePath: cmd.path,
			args: [],
			commandLine: `"${cmd.path}"`,
			source: cmd.source,
		});
	}

	const gitBash = resolveExecutable(
		["bash.exe"],
		["C:\\Program Files\\Git\\bin", "C:\\Program Files\\Git\\usr\\bin"],
	);
	if (gitBash && gitBash.path.toLowerCase().includes("git")) {
		shells.push({
			id: "git-bash",
			name: "Git Bash",
			executablePath: gitBash.path,
			args: ["--login", "-i"],
			commandLine: `"${gitBash.path}" --login -i`,
			source: gitBash.source,
		});
	}

	if (existsSync("C:\\msys64\\usr\\bin\\bash.exe")) {
		shells.push({
			id: "msys2-bash",
			name: "MSYS2 Bash",
			executablePath: "C:\\msys64\\usr\\bin\\bash.exe",
			args: ["--login", "-i"],
			commandLine: `"C:\\msys64\\usr\\bin\\bash.exe" --login -i`,
			source: "fallback-dir",
		});
	}

	for (const cyg of [
		"C:\\cygwin64\\bin\\bash.exe",
		"C:\\cygwin\\bin\\bash.exe",
	]) {
		if (existsSync(cyg)) {
			shells.push({
				id: "cygwin-bash",
				name: "Cygwin Bash",
				executablePath: cyg,
				args: ["--login", "-i"],
				commandLine: `"${cyg}" --login -i`,
				source: "fallback-dir",
			});
			break;
		}
	}

	const wsl = resolveExecutable(["wsl.exe"], ["C:\\Windows\\System32"]);
	if (wsl) {
		shells.push({
			id: "wsl",
			name: "WSL Shell",
			executablePath: wsl.path,
			args: [],
			commandLine: `"${wsl.path}"`,
			source: wsl.source,
		});
	}

	const cmake = resolveExecutable(["cmake.exe", "cmake"], vsExtraDirs);
	const ninja = resolveExecutable(["ninja.exe", "ninja"], vsExtraDirs);
	const ctest = resolveExecutable(["ctest.exe", "ctest"], vsExtraDirs);
	const make = resolveExecutable(
		["mingw32-make.exe", "make.exe", "make"],
		vsExtraDirs,
	);
	const clangd = resolveExecutable(["clangd.exe", "clangd"], vsExtraDirs);
	const clangFormat = resolveExecutable(
		["clang-format.exe", "clang-format"],
		vsExtraDirs,
	);
	const gdb = resolveExecutable(["gdb.exe", "lldb.exe"], vsExtraDirs);

	const activeCompilerId =
		preferredCompilerId && compilers.some((c) => c.id === preferredCompilerId)
			? preferredCompilerId
			: (compilers[0]?.id ?? "none");

	const activeShellId =
		preferredShellId && shells.some((s) => s.id === preferredShellId)
			? preferredShellId
			: (shells.find((s) => s.id === "pwsh")?.id ??
				shells.find((s) => s.id === "powershell")?.id ??
				shells[0]?.id ??
				"powershell");

	return {
		compilers,
		activeCompilerId,
		shells,
		activeShellId,
		cmakePath: cmake?.path ?? null,
		ninjaPath: ninja?.path ?? null,
		ctestPath: ctest?.path ?? null,
		makePath: make?.path ?? null,
		clangdPath: clangd?.path ?? null,
		clangFormatPath: clangFormat?.path ?? null,
		gdbPath: gdb?.path ?? null,
		searchedPaths: [...vsExtraDirs, ...COMMON_TOOL_DIRS],
	};
}
