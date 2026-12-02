import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type {
	ResolvedCompiler,
	ResolvedLanguageToolchain,
	ResolvedShell,
	ToolchainResolutionReport,
} from "../shared/toolchainTypes";

const USER_HOME = homedir();
const LOCAL_APP = process.env.LOCALAPPDATA ?? join(USER_HOME, "AppData\\Local");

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
	"C:\\Program Files\\Git\\cmd",
	"C:\\Program Files\\Git\\bin",
	"C:\\Program Files\\Git\\usr\\bin",
	"C:\\Program Files\\GitHub CLI",
	"C:\\Program Files (x86)\\GitHub CLI",
	"C:\\Program Files\\Docker\\Docker\\resources\\bin",
	"C:\\Program Files\\Cppcheck",
	"C:\\vcpkg",
	join(USER_HOME, "vcpkg"),
	"C:\\Program Files\\PowerShell\\7",
	"C:\\Program Files\\Go\\bin",
	"C:\\Program Files\\dotnet",
	"C:\\Program Files\\nodejs",
	"C:\\Program Files\\Common Files\\Oracle\\Java\\javapath",
	"C:\\Program Files\\Elixir\\bin",
	"C:\\ProgramData\\chocolatey\\bin",
	join(LOCAL_APP, "Microsoft\\WinGet\\Links"),
	join(USER_HOME, ".cargo\\bin"),
	join(USER_HOME, "go\\bin"),
	join(LOCAL_APP, "Python\\bin"),
	"C:\\Program Files\\zig",
	join(USER_HOME, "scoop\\shims"),
	"C:\\tools\\dart-sdk\\bin",
	"C:\\src\\flutter\\bin",
	"C:\\ghcup\\bin",
	"C:\\Program Files\\Julia\\bin",
	"C:\\Program Files\\R\\bin",
	"C:\\Strawberry\\perl\\bin",
	"C:\\Program Files\\NASM",
	"C:\\Program Files (x86)\\NSIS",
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

const versionCache = new Map<string, string>();
let cachedBaseScan: {
	at: number;
	report: Omit<ToolchainResolutionReport, "activeCompilerId" | "activeShellId">;
} | null = null;

function probeVersion(exePath: string, args: string[]): string {
	const cacheKey = `${exePath}|${args.join(" ")}`;
	const cached = versionCache.get(cacheKey);
	if (cached !== undefined) return cached;
	try {
		const res = Bun.spawnSync([exePath, ...args], {
			stdout: "pipe",
			stderr: "pipe",
			timeout: 2500,
		});
		const combined = `${res.stdout.toString()}\n${res.stderr.toString()}`.trim();
		const firstLine = combined.split(/\r?\n/).find((l) => l.trim().length > 0);
		const out = firstLine ? firstLine.trim().slice(0, 90) : "detected";
		versionCache.set(cacheKey, out);
		return out;
	} catch {
		versionCache.set(cacheKey, "detected");
		return "detected";
	}
}

const stdFlagCache = new Map<string, string>();

export function resolveGnuStdFlag(
	cxxPath: string,
	desired: "c++23" | "c++20" | "c++17" = "c++23",
): string {
	const cacheKey = `${cxxPath}|${desired}`;
	const cached = stdFlagCache.get(cacheKey);
	if (cached) return cached;

	const chain =
		desired === "c++23"
			? ["-std=c++23", "-std=c++20", "-std=c++17", "-std=c++1z", "-std=c++14"]
			: desired === "c++20"
				? ["-std=c++20", "-std=c++17", "-std=c++1z", "-std=c++14"]
				: ["-std=c++17", "-std=c++1z", "-std=c++14"];

	for (const flag of chain) {
		try {
			const res = Bun.spawnSync([cxxPath, flag, "-x", "c++", "-E", "-"], {
				stdin: Buffer.from("", "utf8"),
				stdout: "pipe",
				stderr: "pipe",
			});
			if (res.exitCode === 0) {
				stdFlagCache.set(cacheKey, flag);
				return flag;
			}
		} catch {}
	}
	const fallback = `-std=${desired}`;
	stdFlagCache.set(cacheKey, fallback);
	return fallback;
}

