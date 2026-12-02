import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
	AGENT_METHODS,
	type AnyMessage,
	CLIENT_METHODS,
	type ClientConnection,
	PROTOCOL_VERSION,
	type RequestPermissionRequest,
	type RequestPermissionResponse,
	type SessionNotification,
	client,
	ndJsonStream,
} from "@agentclientprotocol/sdk";
import type {
	AgentPermissionMode,
	AgyBinaryStatus,
	AiChatMessage,
	AiCommandRecord,
	AiPendingApproval,
	AiStreamEvent,
	AiToolCallRecord,
	AiWriteRecord,
} from "../shared/aiTypes";
import {
	buildControlledAdditionalContext,
	persistWorkspaceChatSession,
} from "./chatHistoryStore";
import type { SqliteStore } from "./sqliteStore";

const ACP_BINARY_SETTING_KEY = "acp_binary_path";

const pendingAcpApprovals = new Map<string, (approved: boolean) => void>();

interface ActiveAcpTurnState {
	threadId: string;
	mode: AgentPermissionMode;
	workspaceRoot: string;
	emit: (event: AiStreamEvent) => void;
	onFileWritten?: (absPath: string, content: string) => void;
	reasoning: string;
	text: string;
	toolCalls: Map<string, AiToolCallRecord>;
	writes: AiWriteRecord[];
	commands: AiCommandRecord[];
}

interface AcpSessionHandle {
	proc: Bun.Subprocess<"pipe", "pipe", "pipe">;
	connection: ClientConnection;
	sessionId: string;
	exePath: string;
	mode: AgentPermissionMode;
	workspaceRoot: string;
	activeTurn: ActiveAcpTurnState | null;
}

const activeSessions = new Map<string, AcpSessionHandle>();

export function resolveAcpPendingApproval(approvalId: string, approved: boolean): boolean {
	const resolver = pendingAcpApprovals.get(approvalId);
	if (!resolver) return false;
	pendingAcpApprovals.delete(approvalId);
	resolver(approved);
	return true;
}

function getCandidateBinaryPaths(store: SqliteStore, manualPath?: string | null): Array<{ path: string; source: AgyBinaryStatus["source"] }> {
	const out: Array<{ path: string; source: AgyBinaryStatus["source"] }> = [];
	const seen = new Set<string>();
	const push = (candidate: string | null | undefined, source: AgyBinaryStatus["source"]) => {
		const trimmed = (candidate ?? "").trim();
		if (!trimmed) return;
		const key = process.platform === "win32" ? trimmed.toLowerCase() : trimmed;
		if (seen.has(key)) return;
		seen.add(key);
		out.push({ path: trimmed, source });
	};

	const storedManual = store.getSession(ACP_BINARY_SETTING_KEY);
	push(manualPath, "manual");
	push(storedManual, "manual");

	for (const cmd of ["agy", "agy.exe", "agy.cmd", "antigravity"]) {
		const found = Bun.which(cmd);
		if (found) push(found, "PATH");
	}

	if (process.platform === "win32") {
		const localAppData = process.env.LOCALAPPDATA ?? "";
		const userProfile = process.env.USERPROFILE ?? "";
		if (localAppData) {
			push(path.join(localAppData, "agy", "bin", "agy.exe"), "fallback-dir");
			push(path.join(localAppData, "agy", "bin", "agy.cmd"), "fallback-dir");
			push(path.join(localAppData, "Programs", "Antigravity", "bin", "agy.cmd"), "fallback-dir");
			push(path.join(localAppData, "Programs", "Antigravity", "Antigravity.exe"), "fallback-dir");
		}
		if (userProfile) {
			push(path.join(userProfile, ".local", "bin", "agy.exe"), "fallback-dir");
			push(path.join(userProfile, ".local", "bin", "agy.cmd"), "fallback-dir");
		}
	} else {
		const home = process.env.HOME ?? "";
		push("/usr/local/bin/agy", "fallback-dir");
		if (home) {
			push(path.join(home, ".local", "bin", "agy"), "fallback-dir");
		}
	}

	return out;
}

