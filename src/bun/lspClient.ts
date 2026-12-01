import { pathToFileURL, fileURLToPath } from "node:url";
import type { LspCompletionItem, LspDiagnostic } from "../shared/rpcSchema";
import { resolveToolchains } from "./toolchainResolver";

interface LspServerSpec {
	command: string;
	args: string[];
}

const SERVER_SPECS: Record<string, LspServerSpec[]> = {
	typescript: [
		{ command: "typescript-language-server", args: ["--stdio"] },
		{ command: "typescript-language-server.cmd", args: ["--stdio"] },
	],
	javascript: [
		{ command: "typescript-language-server", args: ["--stdio"] },
		{ command: "typescript-language-server.cmd", args: ["--stdio"] },
	],
	cpp: [{ command: "clangd", args: [] }],
	c: [{ command: "clangd", args: [] }],
	python: [
		{ command: "pyright-langserver", args: ["--stdio"] },
		{ command: "pylsp", args: [] },
	],
	rust: [{ command: "rust-analyzer", args: [] }],
	go: [{ command: "gopls", args: [] }],
	java: [{ command: "jdtls", args: [] }],
	csharp: [
		{ command: "csharp-ls", args: [] },
		{ command: "OmniSharp", args: ["-lsp"] },
	],
	elixir: [
		{ command: "elixir-ls", args: [] },
		{ command: "language_server.bat", args: [] },
	],
	lua: [{ command: "lua-language-server", args: [] }],
};

interface ActiveServer {
	languageId: string;
	serverName: string;
	proc: ReturnType<typeof Bun.spawn>;
	nextId: number;
	pending: Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>;
	openedUris: Set<string>;
	rxBuffer: Uint8Array;
}

export type DiagnosticsCallback = (
	filePath: string,
	diagnostics: LspDiagnostic[],
) => void;

function mapSeverity(sev?: number): LspDiagnostic["severity"] {
	switch (sev) {
		case 1:
			return "error";
		case 2:
			return "warning";
		case 3:
			return "info";
		default:
			return "hint";
	}
}

export class LspManager {
	private servers = new Map<string, ActiveServer>();
	private onDiagnostics: DiagnosticsCallback;

	constructor(onDiagnostics: DiagnosticsCallback) {
		this.onDiagnostics = onDiagnostics;
	}

	async startServer(
		languageId: string,
		rootPath: string,
		customCommand?: string,
		customArgs?: string[],
	): Promise<{ available: boolean; serverName: string; reason?: string }> {
		const normalizedLang =
			languageId === "tsx" || languageId === "jsx" ? "typescript" : languageId;
		const existing = this.servers.get(normalizedLang);
		if (existing) {
			return { available: true, serverName: existing.serverName };
		}

		const candidates = customCommand
			? [{ command: customCommand, args: customArgs ?? [] }, ...(SERVER_SPECS[normalizedLang] ?? [])]
			: SERVER_SPECS[normalizedLang];
		if (!candidates || candidates.length === 0) {
			return {
				available: false,
				serverName: "Lezer Built-in",
				reason: `No external LSP configured for ${languageId}; using Lezer grammar.`,
			};
		}

		let resolvedCmd: LspServerSpec | null = null;
		for (const spec of candidates) {
			if (Bun.which(spec.command)) {
				resolvedCmd = spec;
				break;
			}
		}
		if (!resolvedCmd && (normalizedLang === "cpp" || normalizedLang === "c")) {
			const tc = resolveToolchains();
			if (tc.clangdPath) {
				resolvedCmd = { command: tc.clangdPath, args: [] };
			}
		}

		if (!resolvedCmd) {
			return {
				available: false,
				serverName: candidates[0].command,
				reason: `${candidates[0].command} not found on PATH (Lezer active).`,
			};
		}

		const proc = Bun.spawn([resolvedCmd.command, ...resolvedCmd.args], {
			cwd: rootPath,
			stdin: "pipe",
			stdout: "pipe",
			stderr: "pipe",
		});

		const srv: ActiveServer = {
			languageId: normalizedLang,
			serverName: resolvedCmd.command,
			proc,
			nextId: 1,
			pending: new Map(),
			openedUris: new Set(),
			rxBuffer: new Uint8Array(0),
		};
		this.servers.set(normalizedLang, srv);
		void this.pumpStdout(srv);

		try {
			const rootUri = pathToFileURL(rootPath).toString();
			await this.sendRequest(srv, "initialize", {
				processId: process.pid,
				rootUri,
				capabilities: {
					textDocument: {
						synchronization: { dynamicRegistration: false, didSave: true },
						completion: {
							completionItem: { snippetSupport: false },
						},
						hover: { contentFormat: ["markdown", "plaintext"] },
						publishDiagnostics: {},
					},
				},
			});
			this.sendNotification(srv, "initialized", {});
			return { available: true, serverName: srv.serverName };
		} catch (err) {
			this.servers.delete(normalizedLang);
			try {
				proc.kill();
			} catch {}
			return {
				available: false,
				serverName: resolvedCmd.command,
				reason: err instanceof Error ? err.message : String(err),
			};
		}
	}