export function resolveToolchains(
	preferredCompilerId?: string,
	preferredShellId?: string,
	forceRefresh = false,
): ToolchainResolutionReport {
	const now = Date.now();
	if (!forceRefresh && cachedBaseScan && now - cachedBaseScan.at < 60_000) {
		const base = cachedBaseScan.report;
		const activeCompilerId =
			preferredCompilerId && base.compilers.some((c) => c.id === preferredCompilerId)
				? preferredCompilerId
				: (base.compilers[0]?.id ?? "none");
		const activeShellId =
			preferredShellId && base.shells.some((s) => s.id === preferredShellId)
				? preferredShellId
				: (base.shells.find((s) => s.id === "pwsh")?.id ??
					base.shells.find((s) => s.id === "powershell")?.id ??
					base.shells[0]?.id ??
					"powershell");
		return {
			...base,
			activeCompilerId,
			activeShellId,
		};
	}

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
	const gdb = resolveExecutable(["gdb.exe", "gdb"], vsExtraDirs);
	const lldb = resolveExecutable(["lldb.exe", "lldb"], vsExtraDirs);
	const cppfilt = resolveExecutable(["c++filt.exe", "c++filt"], vsExtraDirs);
	const objdump = resolveExecutable(
		["objdump.exe", "llvm-objdump.exe", "objdump"],
		vsExtraDirs,
	);
	const dumpbin = resolveExecutable(["dumpbin.exe", "dumpbin"], vsExtraDirs);
	const clang = resolveExecutable(["clang++.exe", "clang.exe", "clang++"], vsExtraDirs);
	const clangTidy = resolveExecutable(["clang-tidy.exe", "clang-tidy"], vsExtraDirs);
	const cppcheck = resolveExecutable(["cppcheck.exe", "cppcheck"]);
	const docker = resolveExecutable(["docker.exe", "podman.exe", "docker", "podman"]);
	const git = resolveExecutable(["git.exe", "git"]);
	const gh = resolveExecutable(["gh.exe", "gh"]);
	const vcpkgExtra = process.env.VCPKG_ROOT ? [process.env.VCPKG_ROOT] : [];
	const vcpkg = resolveExecutable(["vcpkg.exe", "vcpkg"], vcpkgExtra);
	const conan = resolveExecutable(["conan.exe", "conan"]);
	const duckdb = resolveExecutable(["duckdb.exe", "duckdb"]);
	const sqlite3 = resolveExecutable(["sqlite3.exe", "sqlite3"]);

	// Mainstream Polyglot Language Toolchains
	const languageToolchains: ResolvedLanguageToolchain[] = [];
	const registerTool = (
		languageId: string,
		toolId: string,
		name: string,
		names: string[],
		versionArgs: string[] = ["--version"],
		extra: string[] = [],
	) => {
		const hit = resolveExecutable(names, extra);
		if (!hit) return;
		languageToolchains.push({
			languageId,
			toolId,
			name,
			executablePath: hit.path,
			source: hit.source,
			version: probeVersion(hit.path, versionArgs),
		});
	};

	for (const comp of compilers) {
		languageToolchains.push({
			languageId: "cpp",
			toolId: comp.id,
			name: comp.name,
			executablePath: comp.cxxPath,
			source: comp.source,
			version: comp.version,
		});
	}
	registerTool("rust", "cargo", "Cargo (Rust)", ["cargo.exe", "cargo"]);
	registerTool("rust", "rustc", "rustc", ["rustc.exe", "rustc"]);
	registerTool("go", "go", "Go Toolchain", ["go.exe", "go"], ["version"]);
	registerTool("java", "javac", "javac (JDK)", ["javac.exe", "javac"], ["-version"]);
	registerTool("java", "java", "java (JVM)", ["java.exe", "java"], ["-version"]);
	registerTool("csharp", "dotnet", ".NET SDK (dotnet)", ["dotnet.exe", "dotnet"], ["--version"]);
	registerTool("python", "python", "Python", ["python.exe", "python3.exe", "py.exe"]);
	registerTool("typescript", "bun", "Bun Runtime", ["bun.exe", "bun"], ["--version"], [join(USER_HOME, ".bun\\bin")]);
	registerTool("javascript", "node", "Node.js", ["node.exe", "node"]);
	registerTool("elixir", "elixir", "Elixir", ["elixir.bat", "elixir.exe", "elixir"]);
	registerTool("elixir", "mix", "Mix (Elixir)", ["mix.bat", "mix"]);
	registerTool("lua", "lua", "Lua / LuaJIT", ["luajit.exe", "lua.exe", "lua54.exe", "lua"], ["-v"]);
	// v0.5.0 Expanded Polyglot Toolchains
	registerTool("zig", "zig", "Zig Compiler", ["zig.exe", "zig"], ["version"]);
	registerTool("swift", "swift", "Swift Toolchain", ["swift.exe", "swift"], ["--version"]);
	registerTool("dart", "dart", "Dart SDK", ["dart.exe", "dart.bat", "dart"], ["--version"]);
	registerTool("scala", "scala", "Scala CLI / Runtime", ["scala.bat", "scala.exe", "scala"], ["--version"]);
	registerTool("scala", "scalac", "Scala Compiler (scalac)", ["scalac.bat", "scalac.exe", "scalac"], ["-version"]);
	registerTool("julia", "julia", "Julia Runtime", ["julia.exe", "julia"], ["--version"]);
	registerTool("r", "rscript", "Rscript", ["Rscript.exe", "Rscript"], ["--version"]);
	registerTool("haskell", "runghc", "Haskell (runghc)", ["runghc.exe", "runghc"], ["--version"]);
	registerTool("haskell", "ghc", "GHC (Haskell)", ["ghc.exe", "ghc"], ["--version"]);
	registerTool("ocaml", "ocaml", "OCaml", ["ocaml.exe", "ocaml"], ["-version"]);
	registerTool("erlang", "erl", "Erlang VM", ["erl.exe", "erl"], ["-version"]);
	registerTool("erlang", "erlc", "Erlang Compiler", ["erlc.exe", "erlc"], ["-v"]);
	registerTool("clojure", "clojure", "Clojure CLI", ["clojure.exe", "clj.exe", "clojure", "clj"], ["--version"]);
	registerTool("d", "dmd", "DMD (D Compiler)", ["dmd.exe", "dmd"], ["--version"]);
	registerTool("d", "rdmd", "RDMD (D Runner)", ["rdmd.exe", "rdmd"], ["--help"]);
	registerTool("fortran", "gfortran", "GNU Fortran", ["gfortran.exe", "gfortran"], ["--version"]);
	registerTool("perl", "perl", "Perl Interpreter", ["perl.exe", "perl"], ["-v"]);
	registerTool("verilog", "iverilog", "Icarus Verilog", ["iverilog.exe", "iverilog"], ["-V"]);
	registerTool("verilog", "vvp", "Icarus Verilog Sim (vvp)", ["vvp.exe", "vvp"], ["-V"]);
	registerTool("vhdl", "ghdl", "GHDL (VHDL)", ["ghdl.exe", "ghdl"], ["--version"]);
	registerTool("asm", "nasm", "NASM Assembler", ["nasm.exe", "nasm"], ["-v"]);
	registerTool("protobuf", "protoc", "Protoc Compiler", ["protoc.exe", "protoc"], ["--version"]);
	registerTool("stex", "pdflatex", "pdfLaTeX", ["pdflatex.exe", "pdflatex"], ["--version"]);
	registerTool("nsis", "makensis", "NSIS Compiler", ["makensis.exe", "makensis"], ["/VERSION"]);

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

	const baseReport: Omit<
		ToolchainResolutionReport,
		"activeCompilerId" | "activeShellId"
	> = {
		compilers,
		shells,
		cmakePath: cmake?.path ?? null,
		ninjaPath: ninja?.path ?? null,
		ctestPath: ctest?.path ?? null,
		makePath: make?.path ?? null,
		clangdPath: clangd?.path ?? null,
		clangFormatPath: clangFormat?.path ?? null,
		gdbPath: gdb?.path ?? lldb?.path ?? null,
		lldbPath: lldb?.path ?? null,
		cppfiltPath: cppfilt?.path ?? null,
		objdumpPath: objdump?.path ?? null,
		dumpbinPath: dumpbin?.path ?? null,
		gitPath: git?.path ?? null,
		ghPath: gh?.path ?? null,
		vcpkgPath: vcpkg?.path ?? null,
		conanPath: conan?.path ?? null,
		duckdbPath: duckdb?.path ?? null,
		sqlite3Path: sqlite3?.path ?? null,
		clangPath: clang?.path ?? null,
		clangTidyPath: clangTidy?.path ?? null,
		cppcheckPath: cppcheck?.path ?? null,
		dockerPath: docker?.path ?? null,
		languageToolchains,
		searchedPaths: [...vsExtraDirs, ...COMMON_TOOL_DIRS],
	};

	cachedBaseScan = { at: Date.now(), report: baseReport };

	return {
		...baseReport,
		activeCompilerId,
		activeShellId,
	};
}
