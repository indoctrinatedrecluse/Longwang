import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import type { LspDiagnostic } from "../shared/rpcSchema";

export interface LspLocationResult {
	filePath: string;
	line: number;
	col: number;
}

export interface LspServerCandidate {
	languageId: string;
	command: string;
	args: string[];
	executablePath: string | null;
}

const LSP_SERVER_MAP: Record<string, { command: string; args: string[] }> = {
	cpp: { command: "clangd", args: ["--background-index", "--clang-tidy"] },
	c: { command: "clangd", args: ["--background-index"] },
	rust: { command: "rust-analyzer", args: [] },
	go: { command: "gopls", args: [] },
	python: { command: "pyright-langserver", args: ["--stdio"] },
	typescript: { command: "typescript-language-server", args: ["--stdio"] },
	javascript: { command: "typescript-language-server", args: ["--stdio"] },
	zig: { command: "zls", args: [] },
	dart: { command: "dart", args: ["language-server", "--protocol=lsp"] },
	java: { command: "jdtls", args: [] },
};

export function detectLspServerForLanguage(languageId: string): LspServerCandidate {
	const key = languageId === "tsx" ? "typescript" : languageId === "jsx" ? "javascript" : languageId;
	const spec = LSP_SERVER_MAP[key];
	if (!spec) {
		return { languageId, command: "", args: [], executablePath: null };
	}
	const exe = Bun.which(spec.command);
	return {
		languageId,
		command: spec.command,
		args: spec.args,
		executablePath: exe,
	};
}

export function listDetectedLspServers(): LspServerCandidate[] {
	return Object.keys(LSP_SERVER_MAP).map((lang) => detectLspServerForLanguage(lang));
}

interface PendingLspRequest {
	resolve: (val: any) => void;
	reject: (err: Error) => void;
	timer: ReturnType<typeof setTimeout>;
}

export class StdioLspClient {
	private proc: Bun.Subprocess<"pipe", "pipe", "pipe"> | null = null;
	private nextId = 1;
	private pending = new Map<number, PendingLspRequest>();
	private openDocs = new Map<string, number>();
	private readBuffer = Buffer.alloc(0);
	private initialized = false;

	constructor(
		readonly languageId: string,
		readonly executablePath: string,
		readonly args: string[],
		readonly rootPath: string,
		private readonly onDiagnostics: (filePath: string, diags: LspDiagnostic[]) => void,
	) {}

	async start(): Promise<boolean> {
		if (this.initialized && this.proc) return true;
		if (!existsSync(this.executablePath)) return false;
		try {
			this.proc = Bun.spawn([this.executablePath, ...this.args], {
				cwd: this.rootPath,
				stdin: "pipe",
				stdout: "pipe",
				stderr: "pipe",
			});
			this.pumpStdout();
			void new Response(this.proc.stderr).text().catch(() => "");

			const rootUri = pathToFileURL(path.resolve(this.rootPath)).toString();
			await this.request("initialize", {
				processId: process.pid,
				rootUri,
				capabilities: {
					textDocument: {
						definition: { dynamicRegistration: false },
						references: { dynamicRegistration: false },
						rename: { prepareSupport: false },
						hover: { contentFormat: ["markdown", "plaintext"] },
						completion: { completionItem: { snippetSupport: true } },
						publishDiagnostics: {},
					},
				},
			});
			this.notify("initialized", {});
			this.initialized = true;
			return true;
		} catch {
			this.stop();
			return false;
		}
	}