	async syncDocument(
		languageId: string,
		filePath: string,
		text: string,
		version: number,
		isOpen: boolean,
	): Promise<boolean> {
		const normalizedLang =
			languageId === "tsx" || languageId === "jsx" ? "typescript" : languageId;
		const srv = this.servers.get(normalizedLang);
		if (!srv) return false;

		const uri = pathToFileURL(filePath).toString();
		if (isOpen || !srv.openedUris.has(uri)) {
			srv.openedUris.add(uri);
			this.sendNotification(srv, "textDocument/didOpen", {
				textDocument: {
					uri,
					languageId: normalizedLang,
					version,
					text,
				},
			});
		} else {
			this.sendNotification(srv, "textDocument/didChange", {
				textDocument: { uri, version },
				contentChanges: [{ text }],
			});
		}
		return true;
	}

	async completion(
		languageId: string,
		filePath: string,
		line: number,
		character: number,
	): Promise<LspCompletionItem[]> {
		const normalizedLang =
			languageId === "tsx" || languageId === "jsx" ? "typescript" : languageId;
		const srv = this.servers.get(normalizedLang);
		if (!srv) return [];

		try {
			const uri = pathToFileURL(filePath).toString();
			const res = await this.sendRequest(srv, "textDocument/completion", {
				textDocument: { uri },
				position: { line, character },
			});
			const list = Array.isArray(res) ? res : res?.items;
			if (!Array.isArray(list)) return [];
			return list.slice(0, 60).map((item: any) => ({
				label: String(item.label ?? ""),
				detail: item.detail ? String(item.detail) : undefined,
				kind: typeof item.kind === "number" ? item.kind : undefined,
				insertText: item.insertText ? String(item.insertText) : undefined,
			}));
		} catch {
			return [];
		}
	}

	async hover(
		languageId: string,
		filePath: string,
		line: number,
		character: number,
	): Promise<string | null> {
		const normalizedLang =
			languageId === "tsx" || languageId === "jsx" ? "typescript" : languageId;
		const srv = this.servers.get(normalizedLang);
		if (!srv) return null;

		try {
			const uri = pathToFileURL(filePath).toString();
			const res = await this.sendRequest(srv, "textDocument/hover", {
				textDocument: { uri },
				position: { line, character },
			});
			if (!res || !res.contents) return null;
			if (typeof res.contents === "string") return res.contents;
			if (typeof res.contents.value === "string") return res.contents.value;
			if (Array.isArray(res.contents)) {
				return res.contents
					.map((c: any) => (typeof c === "string" ? c : c?.value ?? ""))
					.filter(Boolean)
					.join("\n\n");
			}
			return null;
		} catch {
			return null;
		}
	}

	shutdownAll(): void {
		for (const srv of this.servers.values()) {
			try {
				srv.proc.kill();
			} catch {}
		}
		this.servers.clear();
	}

	private writeFrame(srv: ActiveServer, payload: unknown): void {
		const json = JSON.stringify(payload);
		const body = new TextEncoder().encode(json);
		const header = new TextEncoder().encode(
			`Content-Length: ${body.byteLength}\r\n\r\n`,
		);
		const frame = new Uint8Array(header.byteLength + body.byteLength);
		frame.set(header, 0);
		frame.set(body, header.byteLength);
		if (srv.proc.stdin && typeof srv.proc.stdin !== "number") {
			srv.proc.stdin.write(frame);
		}
	}