async function probeBinaryVersion(exePath: string): Promise<string | null> {
	try {
		const isBatch = /\.(cmd|bat)$/i.test(exePath);
		const argv = isBatch ? ["cmd.exe", "/c", exePath, "--version"] : [exePath, "--version"];
		const proc = Bun.spawn(argv, { stdout: "pipe", stderr: "pipe" });
		const timer = setTimeout(() => {
			try {
				proc.kill();
			} catch {
				// ignore
			}
		}, 2500);
		const out = await new Response(proc.stdout).text();
		await proc.exited;
		clearTimeout(timer);
		const line = out.trim().split(/\r?\n/)[0]?.trim();
		return line || null;
	} catch {
		return null;
	}
}

export async function getAgyBinaryStatus(store: SqliteStore, manualPath?: string | null): Promise<AgyBinaryStatus> {
	if (typeof manualPath === "string" && manualPath.trim().length > 0) {
		store.setSession(ACP_BINARY_SETTING_KEY, manualPath.trim());
	}

	const candidates = getCandidateBinaryPaths(store, manualPath);
	const searchedPaths = candidates.map((c) => c.path);

	for (const candidate of candidates) {
		if (existsSync(candidate.path)) {
			const version = await probeBinaryVersion(candidate.path);
			return {
				found: true,
				executablePath: candidate.path,
				source: candidate.source,
				version,
				searchedPaths,
				installGuide: buildInstallGuide(),
				accountHint:
					"Sign in with your personal Google AI (Pro / Ultra) or workspace Business Google account via 'Sign In with Google (agy acp --login)'.",
			};
		}
	}

	return {
		found: false,
		executablePath: null,
		source: "none",
		version: null,
		searchedPaths,
		installGuide: buildInstallGuide(),
		accountHint:
			"Install Google Antigravity CLI (`agy`) or browse directly to an existing `agy.exe` / `agy.cmd` executable on disk.",
	};
}

export function clearManualAgyPath(store: SqliteStore): void {
	store.setSession(ACP_BINARY_SETTING_KEY, "");
}

function buildInstallGuide(): string[] {
	return [
		"1. Install Google Antigravity IDE / CLI (`agy`) from https://antigravity.google/download (includes `agy.exe` / `agy.cmd` with `acp` subcommand).",
		"2. Ensure `%LOCALAPPDATA%\\agy\\bin` or `%LOCALAPPDATA%\\Programs\\Antigravity\\bin` is on your PATH, or click 'Select agy.exe...' to pick it manually.",
		"3. Open a terminal (or use Longwang's built-in ConPTY terminal) and run `agy acp --login` manually to complete Google OAuth authentication.",
	];
}

export async function launchAgyLogin(store: SqliteStore): Promise<{ ok: boolean; message: string }> {
	const status = await getAgyBinaryStatus(store);
	if (!status.found || !status.executablePath) {
		return {
			ok: false,
			message: "Antigravity executable (`agy`) not found. Install it from https://antigravity.google/download or browse to `agy.exe` first.",
		};
	}

	try {
		if (process.platform === "win32") {
			const isBatch = /\.(cmd|bat)$/i.test(status.executablePath);
			const cmdCommand = isBatch
				? `call "${status.executablePath}" acp --login`
				: `"${status.executablePath}" acp --login`;
			Bun.spawn(["cmd.exe", "/k", cmdCommand], {
				detached: true,
				stdout: "ignore",
				stderr: "ignore",
			});
			return {
				ok: true,
				message:
					"Launched `agy acp --login`. If a terminal window does not appear cleanly, run `agy acp --login` inside Longwang's built-in ConPTY Terminal.",
			};
		}

		Bun.spawn([status.executablePath, "acp", "--login"], {
			detached: true,
			stdout: "ignore",
			stderr: "ignore",
		});
		return {
			ok: true,
			message: "Launched `agy acp --login`. Follow the OAuth prompt to authorize your Google account.",
		};
	} catch (error) {
		return {
			ok: false,
			message: `Failed to start login: ${error instanceof Error ? error.message : String(error)}`,
		};
	}
}

