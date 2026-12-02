import type { Subprocess } from "bun";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import type { DebugSessionState, GdbFrame, GdbVariable } from "../shared/ideTypes";
import type {
	GdbDisasmLine,
	GdbRegisterEntry,
	GdbThreadInfo,
} from "../shared/studioTypes";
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
	private miQueryResolvers = new Map<
		number,
		(res: { status: "done" | "error"; body: string }) => void
	>();
	private bpNumbers = new Map<string, string>();
	private bpTokenToKey = new Map<number, string>();
	private registerNamesCache: string[] = [];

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
		options?: {
			args?: string;
			cwd?: string;
			cppStandard?: "c++23" | "c++20" | "c++17";
		},
	): Promise<DebugSessionState> {
		await this.stop();
		this.bpNumbers.clear();
		this.bpTokenToKey.clear();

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
					resolveGnuStdFlag(mingw.cxxPath, options?.cppStandard ?? "c++23"),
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
			cwd: options?.cwd?.trim() || dirname(targetFileOrExe),
			stdin: "pipe",
			stdout: "pipe",
			stderr: "pipe",
		});

		this.readStream(this.proc.stdout);
		this.readStream(this.proc.stderr);

		if (options?.args?.trim()) {
			const cleanArgs = options.args.trim().replace(/"/g, '\\"');
			this.sendMi(`-exec-arguments ${cleanArgs}`);
		}

		// Insert user breakpoints or break at main if none provided
		if (breakpoints.length > 0) {
			for (const bp of breakpoints) {
				this.setBreakpoint(bp.filePath, bp.line);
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

			const queryCb = this.miQueryResolvers.get(tok);
			if (queryCb) {
				this.miQueryResolvers.delete(tok);
				queryCb({ status: status as "done" | "error", body });
				return;
			}

			const bpKey = this.bpTokenToKey.get(tok);
			if (bpKey) {
				this.bpTokenToKey.delete(tok);
				if (status === "done") {
					const num = extractField(body, "number");
					if (num) this.bpNumbers.set(bpKey, num);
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

	private normalizeBpKey(filePath: string, line: number): string {
		return `${filePath.replace(/\\/g, "/").toLowerCase()}:${line}`;
	}

	setBreakpoint(filePath: string, line: number) {
		if (!this.state.active) return;
		const fp = filePath.replace(/\\/g, "/");
		const tok = this.sendMi(`-break-insert "${fp}:${line}"`);
		if (tok > 0) {
			this.bpTokenToKey.set(tok, this.normalizeBpKey(filePath, line));
		}
	}

	removeBreakpoint(filePath: string, line: number) {
		if (!this.state.active) return;
		const key = this.normalizeBpKey(filePath, line);
		const num = this.bpNumbers.get(key);
		if (num) {
			this.sendMi(`-break-delete ${num}`);
			this.bpNumbers.delete(key);
		}
	}

	clearBreakpoints() {
		if (!this.state.active) return;
		this.sendMi("-break-delete");
		this.bpNumbers.clear();
		this.bpTokenToKey.clear();
	}

	sendConsoleCommand(cmd: string) {
		const trimmed = cmd.trim();
		if (!trimmed || !this.state.active) return;
		this.appendConsole(`(gdb) ${trimmed}`);
		if (trimmed.startsWith("-")) {
			this.sendMi(trimmed);
		} else {
			const escaped = trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
			this.sendMi(`-interpreter-exec console "${escaped}"`);
		}
		this.emit();
	}

	private async miQuery(
		cmd: string,
	): Promise<{ status: "done" | "error"; body: string }> {
		if (!this.proc || !this.state.active) {
			return { status: "error", body: 'msg="Debugger not active"' };
		}
		return new Promise((resolvePromise) => {
			const tok = this.sendMi(cmd);
			this.miQueryResolvers.set(tok, resolvePromise);
			setTimeout(() => {
				if (this.miQueryResolvers.has(tok)) {
					this.miQueryResolvers.delete(tok);
					resolvePromise({ status: "error", body: 'msg="timeout"' });
				}
			}, 3000);
		});
	}

	async setBreakpointCondition(
		filePath: string,
		line: number,
		condition: string,
	): Promise<{ ok: boolean; error?: string }> {
		if (!this.state.active) return { ok: false, error: "Debugger not running" };
		const key = this.normalizeBpKey(filePath, line);
		const num = this.bpNumbers.get(key);
		if (!num) {
			return { ok: false, error: `No tracked GDB breakpoint at ${filePath}:${line}` };
		}
		const clean = condition.trim();
		const res = await this.miQuery(
			clean ? `-break-condition ${num} ${clean}` : `-break-condition ${num}`,
		);
		if (res.status === "error") {
			return { ok: false, error: extractField(res.body, "msg") ?? res.body };
		}
		this.appendConsole(
			clean
				? `[GDB/MI] Breakpoint #${num} condition: ${clean}`
				: `[GDB/MI] Cleared condition on #${num}`,
		);
		this.emit();
		return { ok: true };
	}

	async getThreads(): Promise<GdbThreadInfo[]> {
		const res = await this.miQuery("-thread-info");
		if (res.status !== "done") return [];
		const currentId = extractField(res.body, "current-thread-id") ?? "";
		const threads: GdbThreadInfo[] = [];
		const threadRe = /\{id="(\d+)"[^}]*?\}/g;
		let m: RegExpExecArray | null;
		while ((m = threadRe.exec(res.body)) !== null) {
			const block = m[0];
			const id = extractField(block, "id") ?? m[1];
			threads.push({
				id,
				targetId: extractField(block, "target-id") ?? `Thread ${id}`,
				name: extractField(block, "name"),
				frameFunc: extractField(block, "func"),
				state: extractField(block, "state") ?? "unknown",
				current: id === currentId,
			});
		}
		return threads;
	}

	async selectThread(threadId: string): Promise<DebugSessionState> {
		await this.miQuery(`-thread-select ${threadId}`);
		this.sendMi("-stack-list-frames");
		this.sendMi("-stack-list-variables --all-values");
		return this.getState();
	}

	async readMemoryBytes(
		addressExpr: string,
		count = 128,
	): Promise<{ ok: boolean; begin: string; hexLines: string[]; error?: string }> {
		const safeCount = Math.max(16, Math.min(512, count));
		const addr = addressExpr.trim().replace(/"/g, '\\"');
		if (!addr) return { ok: false, begin: "", hexLines: [], error: "Address required" };
		const res = await this.miQuery(`-data-read-memory-bytes "${addr}" ${safeCount}`);
		if (res.status !== "done") {
			return {
				ok: false,
				begin: "",
				hexLines: [],
				error: extractField(res.body, "msg") ?? res.body,
			};
		}
		const begin = extractField(res.body, "begin") ?? addr;
		const contents = extractField(res.body, "contents") ?? "";
		const baseNum = BigInt(begin.startsWith("0x") ? begin : "0x0");
		const hexLines: string[] = [];
		for (let i = 0; i < contents.length; i += 32) {
			const slice = contents.slice(i, i + 32);
			const bytes: number[] = [];
			for (let j = 0; j < slice.length; j += 2) {
				bytes.push(Number.parseInt(slice.slice(j, j + 2), 16) || 0);
			}
			const offAddr = `0x${(baseNum + BigInt(i / 2)).toString(16).padStart(8, "0")}`;
			const hexCols = bytes
				.map((b) => b.toString(16).padStart(2, "0"))
				.join(" ")
				.padEnd(47, " ");
			const ascii = bytes
				.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : "."))
				.join("");
			hexLines.push(`${offAddr}  ${hexCols}  |${ascii}|`);
		}
		return { ok: true, begin, hexLines };
	}

	async getRegisters(): Promise<GdbRegisterEntry[]> {
		if (!this.state.active) return [];
		if (this.registerNamesCache.length === 0) {
			const namesRes = await this.miQuery("-data-list-register-names");
			if (namesRes.status === "done") {
				const list: string[] = [];
				const qRe = /"([^"]*)"/g;
				let m: RegExpExecArray | null;
				while ((m = qRe.exec(namesRes.body)) !== null) {
					list.push(m[1]);
				}
				this.registerNamesCache = list;
			}
		}
		const valsRes = await this.miQuery("-data-list-register-values x");
		if (valsRes.status !== "done") return [];
		const out: GdbRegisterEntry[] = [];
		const entryRe = /\{number="(\d+)",value="((?:[^"\\]|\\.)*)"\}/g;
		let m: RegExpExecArray | null;
		while ((m = entryRe.exec(valsRes.body)) !== null) {
			const num = Number.parseInt(m[1], 10);
			const name = this.registerNamesCache[num];
			if (!name) continue;
			out.push({ number: num, name, value: unescapeMi(m[2]) });
			if (out.length >= 32) break;
		}
		return out;
	}

	async disassembleAroundPc(): Promise<GdbDisasmLine[]> {
		const res = await this.miQuery('-data-disassemble -s "$pc - 24" -e "$pc + 48" -- 0');
		if (res.status !== "done") return [];
		const lines: GdbDisasmLine[] = [];
		const itemRe = /\{([^}]*)\}/g;
		let m: RegExpExecArray | null;
		while ((m = itemRe.exec(res.body)) !== null) {
			const blk = m[1];
			const address = extractField(blk, "address");
			const inst = extractField(blk, "inst");
			if (!address || !inst) continue;
			const offsetStr = extractField(blk, "offset");
			lines.push({
				address,
				funcName: extractField(blk, "func-name"),
				offset: offsetStr ? Number.parseInt(offsetStr, 10) : undefined,
				inst,
			});
		}
		return lines;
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