	private sendNotification(
		srv: ActiveServer,
		method: string,
		params: unknown,
	): void {
		this.writeFrame(srv, { jsonrpc: "2.0", method, params });
	}

	private sendRequest(
		srv: ActiveServer,
		method: string,
		params: unknown,
	): Promise<any> {
		const id = srv.nextId++;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				if (srv.pending.has(id)) {
					srv.pending.delete(id);
					reject(new Error(`LSP request ${method} timed out`));
				}
			}, 4000);
			srv.pending.set(id, {
				resolve: (v) => {
					clearTimeout(timer);
					resolve(v);
				},
				reject: (e) => {
					clearTimeout(timer);
					reject(e);
				},
			});
			this.writeFrame(srv, { jsonrpc: "2.0", id, method, params });
		});
	}

	private async pumpStdout(srv: ActiveServer): Promise<void> {
		const stdout = srv.proc.stdout;
		if (!stdout || typeof stdout === "number") return;
		const reader = stdout.getReader();
		try {
			while (true) {
				const { value, done } = await reader.read();
				if (done || !value) break;
				const merged = new Uint8Array(srv.rxBuffer.byteLength + value.byteLength);
				merged.set(srv.rxBuffer, 0);
				merged.set(value, srv.rxBuffer.byteLength);
				srv.rxBuffer = merged;
				this.drainFrames(srv);
			}
		} catch {
			// Stream closed
		}
	}

	private drainFrames(srv: ActiveServer): void {
		const decoder = new TextDecoder();
		while (true) {
			const headerEnd = findCrlfCrlf(srv.rxBuffer);
			if (headerEnd === -1) return;

			const headerText = decoder.decode(srv.rxBuffer.subarray(0, headerEnd));
			const match = /Content-Length:\s*(\d+)/i.exec(headerText);
			if (!match) {
				srv.rxBuffer = srv.rxBuffer.subarray(headerEnd + 4);
				continue;
			}
			const contentLength = Number(match[1]);
			const frameEnd = headerEnd + 4 + contentLength;
			if (srv.rxBuffer.byteLength < frameEnd) return;

			const bodyBytes = srv.rxBuffer.subarray(headerEnd + 4, frameEnd);
			srv.rxBuffer = srv.rxBuffer.subarray(frameEnd);

			try {
				const msg = JSON.parse(decoder.decode(bodyBytes));
				this.handleMessage(srv, msg);
			} catch {
				// Ignore malformed JSON frame
			}
		}
	}

	private handleMessage(srv: ActiveServer, msg: any): void {
		if (typeof msg.id === "number" && srv.pending.has(msg.id)) {
			const p = srv.pending.get(msg.id)!;
			srv.pending.delete(msg.id);
			if (msg.error) {
				p.reject(new Error(msg.error.message ?? "LSP error"));
			} else {
				p.resolve(msg.result);
			}
			return;
		}

		if (
			msg.method === "textDocument/publishDiagnostics" &&
			msg.params?.uri &&
			Array.isArray(msg.params.diagnostics)
		) {
			try {
				const filePath = fileURLToPath(msg.params.uri);
				const diagnostics: LspDiagnostic[] = msg.params.diagnostics.map(
					(d: any) => ({
						line: d.range?.start?.line ?? 0,
						col: d.range?.start?.character ?? 0,
						endLine: d.range?.end?.line ?? 0,
						endCol: d.range?.end?.character ?? 0,
						severity: mapSeverity(d.severity),
						message: String(d.message ?? ""),
						source: d.source ? String(d.source) : srv.serverName,
					}),
				);
				this.onDiagnostics(filePath, diagnostics);
			} catch {
				// Ignore invalid URI
			}
		}
	}
}

function findCrlfCrlf(buf: Uint8Array): number {
	for (let i = 0; i + 3 < buf.byteLength; i++) {
		if (
			buf[i] === 13 &&
			buf[i + 1] === 10 &&
			buf[i + 2] === 13 &&
			buf[i + 3] === 10
		) {
			return i;
		}
	}
	return -1;
}