export function disposeAcpSession(threadId: string): void {
	const existing = activeSessions.get(threadId);
	if (!existing) return;
	activeSessions.delete(threadId);
	try {
		existing.connection.close();
	} catch {
		// ignore
	}
	try {
		existing.proc.kill();
	} catch {
		// ignore
	}
}

export async function abortAcpTurn(threadId: string): Promise<boolean> {
	const handle = activeSessions.get(threadId);
	if (!handle) return false;
	try {
		await handle.connection.agent.notify(AGENT_METHODS.session_cancel, {
			sessionId: handle.sessionId,
		});
		return true;
	} catch {
		disposeAcpSession(threadId);
		return true;
	}
}

function mapKind(kind: string | null | undefined): AiToolCallRecord["kind"] {
	if (kind === "read") return "read";
	if (kind === "edit" || kind === "delete" || kind === "move") return "write";
	if (kind === "execute") return "command";
	if (kind === "search" || kind === "fetch") return "search";
	return "read";
}

function mapStatus(status: string | null | undefined): AiToolCallRecord["status"] {
	if (status === "completed") return "done";
	if (status === "failed") return "error";
	return "running";
}

function extractCommandLine(rawInput: unknown, title?: string | null): string {
	if (rawInput && typeof rawInput === "object") {
		const obj = rawInput as Record<string, unknown>;
		if (typeof obj.command === "string") return obj.command;
		if (typeof obj.CommandLine === "string") return obj.CommandLine;
		if (typeof obj.cmd === "string") return obj.cmd;
	}
	return title || "(command)";
}

function extractPathFromRaw(rawInput: unknown, locations?: Array<{ path: string }> | null): string {
	if (locations && locations.length > 0 && locations[0]?.path) {
		return locations[0].path;
	}
	if (rawInput && typeof rawInput === "object") {
		const obj = rawInput as Record<string, unknown>;
		if (typeof obj.path === "string") return obj.path;
		if (typeof obj.filePath === "string") return obj.filePath;
		if (typeof obj.target_file === "string") return obj.target_file;
	}
	return "(file)";
}

