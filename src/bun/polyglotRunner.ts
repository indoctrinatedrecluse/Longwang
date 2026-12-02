import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import type { ResolvedLanguageEntry } from "../shared/extensionTypes";
import type { CppAssemblyResult, PolyglotRunResult } from "../shared/ideTypes";
import { compileAndRunSingleCpp } from "./cppIde";
import { resolveGnuStdFlag, resolveToolchains } from "./toolchainResolver";

function findAncestorWithFile(startDir: string, fileName: string): string | null {
	let cur = resolve(startDir);
	for (let i = 0; i < 8; i++) {
		if (existsSync(join(cur, fileName))) return cur;
		const parent = dirname(cur);
		if (parent === cur) break;
		cur = parent;
	}
	return null;
}

function runProc(
	cmd: string[],
	cwd: string,
	timeoutMs = 30_000,
): { exitCode: number; stdout: string; stderr: string } {
	const proc = Bun.spawnSync(cmd, {
		cwd,
		stdout: "pipe",
		stderr: "pipe",
		env: { ...process.env },
	});
	void timeoutMs;
	return {
		exitCode: proc.exitCode ?? 1,
		stdout: proc.stdout.toString(),
		stderr: proc.stderr.toString(),
	};
}

export async function runPolyglotFile(
	filePath: string,
	languageId: string,
	workspaceRoot: string,
	resolvedLanguages: ResolvedLanguageEntry[],
	preferredCompilerId?: string,
	cppStandard: "c++23" | "c++20" | "c++17" = "c++23",
): Promise<PolyglotRunResult> {
	const t0 = performance.now();
	const activeLang = resolvedLanguages.find((l) => l.id === languageId);
	if (!activeLang) {
		return {
			ok: false,
			languageId,
			toolUsed: "extension-gate",
			commandLine: "",
			exitCode: 1,
			elapsedMs: 0,
			stdout: "",
			stderr: "",
			error: `Language extension for "${languageId}" is disabled or license-locked in Extension Manager.`,
		};
	}

	const tc = resolveToolchains(preferredCompilerId);
	const findTool = (id: string) =>
		tc.languageToolchains.find((t) => t.toolId === id);
	const fileDir = dirname(filePath);
	const stem = basename(filePath, extname(filePath));
	const scratchDir = join(tmpdir(), "longwang_polyglot");
	mkdirSync(scratchDir, { recursive: true });

	if (languageId === "cpp" || languageId === "c") {
		const res = await compileAndRunSingleCpp(
			filePath,
			preferredCompilerId,
			cppStandard,
		);
		return {
			ok: res.ok,
			languageId,
			toolUsed: preferredCompilerId || tc.activeCompilerId,
			commandLine: `${preferredCompilerId || tc.activeCompilerId} (${cppStandard}) ${basename(filePath)}`,
			exitCode: res.exitCode,
			elapsedMs: res.elapsedMs,
			stdout: res.output,
			stderr: res.ok ? "" : res.diagnostics.map((d) => d.message).join("\n"),
		};
	}

	if (languageId === "rust") {
		const cargoRoot = findAncestorWithFile(fileDir, "Cargo.toml");
		const cargo = findTool("cargo");
		if (cargoRoot && cargo) {
			const res = runProc([cargo.executablePath, "run", "--quiet"], cargoRoot);
			return {
				ok: res.exitCode === 0,
				languageId,
				toolUsed: cargo.name,
				commandLine: `"${cargo.executablePath}" run --quiet`,
				exitCode: res.exitCode,
				elapsedMs: Math.round(performance.now() - t0),
				stdout: res.stdout,
				stderr: res.stderr,
			};
		}
		const rustc = findTool("rustc");
		if (!rustc) {
			return {
				ok: false,
				languageId,
				toolUsed: "rustc",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "Neither cargo nor rustc detected in PATH or ~/.cargo/bin.",
			};
		}
		const outExe = join(scratchDir, `${stem}.exe`);
		const comp = runProc(
			[rustc.executablePath, filePath, "-o", outExe],
			fileDir,
		);
		if (comp.exitCode !== 0) {
			return {
				ok: false,
				languageId,
				toolUsed: rustc.name,
				commandLine: `"${rustc.executablePath}" "${filePath}" -o "${outExe}"`,
				exitCode: comp.exitCode,
				elapsedMs: Math.round(performance.now() - t0),
				stdout: comp.stdout,
				stderr: comp.stderr,
			};
		}
		const run = runProc([outExe], fileDir);
		return {
			ok: run.exitCode === 0,
			languageId,
			toolUsed: rustc.name,
			commandLine: `"${outExe}"`,
			exitCode: run.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: run.stdout,
			stderr: run.stderr,
		};
	}

	if (languageId === "go") {
		const go = findTool("go");
		if (!go) {
			return {
				ok: false,
				languageId,
				toolUsed: "go",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "Go toolchain (go.exe) not found.",
			};
		}
		const res = runProc([go.executablePath, "run", filePath], fileDir);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: go.name,
			commandLine: `"${go.executablePath}" run "${filePath}"`,
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (languageId === "java") {
		const javac = findTool("javac");
		const java = findTool("java");
		if (!javac || !java) {
			return {
				ok: false,
				languageId,
				toolUsed: "jdk",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "JDK (javac / java) not found.",
			};
		}
		const classesDir = join(scratchDir, "java_classes");
		mkdirSync(classesDir, { recursive: true });
		const comp = runProc(
			[javac.executablePath, "-d", classesDir, filePath],
			fileDir,
		);
		if (comp.exitCode !== 0) {
			return {
				ok: false,
				languageId,
				toolUsed: javac.name,
				commandLine: `"${javac.executablePath}" -d "${classesDir}" "${filePath}"`,
				exitCode: comp.exitCode,
				elapsedMs: Math.round(performance.now() - t0),
				stdout: comp.stdout,
				stderr: comp.stderr,
			};
		}
		const src = readFileSync(filePath, "utf8");
		const pkgMatch = /^\s*package\s+([\w.]+)\s*;/m.exec(src);
		const clsMatch = /\bclass\s+(\w+)/.exec(src);
		const mainClass = pkgMatch
			? `${pkgMatch[1]}.${clsMatch?.[1] ?? stem}`
			: (clsMatch?.[1] ?? stem);
		const run = runProc(
			[java.executablePath, "-cp", classesDir, mainClass],
			fileDir,
		);
		return {
			ok: run.exitCode === 0,
			languageId,
			toolUsed: java.name,
			commandLine: `"${java.executablePath}" -cp "${classesDir}" ${mainClass}`,
			exitCode: run.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: run.stdout,
			stderr: run.stderr,
		};
	}

	if (languageId === "csharp") {
		const dotnet = findTool("dotnet");
		if (!dotnet) {
			return {
				ok: false,
				languageId,
				toolUsed: "dotnet",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: ".NET SDK (dotnet.exe) not found.",
			};
		}
		const csproj = findAncestorWithFile(fileDir, `${basename(fileDir)}.csproj`) ??
			findAncestorWithFile(fileDir, `${basename(workspaceRoot)}.csproj`);
		if (csproj) {
			const res = runProc([dotnet.executablePath, "run"], csproj);
			return {
				ok: res.exitCode === 0,
				languageId,
				toolUsed: dotnet.name,
				commandLine: `"${dotnet.executablePath}" run`,
				exitCode: res.exitCode,
				elapsedMs: Math.round(performance.now() - t0),
				stdout: res.stdout,
				stderr: res.stderr,
			};
		}
		// Single-file ephemeral C# project runner
		const singleProjDir = join(scratchDir, `cs_${stem}`);
		mkdirSync(singleProjDir, { recursive: true });
		writeFileSync(
			join(singleProjDir, "Program.cs"),
			readFileSync(filePath, "utf8"),
			"utf8",
		);
		writeFileSync(
			join(singleProjDir, "app.csproj"),
			`<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n    <TargetFramework>net9.0</TargetFramework>\n    <ImplicitUsings>enable</ImplicitUsings>\n    <Nullable>enable</Nullable>\n  </PropertyGroup>\n</Project>\n`,
			"utf8",
		);
		const res = runProc([dotnet.executablePath, "run", "--nologo"], singleProjDir);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: dotnet.name,
			commandLine: `"${dotnet.executablePath}" run (${basename(filePath)})`,
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (languageId === "python") {
		const py = findTool("python");
		if (!py) {
			return {
				ok: false,
				languageId,
				toolUsed: "python",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "Python interpreter not found.",
			};
		}
		const res = runProc([py.executablePath, filePath], fileDir);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: py.name,
			commandLine: `"${py.executablePath}" "${filePath}"`,
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (
		languageId === "typescript" ||
		languageId === "tsx" ||
		languageId === "javascript" ||
		languageId === "jsx"
	) {
		const bun = findTool("bun");
		const node = findTool("node");
		const runner = bun ?? (languageId === "javascript" ? node : undefined);
		if (!runner) {
			return {
				ok: false,
				languageId,
				toolUsed: "bun/node",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "Bun or Node.js runtime not found.",
			};
		}
		const args =
			runner.toolId === "bun"
				? [runner.executablePath, "run", filePath]
				: [runner.executablePath, filePath];
		const res = runProc(args, fileDir);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: runner.name,
			commandLine: args.map((a) => `"${a}"`).join(" "),
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (languageId === "elixir") {
		const elixir = findTool("elixir");
		if (!elixir) {
			return {
				ok: false,
				languageId,
				toolUsed: "elixir",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "Elixir runtime (elixir.exe / elixir.bat) not found.",
			};
		}
		const mixRoot = findAncestorWithFile(fileDir, "mix.exs");
		const mix = findTool("mix");
		const cmd =
			mixRoot && mix
				? [mix.executablePath, "run", filePath]
				: [elixir.executablePath, filePath];
		const res = runProc(cmd, mixRoot ?? fileDir);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: elixir.name,
			commandLine: cmd.join(" "),
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (languageId === "lua") {
		const lua = findTool("lua");
		if (!lua) {
			return {
				ok: false,
				languageId,
				toolUsed: "lua",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "Lua / LuaJIT interpreter not found.",
			};
		}
		const res = runProc([lua.executablePath, filePath], fileDir);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: lua.name,
			commandLine: `"${lua.executablePath}" "${filePath}"`,
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (languageId === "powershell") {
		const sh =
			tc.shells.find((s) => s.id === "pwsh") ??
			tc.shells.find((s) => s.id === "powershell");
		if (!sh) {
			return {
				ok: false,
				languageId,
				toolUsed: "powershell",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "PowerShell executable not found.",
			};
		}
		const res = runProc(
			[
				sh.executablePath,
				"-NoProfile",
				"-ExecutionPolicy",
				"Bypass",
				"-File",
				filePath,
			],
			fileDir,
		);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: sh.name,
			commandLine: `"${sh.executablePath}" -File "${filePath}"`,
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (languageId === "brainfuck") {
		const code = readFileSync(filePath, "utf8");
		const res = executeBrainfuck(code);
		return {
			ok: res.ok,
			languageId,
			toolUsed: "Longwang Brainfuck VM",
			commandLine: `brainfuck-vm "${basename(filePath)}"`,
			exitCode: res.ok ? 0 : 1,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.output,
			stderr: res.error ?? "",
		};
	}

	if (languageId === "xml") {
		const src = readFileSync(filePath, "utf8");
		const check = validateXmlWellFormedness(src);
		return {
			ok: check.ok,
			languageId,
			toolUsed: "Longwang XML Validator",
			commandLine: `xml-check "${basename(filePath)}"`,
			exitCode: check.ok ? 0 : 1,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: check.ok ? check.summary : "",
			stderr: check.ok ? "" : check.summary,
		};
	}

	const simpleToolRunners: Record<
		string,
		{ toolIds: string[]; makeArgs: (exe: string, fp: string) => string[]; missingMsg: string }
	> = {
		zig: {
			toolIds: ["zig"],
			makeArgs: (exe, fp) => [exe, "run", fp],
			missingMsg: "Zig compiler (zig) not found.",
		},
		swift: {
			toolIds: ["swift"],
			makeArgs: (exe, fp) => [exe, fp],
			missingMsg: "Swift toolchain (swift) not found.",
		},
		dart: {
			toolIds: ["dart"],
			makeArgs: (exe, fp) => [exe, "run", fp],
			missingMsg: "Dart SDK (dart) not found.",
		},
		scala: {
			toolIds: ["scala"],
			makeArgs: (exe, fp) => [exe, fp],
			missingMsg: "Scala CLI/runtime (scala) not found.",
		},
		julia: {
			toolIds: ["julia"],
			makeArgs: (exe, fp) => [exe, fp],
			missingMsg: "Julia runtime (julia) not found.",
		},
		r: {
			toolIds: ["rscript"],
			makeArgs: (exe, fp) => [exe, fp],
			missingMsg: "R interpreter (Rscript) not found.",
		},
		haskell: {
			toolIds: ["runghc"],
			makeArgs: (exe, fp) => [exe, fp],
			missingMsg: "Haskell runner (runghc / ghc) not found.",
		},
		ocaml: {
			toolIds: ["ocaml"],
			makeArgs: (exe, fp) => [exe, fp],
			missingMsg: "OCaml interpreter (ocaml) not found.",
		},
		clojure: {
			toolIds: ["clojure"],
			makeArgs: (exe, fp) => [exe, "-M", fp],
			missingMsg: "Clojure CLI (clojure / clj) not found.",
		},
		d: {
			toolIds: ["rdmd", "dmd"],
			makeArgs: (exe, fp) => (exe.toLowerCase().includes("rdmd") ? [exe, fp] : [exe, "-run", fp]),
			missingMsg: "D compiler (rdmd / dmd) not found.",
		},
		perl: {
			toolIds: ["perl"],
			makeArgs: (exe, fp) => [exe, fp],
			missingMsg: "Perl interpreter (perl) not found.",
		},
	};

	const mapped = simpleToolRunners[languageId];
	if (mapped) {
		const tool = mapped.toolIds.map((id) => findTool(id)).find(Boolean);
		if (!tool) {
			return {
				ok: false,
				languageId,
				toolUsed: mapped.toolIds[0],
				commandLine: "",
				exitCode: 1,
				elapsedMs: Math.round(performance.now() - t0),
				stdout: "",
				stderr: mapped.missingMsg,
			};
		}
		const args = mapped.makeArgs(tool.executablePath, filePath);
		const res = runProc(args, fileDir);
		return {
			ok: res.exitCode === 0,
			languageId,
			toolUsed: tool.name,
			commandLine: args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" "),
			exitCode: res.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: res.stdout,
			stderr: res.stderr,
		};
	}

	if (languageId === "fortran") {
		const gf = findTool("gfortran");
		if (!gf) {
			return {
				ok: false,
				languageId,
				toolUsed: "gfortran",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "GNU Fortran (gfortran) not found.",
			};
		}
		const outExe = join(scratchDir, `${stem}_f90.exe`);
		const comp = runProc([gf.executablePath, filePath, "-o", outExe], fileDir);
		if (comp.exitCode !== 0) {
			return {
				ok: false,
				languageId,
				toolUsed: gf.name,
				commandLine: `"${gf.executablePath}" "${filePath}" -o "${outExe}"`,
				exitCode: comp.exitCode,
				elapsedMs: Math.round(performance.now() - t0),
				stdout: comp.stdout,
				stderr: comp.stderr,
			};
		}
		const run = runProc([outExe], fileDir);
		return {
			ok: run.exitCode === 0,
			languageId,
			toolUsed: gf.name,
			commandLine: `"${outExe}"`,
			exitCode: run.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: run.stdout,
			stderr: run.stderr,
		};
	}

	if (languageId === "verilog") {
		const iv = findTool("iverilog");
		const vvp = findTool("vvp");
		if (!iv || !vvp) {
			return {
				ok: false,
				languageId,
				toolUsed: "iverilog",
				commandLine: "",
				exitCode: 1,
				elapsedMs: 0,
				stdout: "",
				stderr: "Icarus Verilog (iverilog / vvp) not found.",
			};
		}
		const vvpOut = join(scratchDir, `${stem}.vvp`);
		const comp = runProc([iv.executablePath, "-g2012", "-o", vvpOut, filePath], fileDir);
		if (comp.exitCode !== 0) {
			return {
				ok: false,
				languageId,
				toolUsed: iv.name,
				commandLine: `"${iv.executablePath}" -g2012 -o "${vvpOut}" "${filePath}"`,
				exitCode: comp.exitCode,
				elapsedMs: Math.round(performance.now() - t0),
				stdout: comp.stdout,
				stderr: comp.stderr,
			};
		}
		const sim = runProc([vvp.executablePath, vvpOut], fileDir);
		return {
			ok: sim.exitCode === 0,
			languageId,
			toolUsed: `${iv.name} + vvp`,
			commandLine: `"${vvp.executablePath}" "${vvpOut}"`,
			exitCode: sim.exitCode,
			elapsedMs: Math.round(performance.now() - t0),
			stdout: sim.stdout,
			stderr: sim.stderr,
		};
	}

	return {
		ok: false,
		languageId,
		toolUsed: "none",
		commandLine: "",
		exitCode: 1,
		elapsedMs: Math.round(performance.now() - t0),
		stdout: "",
		stderr: `No execution runner registered for "${languageId}".`,
	};
}

export function executeBrainfuck(program: string, input = "", maxSteps = 250_000): {
	ok: boolean;
	output: string;
	error?: string;
} {
	const code = program.replace(/[^><+\-.,[\]]/g, "");
	const jumpMap = new Map<number, number>();
	const stack: number[] = [];
	for (let i = 0; i < code.length; i++) {
		if (code[i] === "[") stack.push(i);
		else if (code[i] === "]") {
			const open = stack.pop();
			if (open === undefined) {
				return { ok: false, output: "", error: `Unmatched ']' at instruction #${i}` };
			}
			jumpMap.set(open, i);
			jumpMap.set(i, open);
		}
	}
	if (stack.length > 0) {
		return { ok: false, output: "", error: "Unclosed '[' loop in Brainfuck program." };
	}

	const tape = new Uint8Array(30_000);
	let ptr = 0;
	let inIdx = 0;
	let steps = 0;
	let out = "";

	for (let ip = 0; ip < code.length; ip++) {
		if (++steps > maxSteps) {
			return {
				ok: false,
				output: out,
				error: `Execution halted after ${maxSteps} instructions (loop timeout).`,
			};
		}
		const op = code[ip];
		if (op === ">") ptr = (ptr + 1) % tape.length;
		else if (op === "<") ptr = (ptr - 1 + tape.length) % tape.length;
		else if (op === "+") tape[ptr] = (tape[ptr] + 1) & 0xff;
		else if (op === "-") tape[ptr] = (tape[ptr] - 1) & 0xff;
		else if (op === ".") out += String.fromCharCode(tape[ptr]);
		else if (op === ",") tape[ptr] = inIdx < input.length ? input.charCodeAt(inIdx++) & 0xff : 0;
		else if (op === "[" && tape[ptr] === 0) ip = jumpMap.get(ip)!;
		else if (op === "]" && tape[ptr] !== 0) ip = jumpMap.get(ip)!;
	}
	return { ok: true, output: out };
}

export function validateXmlWellFormedness(src: string): { ok: boolean; summary: string } {
	const stripped = src
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<\?[\s\S]*?\?>/g, "")
		.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")
		.replace(/<!DOCTYPE[\s\S]*?>/gi, "");
	const stack: string[] = [];
	const reTag = /<\s*(\/?)([A-Za-z_][\w:.-]*)(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)\s*>/g;
	let m: RegExpExecArray | null;
	let tagCount = 0;
	while ((m = reTag.exec(stripped)) !== null) {
		tagCount++;
		const closing = m[1] === "/";
		const tag = m[2];
		const selfClosing = m[3] === "/";
		if (selfClosing) continue;
		if (closing) {
			const top = stack.pop();
			if (top !== tag) {
				return {
					ok: false,
					summary: `XML mismatch: expected </${top ?? "EOF"}>, found </${tag}>`,
				};
			}
		} else {
			stack.push(tag);
		}
	}
	if (stack.length > 0) {
		return { ok: false, summary: `Unclosed XML tag(s): ${stack.join(", ")}` };
	}
	if (tagCount === 0) {
		return { ok: false, summary: "No valid XML elements found." };
	}
	return { ok: true, summary: `XML well-formed (${tagCount} tags checked).` };
}

export function compileCppExplorer(
	filePath: string,
	sourceText: string,
	mode: "assembly" | "preprocessed",
	optLevel: "-O0" | "-O1" | "-O2" | "-O3",
	preferredCompilerId?: string,
): CppAssemblyResult {
	const t0 = performance.now();
	const tc = resolveToolchains(preferredCompilerId);
	// Prefer g++ / clang++ for clean Intel AT&T-free assembly & fast -E; fall back to MSVC
	const chosen =
		tc.compilers.find((c) => c.id === preferredCompilerId) ??
		tc.compilers.find((c) => c.kind === "clang" || c.kind === "mingw") ??
		tc.compilers[0];

	if (!chosen) {
		return {
			ok: false,
			compilerUsed: "none",
			optLevel,
			mode,
			output: "No C++ compiler (MinGW, Clang++, or MSVC) detected.",
			elapsedMs: 0,
			demangled: false,
		};
	}

	const workDir = join(tmpdir(), `longwang_asm_${Date.now()}`);
	mkdirSync(workDir, { recursive: true });
	const ext = extname(filePath) || ".cpp";
	const srcCopy = join(workDir, `unit${ext}`);
	const outPath = join(workDir, mode === "assembly" ? "unit.s" : "unit.ii");
	writeFileSync(srcCopy, sourceText, "utf8");

	try {
		if (chosen.kind === "mingw" || chosen.kind === "clang") {
			const stdFlag = resolveGnuStdFlag(chosen.cxxPath, "c++23");
			const args =
				mode === "assembly"
					? [
							chosen.cxxPath,
							stdFlag,
							optLevel,
							"-S",
							"-masm=intel",
							"-fno-asynchronous-unwind-tables",
							"-fverbose-asm",
							"-I",
							dirname(filePath),
							srcCopy,
							"-o",
							outPath,
						]
					: [
							chosen.cxxPath,
							stdFlag,
							"-E",
							"-I",
							dirname(filePath),
							srcCopy,
							"-o",
							outPath,
						];

			const res = Bun.spawnSync(args, {
				cwd: dirname(filePath),
				stdout: "pipe",
				stderr: "pipe",
			});
			if (res.exitCode !== 0 || !existsSync(outPath)) {
				return {
					ok: false,
					compilerUsed: chosen.name,
					optLevel,
					mode,
					output: `${res.stdout.toString()}\n${res.stderr.toString()}`.trim(),
					elapsedMs: Math.round(performance.now() - t0),
					demangled: false,
				};
			}

			let text = readFileSync(outPath, "utf8");
			let demangled = false;
			if (mode === "assembly" && tc.cppfiltPath) {
				const filt = Bun.spawnSync([tc.cppfiltPath], {
					stdin: Buffer.from(text, "utf8"),
					stdout: "pipe",
					stderr: "pipe",
				});
				if (filt.exitCode === 0) {
					text = filt.stdout.toString();
					demangled = true;
				}
			}

			// Trim massive system preprocessor expansion lines gracefully if huge
			if (mode === "preprocessed" && text.length > 160_000) {
				text = `/* Truncated to last 120KB of ${text.length} chars */\n${text.slice(text.length - 120_000)}`;
			}

			return {
				ok: true,
				compilerUsed: chosen.name,
				optLevel,
				mode,
				output: text,
				elapsedMs: Math.round(performance.now() - t0),
				demangled,
			};
		}

		// MSVC path
		if (!chosen.vcvarsPath) {
			return {
				ok: false,
				compilerUsed: chosen.name,
				optLevel,
				mode,
				output: "MSVC vcvars64.bat path missing.",
				elapsedMs: Math.round(performance.now() - t0),
				demangled: false,
			};
		}
		const msvcOpt = optLevel === "-O0" ? "/Od" : optLevel === "-O1" ? "/O1" : "/O2";
		const msvcCmd =
			mode === "assembly"
				? `call "${chosen.vcvarsPath}" >nul 2>&1 && cl /nologo /std:c++latest /EHsc ${msvcOpt} /I "${dirname(filePath)}" /FAs /Fa"${outPath}" /c "${srcCopy}" /Fo"${join(workDir, "unit.obj")}"`
				: `call "${chosen.vcvarsPath}" >nul 2>&1 && cl /nologo /std:c++latest /I "${dirname(filePath)}" /EP "${srcCopy}"`;

		const res = Bun.spawnSync(["cmd.exe", "/c", msvcCmd], {
			cwd: dirname(filePath),
			stdout: "pipe",
			stderr: "pipe",
		});

		const outputText =
			mode === "assembly"
				? existsSync(outPath)
					? readFileSync(outPath, "utf8")
					: `${res.stdout.toString()}\n${res.stderr.toString()}`
				: res.stdout.toString() || res.stderr.toString();

		return {
			ok: res.exitCode === 0,
			compilerUsed: chosen.name,
			optLevel,
			mode,
			output:
				outputText.length > 160_000
					? outputText.slice(outputText.length - 120_000)
					: outputText,
			elapsedMs: Math.round(performance.now() - t0),
			demangled: mode === "assembly",
		};
	} finally {
		try {
			rmSync(workDir, { recursive: true, force: true });
		} catch {}
	}
}