	private pumpStdout() {
		if (!this.proc?.stdout) return;
		const reader = (this.proc.stdout as ReadableStream<Uint8Array>).getReader();
		const loop = async () => {
			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					this.readBuffer = Buffer.concat([this.readBuffer, Buffer.from(value)]);
					this.drainFrames();
				}
			} catch {
				// stream closed
			}
		};
		void loop();
	}

	private drainFrames() {
		while (true) {
			const headerEnd = this.readBuffer.indexOf("\r\n\r\n");
			if (headerEnd === -1) return;
			const headerStr = this.readBuffer.subarray(0, headerEnd).toString("ascii");
			const m = /Content-Length:\s*(\d+)/i.exec(headerStr);
			if (!m) {
				this.readBuffer = this.readBuffer.subarray(headerEnd + 4);
				continue;
			}
			const len = Number.parseInt(m[1], 10);
			const totalEnd = headerEnd + 4 + len;
			if (this.readBuffer.length < totalEnd) return;
			const body = this.readBuffer.subarray(headerEnd + 4, totalEnd).toString("utf8");
			this.readBuffer = this.readBuffer.subarray(totalEnd);
			try {
				const msg = JSON.parse(body);
				this.handleMessage(msg);
			} catch {
				// ignore malformed frame
			}
		}
	}

	private handleMessage(msg: any) {
		if (typeof msg.id === "number" && this.pending.has(msg.id)) {
			const pend = this.pending.get(msg.id)!;
			this.pending.delete(msg.id);
			clearTimeout(pend.timer);
			if (msg.error) {
				pend.reject(new Error(msg.error.message || "LSP error"));
			} else {
				pend.resolve(msg.result);
			}
			return;
		}
		if (msg.method === "textDocument/publishDiagnostics" && msg.params?.uri) {
			try {
				const fp = fileURLToPath(msg.params.uri);
				const diags: LspDiagnostic[] = (msg.params.diagnostics ?? []).map((d: any) => ({
					line: d.range?.start?.line ?? 0,
					col: d.range?.start?.character ?? 0,
					endLine: d.range?.end?.line ?? d.range?.start?.line ?? 0,
					endCol: d.range?.end?.character ?? (d.range?.start?.character ?? 0) + 1,
					severity:
						d.severity === 1 ? "error" : d.severity === 2 ? "warning" : "info",
					message: String(d.message ?? ""),
					source: d.source ? String(d.source) : this.commandName(),
				}));
				this.onDiagnostics(fp, diags);
			} catch {}
		}
	}

	private commandName(): string {
		return path.basename(this.executablePath, path.extname(this.executablePath));
	}

	private sendFrame(obj: unknown) {
		if (!this.proc?.stdin) return;
		const json = JSON.stringify(obj);
		const payload = `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n${json}`;
		this.proc.stdin.write(payload);
	}

	notify(method: string, params: unknown) {
		this.sendFrame({ jsonrpc: "2.0", method, params });
	}

	request(method: string, params: unknown, timeoutMs = 4500): Promise<any> {
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				if (this.pending.has(id)) {
					this.pending.delete(id);
					reject(new Error(`LSP timeout on ${method}`));
				}
			}, timeoutMs);
			this.pending.set(id, { resolve, reject, timer });
			this.sendFrame({ jsonrpc: "2.0", id, method, params });
		});
	}

	syncDocument(filePath: string, text: string) {
		const uri = pathToFileURL(path.resolve(filePath)).toString();
		const prevVer = this.openDocs.get(uri);
		if (prevVer === undefined) {
			this.openDocs.set(uri, 1);
			this.notify("textDocument/didOpen", {
				textDocument: { uri, languageId: this.languageId, version: 1, text },
			});
		} else {
			const nextVer = prevVer + 1;
			this.openDocs.set(uri, nextVer);
			this.notify("textDocument/didChange", {
				textDocument: { uri, version: nextVer },
				contentChanges: [{ text }],
			});
		}
	}

	async definition(filePath: string, line: number, character: number): Promise<LspLocationResult[]> {
		const uri = pathToFileURL(path.resolve(filePath)).toString();
		const res = await this.request("textDocument/definition", {
			textDocument: { uri },
			position: { line, character },
		});
		return normalizeLocations(res);
	}

	async references(filePath: string, line: number, character: number): Promise<LspLocationResult[]> {
		const uri = pathToFileURL(path.resolve(filePath)).toString();
		const res = await this.request("textDocument/references", {
			textDocument: { uri },
			position: { line, character },
			context: { includeDeclaration: true },
		});
		return normalizeLocations(res);
	}

	async rename(filePath: string, line: number, character: number, newName: string): Promise<Record<string, Array<{ range: any; newText: string }>>> {
		const uri = pathToFileURL(path.resolve(filePath)).toString();
		const res = await this.request("textDocument/rename", {
			textDocument: { uri },
			position: { line, character },
			newName,
		});
		const out: Record<string, Array<{ range: any; newText: string }>> = {};
		if (res?.changes) {
			for (const [u, edits] of Object.entries<any[]>(res.changes)) {
				try {
					out[fileURLToPath(u)] = edits;
				} catch {}
			}
		}
		return out;
	}

	stop() {
		this.initialized = false;
		for (const pend of this.pending.values()) {
			clearTimeout(pend.timer);
		}
		this.pending.clear();
		try {
			this.proc?.kill();
		} catch {}
		this.proc = null;
	}
}

function normalizeLocations(raw: any): LspLocationResult[] {
	if (!raw) return [];
	const arr = Array.isArray(raw) ? raw : [raw];
	const out: LspLocationResult[] = [];
	for (const item of arr) {
		const uri = item?.uri ?? item?.targetUri;
		const range = item?.range ?? item?.targetSelectionRange ?? item?.targetRange;
		if (typeof uri === "string" && range?.start) {
			try {
				out.push({
					filePath: fileURLToPath(uri),
					line: (range.start.line ?? 0) + 1,
					col: (range.start.character ?? 0) + 1,
				});
			} catch {}
		}
	}
	return out;
}

export class LspManager {
	private clients = new Map<string, StdioLspClient>();

	constructor(private readonly onDiagnostics: (filePath: string, diags: LspDiagnostic[]) => void) {}

	async getClient(languageId: string, rootPath: string): Promise<StdioLspClient | null> {
		const candidate = detectLspServerForLanguage(languageId);
		if (!candidate.executablePath) return null;
		const key = `${candidate.command}::${path.resolve(rootPath)}`;
		let existing = this.clients.get(key);
		if (existing) return existing;
		existing = new StdioLspClient(
			languageId,
			candidate.executablePath,
			candidate.args,
			rootPath,
			this.onDiagnostics,
		);
		const ok = await existing.start();
		if (!ok) return null;
		this.clients.set(key, existing);
		return existing;
	}

	stopAll() {
		for (const c of this.clients.values()) c.stop();
		this.clients.clear();
	}
}