async function ensureAcpSession(params: {
	store: SqliteStore;
	threadId: string;
	mode: AgentPermissionMode;
	workspaceRoot: string;
	turnRef: () => ActiveAcpTurnState | null;
}): Promise<AcpSessionHandle> {
	const rootDir = path.resolve(params.workspaceRoot || process.cwd());
	const existing = activeSessions.get(params.threadId);
	if (
		existing &&
		existing.mode === params.mode &&
		existing.workspaceRoot === rootDir &&
		!existing.connection.signal.aborted
	) {
		return existing;
	}

	if (existing) {
		disposeAcpSession(params.threadId);
	}

	const status = await getAgyBinaryStatus(params.store);
	if (!status.found || !status.executablePath) {
		throw new Error(
			"Antigravity (`agy`) executable was not found. Use 'Browse agy.exe...' or follow the setup guide above.",
		);
	}

	const acpArgs = ["acp", "--stdio"];
	if (params.mode === "yolo") {
		acpArgs.push("--dangerously-skip-permissions");
	}

	const isBatch = /\.(cmd|bat)$/i.test(status.executablePath);
	const spawnCmd = isBatch
		? ["cmd.exe", "/c", status.executablePath, ...acpArgs]
		: [status.executablePath, ...acpArgs];

	const proc = Bun.spawn(spawnCmd, {
		cwd: rootDir,
		stdin: "pipe",
		stdout: "pipe",
		stderr: "pipe",
	});

	// Drain stderr so the subprocess never blocks on pipe buffer
	void new Response(proc.stderr)
		.text()
		.catch(() => "");

	const outputStream = new WritableStream<Uint8Array>({
		write(chunk) {
			proc.stdin.write(chunk);
		},
		close() {
			proc.stdin.end();
		},
	});

	const inputStream = proc.stdout as unknown as ReadableStream<Uint8Array>;
	const stream = ndJsonStream(outputStream, inputStream);

	const acpClient = client({ name: "longwang-antigravity-acp" })
		.onNotification(CLIENT_METHODS.session_update, ({ params: note }: { params: SessionNotification }) => {
			const turn = params.turnRef();
			if (!turn) return;
			const upd = note.update;

			if (upd.sessionUpdate === "agent_thought_chunk") {
				if (upd.content.type === "text" && upd.content.text) {
					turn.reasoning += upd.content.text;
					turn.emit({
						source: "acp",
						threadId: turn.threadId,
						type: "reasoning-delta",
						text: upd.content.text,
					});
				}
			} else if (upd.sessionUpdate === "agent_message_chunk") {
				if (upd.content.type === "text" && upd.content.text) {
					turn.text += upd.content.text;
					turn.emit({
						source: "acp",
						threadId: turn.threadId,
						type: "text-delta",
						text: upd.content.text,
					});
				}
			} else if (upd.sessionUpdate === "tool_call" || upd.sessionUpdate === "tool_call_update") {
				const existingTool = turn.toolCalls.get(upd.toolCallId);
				const nextKind = upd.kind ? mapKind(upd.kind) : (existingTool?.kind ?? "read");
				const nextStatus = upd.status ? mapStatus(upd.status) : (existingTool?.status ?? "running");
				const record: AiToolCallRecord = {
					id: upd.toolCallId,
					name: upd.name || existingTool?.name || upd.title || "acp_tool",
					kind: nextKind,
					argsPreview: upd.title || existingTool?.argsPreview || "",
					status: nextStatus,
					resultPreview:
						upd.rawOutput !== undefined
							? typeof upd.rawOutput === "string"
								? upd.rawOutput.slice(0, 160)
								: JSON.stringify(upd.rawOutput).slice(0, 160)
							: existingTool?.resultPreview,
				};
				turn.toolCalls.set(upd.toolCallId, record);
				turn.emit({
					source: "acp",
					threadId: turn.threadId,
					type: "tool-update",
					toolCall: { ...record },
				});

				if (nextStatus === "done" && !existingTool?.resultPreview) {
					if (nextKind === "command") {
						turn.commands.push({
							command: extractCommandLine(upd.rawInput, upd.title),
							exitCode: 0,
							output: record.resultPreview ?? "Completed via ACP",
							approved: true,
						});
					} else if (nextKind === "write") {
						const target = extractPathFromRaw(upd.rawInput, upd.locations);
						turn.writes.push({
							filePath: target,
							action: "edited",
							summary: upd.title || `Updated ${target}`,
						});
					}
				}
			}
		})
		.onRequest(
			CLIENT_METHODS.session_request_permission,
			async ({ params: req }: { params: RequestPermissionRequest }): Promise<RequestPermissionResponse> => {
				const turn = params.turnRef();
				const allowOption =
					req.options.find((o) => o.kind === "allow_once") ??
					req.options.find((o) => o.kind === "allow_always");
				const rejectOption =
					req.options.find((o) => o.kind === "reject_once") ??
					req.options.find((o) => o.kind === "reject_always");

				const mappedKind = mapKind(req.toolCall.kind);
				if (params.mode === "read-only" && (mappedKind === "write" || mappedKind === "command")) {
					return rejectOption
						? { outcome: { outcome: "selected", optionId: rejectOption.optionId } }
						: { outcome: { outcome: "cancelled" } };
				}

				const shouldAutoApprove =
					params.mode === "yolo" ||
					(params.mode === "write-allowed-cmd-ask" &&
						(mappedKind === "write" || mappedKind === "read" || mappedKind === "search")) ||
					((params.mode === "ask-all" || params.mode === "read-only") &&
						(mappedKind === "read" || mappedKind === "search"));

				if (shouldAutoApprove && allowOption) {
					return { outcome: { outcome: "selected", optionId: allowOption.optionId } };
				}

				if (!turn || !allowOption) {
					return rejectOption
						? { outcome: { outcome: "selected", optionId: rejectOption.optionId } }
						: { outcome: { outcome: "cancelled" } };
				}

				const approvalId = randomUUID();
				const approvalKind: AiPendingApproval["kind"] =
					mappedKind === "command" ? "command" : mappedKind === "write" ? "write" : "other";
				const detail =
					mappedKind === "command"
						? extractCommandLine(req.toolCall.rawInput, req.toolCall.title)
						: req.toolCall.title || extractPathFromRaw(req.toolCall.rawInput, req.toolCall.locations);

				turn.emit({
					source: "acp",
					threadId: turn.threadId,
					type: "approval-request",
					approval: {
						approvalId,
						source: "acp",
						threadId: turn.threadId,
						toolName: req.toolCall.name || req.toolCall.title || "antigravity_tool",
						kind: approvalKind,
						description: req.toolCall.title || "Authorize Antigravity action",
						detail,
					},
				});

				const approved = await new Promise<boolean>((resolve) => {
					pendingAcpApprovals.set(approvalId, resolve);
				});

				if (approved) {
					return { outcome: { outcome: "selected", optionId: allowOption.optionId } };
				}
				return rejectOption
					? { outcome: { outcome: "selected", optionId: rejectOption.optionId } }
					: { outcome: { outcome: "cancelled" } };
			},
		)
		.onRequest(CLIENT_METHODS.fs_read_text_file, async ({ params: req }) => {
			const content = readFileSync(req.path, "utf8");
			if (req.line || req.limit) {
				const lines = content.split(/\r?\n/);
				const start = Math.max(0, (req.line ?? 1) - 1);
				const sliced = req.limit ? lines.slice(start, start + req.limit) : lines.slice(start);
				return { content: sliced.join("\n") };
			}
			return { content };
		})
		.onRequest(CLIENT_METHODS.fs_write_text_file, async ({ params: req }) => {
			const existed = existsSync(req.path);
			const beforeText = existed ? readFileSync(req.path, "utf8") : undefined;
			mkdirSync(path.dirname(req.path), { recursive: true });
			writeFileSync(req.path, req.content, "utf8");
			const turn = params.turnRef();
			if (turn) {
				turn.writes.push({
					filePath: path.relative(rootDir, req.path) || req.path,
					action: existed ? "edited" : "created",
					summary: `${existed ? "Edited" : "Created"} via Antigravity ACP`,
					beforeText,
					afterText: req.content,
				});
				turn.onFileWritten?.(req.path, req.content);
			}
			return {};
		});

	const connection = acpClient.connect(stream);

	await connection.agent.request(AGENT_METHODS.initialize, {
		protocolVersion: PROTOCOL_VERSION,
		clientInfo: { name: "Longwang", version: "0.5.1" },
		clientCapabilities: {
			fs: { readTextFile: true, writeTextFile: true },
		},
	});

	const sessionResp = await connection.agent.request(AGENT_METHODS.session_new, {
		cwd: rootDir,
		mcpServers: [],
	});

	const handle: AcpSessionHandle = {
		proc,
		connection,
		sessionId: sessionResp.sessionId,
		exePath: status.executablePath,
		mode: params.mode,
		workspaceRoot: rootDir,
		activeTurn: null,
	};
	activeSessions.set(params.threadId, handle);
	return handle;
}

