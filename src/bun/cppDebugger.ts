import type { Subprocess } from "bun";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import type { DebugSessionState, GdbFrame, GdbVariable } from "../shared/ideTypes";
import { resolveGnuStdFlag, resolveToolchains } from "./toolchainResolver";

function unescapeMi(raw: string): string {
	return raw
		.replace(/\\n/g, "\n")
		.replace(/\\t/g, "\t")
		.replace(/\\"/g, '"')
		.replace(/\\\\/g, "\\");
}

function extractField(src: string, key: string): string | undefined {
	const re = new RegExp(`${key}="((?:[^"\\\\]|\\\\.)*)"`);
	const m = re.exec(src);
	return m ? unescapeMi(m[1]) : undefined;
}

export class CppDebuggerManager {
	private proc: Subprocess<"pipe", "pipe", "pipe"> | null = null;
	private state: DebugSessionState = {
		active: false,
		paused: false,
		gdbPath: null,
		binaryPath: null,
		currentFile: null,
		currentLine: null,
		frames: [],
		locals: [],
		consoleOutput: "",
	};
	private onUpdate: (state: DebugSessionState) => void;
	private pendingToken = 1;
	private watchExprResolvers = new Map<number, (val: string) => void>();

	constructor(onUpdate: (state: DebugSessionState) => void) {
		this.onUpdate = onUpdate;
	}

	getState(): DebugSessionState {
		return { ...this.state };
	}

	private emit() {
		this.onUpdate(this.getState());
	}

	private appendConsole(line: string) {
		const next = `${this.state.consoleOutput}${line}\n`;
		this.state.consoleOutput =
			next.length > 24_000 ? next.slice(next.length - 18_000) : next;
	}

	private sendMi(cmd: string): number {
		if (!this.proc) return -1;
		const token = this.pendingToken++;
		this.proc.stdin.write(`${token}${cmd}\n`);
		this.proc.stdin.flush();
		return token;
	}

	async start(
		targetFileOrExe: string,
		breakpoints: Array<{ filePath: string; line: number }>,
	): Promise<DebugSessionState> {
		await this.stop();

		const tc = resolveToolchains();
		const gdbPath = tc.gdbPath;
		if (!gdbPath || gdbPath.toLowerCase().includes("lldb")) {
			this.state = {
				active: false,
				paused: false,
				gdbPath: gdbPath,
				binaryPath: null,
				currentFile: null,
				currentLine: null,
				frames: [],
				locals: [],
				consoleOutput:
					"gdb.exe was not found on PATH or in C:\\MinGW\\bin / MSYS2. Install MinGW/GDB to enable interactive stepping.",
			};
			this.emit();
			return this.getState();
		}

		let exePath = targetFileOrExe;
		if (!targetFileOrExe.toLowerCase().endsWith(".exe")) {
			const mingw = tc.compilers.find((c) => c.kind === "mingw") ??
				tc.compilers.find((c) => c.kind === "clang");
			if (!mingw) {
				this.state = {
					active: false,
					paused: false,
					gdbPath,
					binaryPath: null,
					currentFile: null,
					currentLine: null,
					frames: [],
					locals: [],
					consoleOutput:
						"GDB requires a DWARF debug build from MinGW g++ or Clang++ (-g -O0).",
				};
				this.emit();
				return this.getState();
			}

			const outDir = join(tmpdir(), "longwang_dbg");
			mkdirSync(outDir, { recursive: true });
			const stem = basename(targetFileOrExe, extname(targetFileOrExe));
			exePath = join(outDir, `${stem}_dbg.exe`);
			const comp = Bun.spawnSync(
				[
					mingw.cxxPath,
					resolveGnuStdFlag(mingw.cxxPath, "c++23"),
					"-g",
					"-O0",
					targetFileOrExe,
					"-o",
					exePath,
				],
				{
					cwd: dirname(targetFileOrExe),
					stdout: "pipe",
					stderr: "pipe",
				},
			);
			if (comp.exitCode !== 0 || !existsSync(exePath)) {
				this.state = {
					active: false,
					paused: false,
					gdbPath,
					binaryPath: null,
					currentFile: null,
					currentLine: null,
					frames: [],
					locals: [],
					consoleOutput: `Debug compile (-g -O0) failed:\n${comp.stderr.toString()}\n${comp.stdout.toString()}`,
				};
				this.emit();
				return this.getState();
			}
		}

		this.state = {
			active: true,
			paused: false,
			gdbPath,
			binaryPath: exePath,
			currentFile: null,
			currentLine: null,
			frames: [],
			locals: [],
			consoleOutput: `[GDB/MI] Launching ${gdbPath} on ${exePath}\n`,
		};
		this.emit();

		this.proc = Bun.spawn([gdbPath, "--interpreter=mi2", "--quiet", exePath], {
			cwd: dirname(targetFileOrExe),
			stdin: "pipe",
			stdout: "pipe",
			stderr: "pipe",
		});

		this.readStream(this.proc.stdout);
		this.readStream(this.proc.stderr);

		// Insert user breakpoints or break at main if none provided
		if (breakpoints.length > 0) {
			for (const bp of breakpoints) {
				const fp = bp.filePath.replace(/\\/g, "/");
				this.sendMi(`-break-insert "${fp}:${bp.line}"`);
			}
		} else {
			this.sendMi("-break-insert main");
		}
		this.sendMi("-exec-run");
		return this.getState();
	}

	private async readStream(stream: ReadableStream<Uint8Array>) {
		const reader = stream.getReader();
		const decoder = new TextDecoder();
		let buf = "";
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				buf += decoder.decode(value, { stream: true });
				let nl = buf.indexOf("\n");
				while (nl >= 0) {
					const line = buf.slice(0, nl).replace(/\r$/, "");
					buf = buf.slice(nl + 1);
					if (line.trim()) this.handleMiLine(line);
					nl = buf.indexOf("\n");
				}
			}
		} catch {}
	}

	private handleMiLine(line: string) {
		if (line.startsWith('~"')) {
			this.appendConsole(unescapeMi(line.slice(2, -1)).replace(/\n$/, ""));
			this.emit();
			return;
		}
		if (line.startsWith('@"') || line.startsWith('&"')) {
			this.appendConsole(unescapeMi(line.slice(2, -1)).replace(/\n$/, ""));
			this.emit();
			return;
		}

		if (line.startsWith("*stopped")) {
			const reason = extractField(line, "reason") ?? "stopped";
			if (reason.startsWith("exited")) {
				this.state.active = false;
				this.state.paused = false;
				this.state.stopReason = reason;
				this.appendConsole(`[GDB/MI] Target ${reason}`);
				this.emit();
				return;
			}
			const frameBlock = /frame=\{([^}]*)\}/.exec(line)?.[1] ?? "";
			const fullname = extractField(frameBlock, "fullname");
			const file = extractField(frameBlock, "file");
			const lineStr = extractField(frameBlock, "line");
			this.state.paused = true;
			this.state.stopReason = reason;
			this.state.currentFile = fullname ?? file ?? this.state.currentFile;
			this.state.currentLine = lineStr ? Number.parseInt(lineStr, 10) : null;
			this.appendConsole(
				`[GDB/MI] Paused (${reason}) at ${file ?? "?"}:${lineStr ?? "?"}`,
			);
			this.sendMi("-stack-list-frames");
			this.sendMi("-stack-list-variables --all-values");
			this.emit();
			return;
		}

		if (line.startsWith("*running")) {
			this.state.paused = false;
			this.emit();
			return;
		}

		const tokenMatch = /^(\d+)\^(done|error)(?:,(.*))?$/.exec(line);
		if (tokenMatch) {
			const tok = Number.parseInt(tokenMatch[1], 10);
			const status = tokenMatch[2];
			const body = tokenMatch[3] ?? "";

			const evalCb = this.watchExprResolvers.get(tok);
			if (evalCb) {
				this.watchExprResolvers.delete(tok);
				if (status === "done") {
					evalCb(extractField(body, "value") ?? body);
				} else {
					evalCb(`Error: ${extractField(body, "msg") ?? body}`);
				}
				return;
			}

			if (body.startsWith("stack=[")) {
				const frames: GdbFrame[] = [];
				const frameRe = /frame=\{([^}]*)\}/g;
				let m: RegExpExecArray | null;
				while ((m = frameRe.exec(body)) !== null) {
					const inner = m[1];
					frames.push({
						level: Number.parseInt(extractField(inner, "level") ?? "0", 10),
						func: extractField(inner, "func") ?? "?",
						file: extractField(inner, "file") ?? "?",
						fullname: extractField(inner, "fullname"),
						line: Number.parseInt(extractField(inner, "line") ?? "0", 10),
						addr: extractField(inner, "addr") ?? "",
					});
				}
				this.state.frames = frames;
				this.emit();
				return;
			}

			if (body.startsWith("variables=[")) {
				const locals: GdbVariable[] = [];
				const varRe = /\{([^}]*)\}/g;
				let m: RegExpExecArray | null;
				while ((m = varRe.exec(body)) !== null) {
					const inner = m[1];
					const name = extractField(inner, "name");
					const value = extractField(inner, "value");
					if (name) {
						locals.push({ name, value: value ?? "<optimized>" });
					}
				}
				this.state.locals = locals;
				this.emit();
				return;
			}
		}
	}

	continue() {
		this.sendMi("-exec-continue");
	}

	stepOver() {
		this.sendMi("-exec-next");
	}

	stepInto() {
		this.sendMi("-exec-step");
	}

	stepOut() {
		this.sendMi("-exec-finish");
	}

	setBreakpoint(filePath: string, line: number) {
		if (!this.state.active) return;
		const fp = filePath.replace(/\\/g, "/");
		this.sendMi(`-break-insert "${fp}:${line}"`);
	}

	async evaluate(expr: string): Promise<string> {
		if (!this.proc || !this.state.active) return "Debugger not running";
		const escaped = expr.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
		return new Promise((resolvePromise) => {
			const tok = this.sendMi(`-data-evaluate-expression "${escaped}"`);
			this.watchExprResolvers.set(tok, resolvePromise);
			setTimeout(() => {
				if (this.watchExprResolvers.has(tok)) {
					this.watchExprResolvers.delete(tok);
					resolvePromise("<timeout>");
				}
			}, 3000);
		});
	}

	async stop(): Promise<DebugSessionState> {
		if (this.proc) {
			try {
				this.sendMi("-gdb-exit");
				this.proc.kill();
			} catch {}
			this.proc = null;
		}
		this.state.active = false;
		this.state.paused = false;
		this.state.currentLine = null;
		this.state.frames = [];
		this.state.locals = [];
		this.emit();
		return this.getState();
	}
}