export async function runAntigravityAcpTurn(params: {
	store: SqliteStore;
	threadId: string;
	mode: AgentPermissionMode;
	workspaceRoot: string;
	userPrompt: string;
	activeFilePath?: string | null;
	openFilePaths?: string[];
	includeHistoryContext?: boolean;
	includeFileContext?: boolean;
	emit: (event: AiStreamEvent) => void;
	onFileWritten?: (absPath: string, content: string) => void;
}): Promise<AiChatMessage> {
	const { store, threadId, mode, workspaceRoot, userPrompt, emit } = params;
	const rootDir = path.resolve(workspaceRoot || process.cwd());

	const userMsg: AiChatMessage = {
		id: randomUUID(),
		role: "user",
		content: userPrompt,
		providerId: "antigravity",
		model: "antigravity-acp",
		createdAt: new Date().toISOString(),
	};

	const existingMsgs = store.getAiMessages(threadId);
	const title =
		existingMsgs.length > 0
			? existingMsgs[0].content.slice(0, 48)
			: userPrompt.trim().replace(/\s+/g, " ").slice(0, 48) || "Antigravity ACP Session";

	const threadRecord = {
		id: threadId,
		title,
		workspaceRoot: rootDir,
		providerId: "antigravity" as const,
		model: "antigravity-acp",
		mode,
		updatedAt: userMsg.createdAt,
	};
	store.saveAiThread(threadRecord);
	store.appendAiMessage(threadId, userMsg);

	const turnState: ActiveAcpTurnState = {
		threadId,
		mode,
		workspaceRoot: rootDir,
		emit,
		onFileWritten: params.onFileWritten,
		reasoning: "",
		text: "",
		toolCalls: new Map(),
		writes: [],
		commands: [],
	};

	let currentHandle: AcpSessionHandle | null = null;
	try {
		currentHandle = await ensureAcpSession({
			store,
			threadId,
			mode,
			workspaceRoot: rootDir,
			turnRef: () => currentHandle?.activeTurn ?? null,
		});
		currentHandle.activeTurn = turnState;

		const controlledContext = buildControlledAdditionalContext({
			workspaceRoot: rootDir,
			providerId: "antigravity",
			currentThreadId: threadId,
			userPrompt,
			activeFilePath: params.activeFilePath,
			openFilePaths: params.openFilePaths,
			includeHistoryContext: Boolean(params.includeHistoryContext),
			includeFileContext: params.includeFileContext !== false,
		});

		const promptPrefix = [
			params.activeFilePath ? `[Active Editor File: ${params.activeFilePath}]` : "",
			controlledContext,
		]
			.filter(Boolean)
			.join("\n\n");

		const fullPrompt = promptPrefix ? `${promptPrefix}\n\n${userPrompt}` : userPrompt;

		await currentHandle.connection.agent.request(AGENT_METHODS.session_prompt, {
			sessionId: currentHandle.sessionId,
			prompt: [{ type: "text" as const, text: fullPrompt }],
		});

		const assistantMsg: AiChatMessage = {
			id: randomUUID(),
			role: "assistant",
			content: turnState.text.trim() || "(Antigravity ACP turn completed.)",
			reasoning: turnState.reasoning.trim() || undefined,
			toolCalls:
				turnState.toolCalls.size > 0 ? Array.from(turnState.toolCalls.values()) : undefined,
			writes: turnState.writes.length > 0 ? turnState.writes : undefined,
			commands: turnState.commands.length > 0 ? turnState.commands : undefined,
			providerId: "antigravity",
			model: "antigravity-acp",
			createdAt: new Date().toISOString(),
		};
		store.appendAiMessage(threadId, assistantMsg);
		persistWorkspaceChatSession({
			workspaceRoot: rootDir,
			thread: threadRecord,
			messages: store.getAiMessages(threadId),
			archived: false,
		});
		emit({ source: "acp", threadId, type: "done", message: assistantMsg });
		return assistantMsg;
	} catch (error) {
		const errText = error instanceof Error ? error.message : String(error);
		const needsLogin = /auth|login|unauthenticated|credential|401/i.test(errText);
		const friendly = needsLogin
			? `${errText}\n\n> Click **Sign In (agy acp --login)** above to authorize your Google AI account.`
			: errText;

		const errorMsg: AiChatMessage = {
			id: randomUUID(),
			role: "assistant",
			content: turnState.text.trim()
				? `${turnState.text.trim()}\n\n> **Antigravity ACP Error:** ${friendly}`
				: `**Antigravity ACP Error:** ${friendly}`,
			reasoning: turnState.reasoning.trim() || undefined,
			toolCalls:
				turnState.toolCalls.size > 0 ? Array.from(turnState.toolCalls.values()) : undefined,
			writes: turnState.writes.length > 0 ? turnState.writes : undefined,
			commands: turnState.commands.length > 0 ? turnState.commands : undefined,
			providerId: "antigravity",
			model: "antigravity-acp",
			createdAt: new Date().toISOString(),
		};
		store.appendAiMessage(threadId, errorMsg);
		persistWorkspaceChatSession({
			workspaceRoot: rootDir,
			thread: threadRecord,
			messages: store.getAiMessages(threadId),
			archived: false,
		});
		emit({ source: "acp", threadId, type: "error", error: friendly });
		emit({ source: "acp", threadId, type: "done", message: errorMsg });
		return errorMsg;
	} finally {
		if (currentHandle) {
			currentHandle.activeTurn = null;
		}
	}
}

export type { AnyMessage };
