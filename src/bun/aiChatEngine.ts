import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type ModelMessage, stepCountIs, streamText, tool } from "ai";
import { z } from "zod";
import type {
	AgentPermissionMode,
	AiChatMessage,
	AiCommandRecord,
	AiPendingApproval,
	AiProviderId,
	AiStreamEvent,
	AiToolCallRecord,
	AiWriteRecord,
} from "../shared/aiTypes";
import { resolveLanguageModel } from "./aiProviderRegistry";
import {
	MAX_MODEL_CONTEXT_CHARS,
	buildControlledAdditionalContext,
	persistWorkspaceChatSession,
	truncateMessagesToHalfBudget,
} from "./chatHistoryStore";
import { getCppOutline, listWorkspaceFiles, searchWorkspace } from "./nativeCore";
import type { SqliteStore } from "./sqliteStore";

interface ActiveRun {
	abortController: AbortController;
	threadId: string;
}

export function evaluateToolPermissionPolicy(
	mode: AgentPermissionMode,
	kind: "write" | "command",
): "allow" | "ask" | "deny" {
	if (mode === "yolo") return "allow";
	if (mode === "read-only") return "deny";
	if (mode === "write-allowed-cmd-ask" && kind === "write") return "allow";
	return "ask";
}

export function needsPostToolSynthesis(params: {
	finishReason?: string | null;
	hadToolCalls: boolean;
	textSinceLastTool: string;
	accumulatedText: string;
	aborted?: boolean;
}): boolean {
	if (params.aborted) return false;
	if (params.finishReason === "tool-calls" || params.finishReason === "length") return true;
	if (params.hadToolCalls && params.textSinceLastTool.trim().length < 24) return true;
	if (params.accumulatedText.trim().length === 0) return true;
	return false;
}

const activeRuns = new Map<string, ActiveRun>();
const pendingApprovals = new Map<string, (approved: boolean) => void>();

export function resolvePendingApproval(approvalId: string, approved: boolean): boolean {
	const resolver = pendingApprovals.get(approvalId);
	if (!resolver) return false;
	pendingApprovals.delete(approvalId);
	resolver(approved);
	return true;
}

export function abortAiThreadRun(threadId: string): boolean {
	const run = activeRuns.get(threadId);
	if (!run) return false;
	run.abortController.abort();
	activeRuns.delete(threadId);
	return true;
}

function resolveInsideWorkspace(workspaceRoot: string, targetPath: string): string {
	const base = path.resolve(workspaceRoot || process.cwd());
	const resolved = path.isAbsolute(targetPath)
		? path.resolve(targetPath)
		: path.resolve(base, targetPath);
	const rel = path.relative(base, resolved);
	if (rel.startsWith("..") || path.isAbsolute(rel)) {
		throw new Error(`Path escapes workspace root: ${targetPath}`);
	}
	return resolved;
}

function formatArgsPreview(args: unknown): string {
	try {
		const raw = JSON.stringify(args);
		return raw.length > 140 ? `${raw.slice(0, 137)}...` : raw;
	} catch {
		return "";
	}
}

export class ThinkTagSplitter {
	private buffer = "";
	private insideThink = false;

	public push(chunk: string): { text: string; reasoning: string } {
		this.buffer += chunk;
		let text = "";
		let reasoning = "";

		while (this.buffer.length > 0) {
			if (!this.insideThink) {
				const openMatch = /<(think|reasoning)>/i.exec(this.buffer);
				if (!openMatch) {
					const partialIdx = this.buffer.lastIndexOf("<");
					if (partialIdx !== -1 && this.buffer.length - partialIdx < 14) {
						text += this.buffer.slice(0, partialIdx);
						this.buffer = this.buffer.slice(partialIdx);
					} else {
						text += this.buffer;
						this.buffer = "";
					}
					break;
				}
				text += this.buffer.slice(0, openMatch.index);
				this.buffer = this.buffer.slice(openMatch.index + openMatch[0].length);
				this.insideThink = true;
			} else {
				const closeMatch = /<\/(think|reasoning)>/i.exec(this.buffer);
				if (!closeMatch) {
					const partialIdx = this.buffer.lastIndexOf("<");
					if (partialIdx !== -1 && this.buffer.length - partialIdx < 15) {
						reasoning += this.buffer.slice(0, partialIdx);
						this.buffer = this.buffer.slice(partialIdx);
					} else {
						reasoning += this.buffer;
						this.buffer = "";
					}
					break;
				}
				reasoning += this.buffer.slice(0, closeMatch.index);
				this.buffer = this.buffer.slice(closeMatch.index + closeMatch[0].length);
				this.insideThink = false;
			}
		}

		return { text, reasoning };
	}

	public flush(): { text: string; reasoning: string } {
		const rest = this.buffer;
		this.buffer = "";
		return this.insideThink ? { text: "", reasoning: rest } : { text: rest, reasoning: "" };
	}
}

function deriveThreadTitle(prompt: string): string {
	const cleaned = prompt.trim().replace(/\s+/g, " ");
	return cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned || "New Oracle Session";
}

export async function runAiChatTurn(params: {
	store: SqliteStore;
	threadId: string;
	providerId: AiProviderId;
	modelId: string;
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
	const { store, threadId, providerId, modelId, mode, workspaceRoot, userPrompt, emit } = params;
	const rootDir = path.resolve(workspaceRoot || process.cwd());

	// Cancel any existing run on same thread
	abortAiThreadRun(threadId);
	const abortController = new AbortController();
	activeRuns.set(threadId, { abortController, threadId });

	const previousMessages = store.getAiMessages(threadId);
	const trimmedPrevious = truncateMessagesToHalfBudget(
		previousMessages,
		MAX_MODEL_CONTEXT_CHARS,
		64,
	);
	const userMessage: AiChatMessage = {
		id: randomUUID(),
		role: "user",
		content: userPrompt,
		providerId,
		model: modelId,
		createdAt: new Date().toISOString(),
	};

	const threadTitle =
		previousMessages.length > 0 ? deriveThreadTitle(previousMessages[0].content) : deriveThreadTitle(userPrompt);
	const threadRecord = {
		id: threadId,
		title: threadTitle,
		workspaceRoot: rootDir,
		providerId,
		model: modelId,
		mode,
		updatedAt: userMessage.createdAt,
	};
	store.saveAiThread(threadRecord);
	store.appendAiMessage(threadId, userMessage);

	const toolCalls: AiToolCallRecord[] = [];
	const writes: AiWriteRecord[] = [];
	const commands: AiCommandRecord[] = [];
	const toolFindings: Array<{ tool: string; args: string; summary: string }> = [];
	let totalFindingChars = 0;
	let accumulatedText = "";
	let accumulatedReasoning = "";
	const splitter = new ThinkTagSplitter();

	const recordFinding = (toolName: string, args: unknown, detail: string) => {
		if (totalFindingChars >= 28_000) return;
		const clipped = detail.length > 3_500 ? `${detail.slice(0, 3_500)}\n...[truncated]` : detail;
		totalFindingChars += clipped.length;
		toolFindings.push({
			tool: toolName,
			args: formatArgsPreview(args),
			summary: clipped,
		});
	};

	const requestApproval = async (
		toolCall: AiToolCallRecord,
		kind: "write" | "command",
		description: string,
		detail: string,
	): Promise<boolean> => {
		const policy = evaluateToolPermissionPolicy(mode, kind);
		if (policy === "allow") return true;
		if (policy === "deny") {
			toolCall.status = "denied";
			toolCall.resultPreview = "Blocked in Read-Only mode";
			emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...toolCall } });
			return false;
		}

		const approvalId = randomUUID();
		toolCall.status = "awaiting-approval";
		toolCall.approvalId = approvalId;
		emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...toolCall } });

		const approval: AiPendingApproval = {
			approvalId,
			source: "ai",
			threadId,
			toolName: toolCall.name,
			kind,
			description,
			detail,
		};
		emit({ source: "ai", threadId, type: "approval-request", approval });

		return new Promise<boolean>((resolve) => {
			pendingApprovals.set(approvalId, (approved) => {
				toolCall.status = approved ? "running" : "denied";
				toolCall.approvalId = undefined;
				emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...toolCall } });
				resolve(approved);
			});
			abortController.signal.addEventListener(
				"abort",
				() => {
					if (pendingApprovals.has(approvalId)) {
						pendingApprovals.delete(approvalId);
						resolve(false);
					}
				},
				{ once: true },
			);
		});
	};

	const trackTool = (
		name: string,
		kind: AiToolCallRecord["kind"],
		args: unknown,
	): AiToolCallRecord => {
		const record: AiToolCallRecord = {
			id: randomUUID(),
			name,
			kind,
			argsPreview: formatArgsPreview(args),
			status: "running",
		};
		toolCalls.push(record);
		emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...record } });
		return record;
	};

	try {
		const resolved = resolveLanguageModel(store, providerId, modelId);

		const modelHistory: ModelMessage[] = [
			...(trimmedPrevious.truncated
				? [
						{
							role: "assistant" as const,
							content: "[Earlier conversation truncated to 50% budget to keep context responsive.]",
						},
					]
				: []),
			...trimmedPrevious.messages.map((m) => ({
				role: m.role,
				content: m.content,
			})),
			{ role: "user", content: userPrompt },
		];

		const controlledContext = buildControlledAdditionalContext({
			workspaceRoot: rootDir,
			providerId,
			currentThreadId: threadId,
			userPrompt,
			activeFilePath: params.activeFilePath,
			openFilePaths: params.openFilePaths,
			includeHistoryContext: Boolean(params.includeHistoryContext),
			includeFileContext: params.includeFileContext !== false,
		});

		const systemPrompt = [
			"You are Longwang Oracle, an elite coding & C++23 engineering assistant inside the Longwang IDE.",
			`Active workspace root: ${rootDir}`,
			`Host OS: ${process.platform}.`,
			params.activeFilePath ? `Active editor buffer: ${params.activeFilePath}` : "No file currently active.",
			`Permission mode: ${mode}.`,
			"Use list_files, search_workspace, read_file, and cpp_outline directly instead of shell commands for reading or listing files. On Windows, always use PowerShell syntax for run_command (never Unix wc/grep/ls).",
			"Once you have inspected the relevant files (typically within 3-12 tool calls), stop calling tools and immediately deliver a complete, well-structured final response in clean Markdown with fenced code blocks where appropriate.",
			controlledContext,
		]
			.filter(Boolean)
			.join("\n\n");

		const agentTools = {
			list_files: tool({
				description: "List workspace source and configuration files inside the active project root.",
				inputSchema: z.object({
					filter: z
						.string()
						.optional()
						.describe("Optional case-insensitive substring filter on relative file path."),
					limit: z.number().int().min(1).max(500).optional(),
				}),
				execute: async ({ filter, limit }) => {
					const rec = trackTool("list_files", "search", { filter, limit });
					try {
						const all = listWorkspaceFiles(rootDir, 3000);
						const needle = (filter ?? "").trim().toLowerCase();
						const filtered = needle
							? all.filter((f) => f.toLowerCase().includes(needle))
							: all;
						const sliced = filtered.slice(0, limit ?? 120);
						rec.status = "done";
						rec.resultPreview = `${sliced.length} file(s)`;
						recordFinding("list_files", { filter, limit }, sliced.join("\n"));
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return { totalMatches: filtered.length, files: sliced };
					} catch (error) {
						rec.status = "error";
						rec.resultPreview = String(error);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						throw error;
					}
				},
			}),

			search_workspace: tool({
				description: "Search across files in the active workspace for text or regex patterns.",
				inputSchema: z.object({
					query: z.string().min(1),
					caseSensitive: z.boolean().optional(),
					useRegex: z.boolean().optional(),
					maxResults: z.number().int().min(1).max(200).optional(),
				}),
				execute: async ({ query, caseSensitive, useRegex, maxResults }) => {
					const rec = trackTool("search_workspace", "search", { query });
					try {
						const res = searchWorkspace(
							rootDir,
							query,
							Boolean(caseSensitive),
							Boolean(useRegex),
							maxResults ?? 60,
						);
						rec.status = "done";
						rec.resultPreview = `${res.matches.length} hit(s) across ${res.filesScanned} file(s)`;
						recordFinding(
							"search_workspace",
							{ query },
							res.matches
								.slice(0, 30)
								.map((m) => `${m.path}:${m.line}: ${m.preview}`)
								.join("\n"),
						);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return res;
					} catch (error) {
						rec.status = "error";
						rec.resultPreview = String(error);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						throw error;
					}
				},
			}),

			read_file: tool({
				description: "Read contents of a file inside the workspace, optionally sliced by line range.",
				inputSchema: z.object({
					filePath: z.string().min(1),
					startLine: z.number().int().min(1).optional(),
					endLine: z.number().int().min(1).optional(),
				}),
				execute: async ({ filePath, startLine, endLine }) => {
					const rec = trackTool("read_file", "read", { filePath, startLine, endLine });
					try {
						const abs = resolveInsideWorkspace(rootDir, filePath);
						const raw = readFileSync(abs, "utf8");
						const lines = raw.split(/\r?\n/);
						const start = Math.max(1, startLine ?? 1);
						const end = Math.min(lines.length, endLine ?? Math.min(lines.length, start + 399));
						const slice = lines.slice(start - 1, end).join("\n");
						const rel = path.relative(rootDir, abs);
						rec.status = "done";
						rec.resultPreview = `Lines ${start}-${end} of ${lines.length}`;
						recordFinding("read_file", { filePath: rel, start, end }, slice);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return {
							filePath: rel,
							totalLines: lines.length,
							startLine: start,
							endLine: end,
							content: slice,
						};
					} catch (error) {
						rec.status = "error";
						rec.resultPreview = String(error);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return { error: error instanceof Error ? error.message : String(error) };
					}
				},
			}),

			cpp_outline: tool({
				description: "Extract classes, structs, namespaces, and functions from a C/C++ file using Tree-sitter.",
				inputSchema: z.object({
					filePath: z.string().min(1),
				}),
				execute: async ({ filePath }) => {
					const rec = trackTool("cpp_outline", "read", { filePath });
					try {
						const abs = resolveInsideWorkspace(rootDir, filePath);
						const source = readFileSync(abs, "utf8");
						const outline = getCppOutline(source);
						rec.status = "done";
						rec.resultPreview = `${outline.symbols.length} symbol(s)`;
						recordFinding(
							"cpp_outline",
							{ filePath },
							outline.symbols
								.slice(0, 60)
								.map((s) => `${s.kind} ${s.name} (L${s.line})`)
								.join("\n"),
						);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return outline;
					} catch (error) {
						rec.status = "error";
						rec.resultPreview = String(error);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return { error: error instanceof Error ? error.message : String(error) };
					}
				},
			}),

			write_file: tool({
				description: "Create or update a file inside the workspace with complete UTF-8 contents.",
				inputSchema: z.object({
					filePath: z.string().min(1),
					content: z.string(),
					reason: z.string().optional(),
				}),
				execute: async ({ filePath, content, reason }) => {
					const rec = trackTool("write_file", "write", { filePath, reason });
					try {
						const abs = resolveInsideWorkspace(rootDir, filePath);
						const rel = path.relative(rootDir, abs);
						const approved = await requestApproval(
							rec,
							"write",
							`Write ${rel}`,
							reason ? `${reason} (${content.length} chars)` : `${content.length} chars`,
						);
						if (!approved) {
							rec.status = "denied";
							rec.resultPreview = "User denied write operation";
							emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
							return { ok: false, denied: true, filePath: rel };
						}

						const existed = existsSync(abs);
						const beforeText = existed ? readFileSync(abs, "utf8") : undefined;
						mkdirSync(path.dirname(abs), { recursive: true });
						writeFileSync(abs, content, "utf8");

						const writeEntry: AiWriteRecord = {
							filePath: rel,
							action: existed ? "edited" : "created",
							summary: reason || `${existed ? "Updated" : "Created"} ${rel}`,
							beforeText,
							afterText: content,
						};
						writes.push(writeEntry);
						params.onFileWritten?.(abs, content);

						rec.status = "done";
						rec.resultPreview = `${writeEntry.action} (${content.split(/\r?\n/).length} lines)`;
						recordFinding("write_file", { filePath: rel, action: writeEntry.action }, writeEntry.summary);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return { ok: true, filePath: rel, action: writeEntry.action };
					} catch (error) {
						rec.status = "error";
						rec.resultPreview = String(error);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return { ok: false, error: error instanceof Error ? error.message : String(error) };
					}
				},
			}),

			run_command: tool({
				description: "Execute a shell command inside the workspace root (e.g., cmake, ctest, bun test, clang++).",
				inputSchema: z.object({
					command: z.string().min(1),
					reason: z.string().optional(),
				}),
				execute: async ({ command, reason }) => {
					const rec = trackTool("run_command", "command", { command, reason });
					try {
						const approved = await requestApproval(
							rec,
							"command",
							`Run shell command`,
							reason ? `${command} — ${reason}` : command,
						);
						if (!approved) {
							commands.push({
								command,
								exitCode: -1,
								output: "Denied by user",
								approved: false,
							});
							rec.status = "denied";
							rec.resultPreview = "Denied by user";
							emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
							return { ok: false, denied: true, command };
						}

						const argv =
							process.platform === "win32"
								? ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command]
								: ["/bin/sh", "-c", command];
						const proc = Bun.spawn(argv, {
							cwd: rootDir,
							stdout: "pipe",
							stderr: "pipe",
						});
						const [stdout, stderr, exitCode] = await Promise.all([
							new Response(proc.stdout).text(),
							new Response(proc.stderr).text(),
							proc.exited,
						]);
						const combined = `${stdout}${stderr ? `\n${stderr}` : ""}`.trim();
						const truncated =
							combined.length > 8000 ? `${combined.slice(0, 8000)}\n...[truncated]` : combined;

						commands.push({
							command,
							exitCode,
							output: truncated,
							approved: true,
						});
						rec.status = exitCode === 0 ? "done" : "error";
						rec.resultPreview = `Exit ${exitCode} (${combined.length} chars)`;
						recordFinding("run_command", { command, exitCode }, truncated || `(exit ${exitCode})`);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return { ok: exitCode === 0, exitCode, output: truncated };
					} catch (error) {
						rec.status = "error";
						rec.resultPreview = String(error);
						emit({ source: "ai", threadId, type: "tool-update", toolCall: { ...rec } });
						return { ok: false, error: error instanceof Error ? error.message : String(error) };
					}
				},
			}),
		};

		const result = streamText({
			model: resolved.model,
			system: systemPrompt,
			messages: modelHistory,
			tools: agentTools,
			stopWhen: stepCountIs(32),
			abortSignal: abortController.signal,
		});

		let hadToolCallsInStream = false;
		let textSinceLastTool = "";

		const consumeTextChunk = (rawChunk: string, activeSplitter: ThinkTagSplitter) => {
			const split = activeSplitter.push(rawChunk);
			if (split.reasoning) {
				accumulatedReasoning += split.reasoning;
				emit({ source: "ai", threadId, type: "reasoning-delta", text: split.reasoning });
			}
			if (split.text) {
				accumulatedText += split.text;
				textSinceLastTool += split.text;
				emit({ source: "ai", threadId, type: "text-delta", text: split.text });
			}
		};

		const flushSplitter = (activeSplitter: ThinkTagSplitter) => {
			const tail = activeSplitter.flush();
			if (tail.reasoning) {
				accumulatedReasoning += tail.reasoning;
				emit({ source: "ai", threadId, type: "reasoning-delta", text: tail.reasoning });
			}
			if (tail.text) {
				accumulatedText += tail.text;
				textSinceLastTool += tail.text;
				emit({ source: "ai", threadId, type: "text-delta", text: tail.text });
			}
		};

		for await (const part of result.fullStream) {
			if (part.type === "reasoning-delta") {
				if (part.text) {
					accumulatedReasoning += part.text;
					emit({ source: "ai", threadId, type: "reasoning-delta", text: part.text });
				}
			} else if (part.type === "text-delta") {
				if (part.text) {
					consumeTextChunk(part.text, splitter);
				}
			} else if (
				part.type === "tool-call" ||
				part.type === "tool-result" ||
				part.type === "tool-error" ||
				part.type === "tool-input-start"
			) {
				hadToolCallsInStream = true;
				textSinceLastTool = "";
			} else if (part.type === "error") {
				const errText =
					part.error instanceof Error ? part.error.message : String(part.error ?? "Stream error");
				throw new Error(errText);
			}
		}

		flushSplitter(splitter);

		const [finalFinishReason, sdkTextFallback, sdkReasoningFallback] = await Promise.all([
			Promise.resolve(result.finishReason).catch(() => undefined),
			Promise.resolve(result.text).catch(() => ""),
			Promise.resolve(result.reasoningText).catch(() => ""),
		]);

		if (!accumulatedReasoning.trim() && (sdkReasoningFallback ?? "").trim()) {
			const extraReasoningText = sdkReasoningFallback ?? "";
			accumulatedReasoning += extraReasoningText;
			emit({ source: "ai", threadId, type: "reasoning-delta", text: extraReasoningText });
		}

		if (!accumulatedText.trim() && sdkTextFallback.trim()) {
			const fallbackSplitter = new ThinkTagSplitter();
			consumeTextChunk(sdkTextFallback, fallbackSplitter);
			flushSplitter(fallbackSplitter);
		}

		const shouldSynthesize = needsPostToolSynthesis({
			finishReason: finalFinishReason,
			hadToolCalls: hadToolCallsInStream || toolCalls.length > 0,
			textSinceLastTool,
			accumulatedText,
			aborted: abortController.signal.aborted,
		});

		if (shouldSynthesize) {
			const findingsDigest =
				toolFindings.length > 0
					? toolFindings
							.map(
								(f, idx) =>
									`### Tool ${idx + 1}: ${f.tool} ${f.args}\n\`\`\`\n${f.summary}\n\`\`\``,
							)
							.join("\n\n")
					: toolCalls
							.map(
								(tc, idx) =>
									`- ${idx + 1}. ${tc.name} ${tc.argsPreview} -> ${tc.status}${tc.resultPreview ? ` (${tc.resultPreview})` : ""}`,
							)
							.join("\n");

			const synthesisPrompt = [
				"All workspace tool inspections are now complete. Do NOT request more tools.",
				findingsDigest ? `Here are the observed tool outputs:\n\n${findingsDigest}` : "",
				`Write the complete, well-structured final response now addressing my original request:\n${userPrompt}`,
			]
				.filter(Boolean)
				.join("\n\n");

			const synthesisMessages: ModelMessage[] = [
				...modelHistory,
				...(accumulatedText.trim()
					? [{ role: "assistant" as const, content: accumulatedText.trim() }]
					: []),
				{ role: "user" as const, content: synthesisPrompt },
			];

			if (accumulatedText.trim().length > 0) {
				accumulatedText += "\n\n";
				emit({ source: "ai", threadId, type: "text-delta", text: "\n\n" });
			}

			try {
				const synthSplitter = new ThinkTagSplitter();
				const synthResult = streamText({
					model: resolved.model,
					system: systemPrompt,
					messages: synthesisMessages,
					abortSignal: abortController.signal,
				});
				let synthEmittedText = "";
				let synthEmittedReasoning = "";

				for await (const part of synthResult.fullStream) {
					if (part.type === "reasoning-delta" && part.text) {
						synthEmittedReasoning += part.text;
						accumulatedReasoning += part.text;
						emit({ source: "ai", threadId, type: "reasoning-delta", text: part.text });
					} else if (part.type === "text-delta" && part.text) {
						const split = synthSplitter.push(part.text);
						if (split.reasoning) {
							synthEmittedReasoning += split.reasoning;
							accumulatedReasoning += split.reasoning;
							emit({ source: "ai", threadId, type: "reasoning-delta", text: split.reasoning });
						}
						if (split.text) {
							synthEmittedText += split.text;
							accumulatedText += split.text;
							emit({ source: "ai", threadId, type: "text-delta", text: split.text });
						}
					} else if (part.type === "error") {
						const errText =
							part.error instanceof Error ? part.error.message : String(part.error ?? "Synthesis stream error");
						throw new Error(errText);
					}
				}

				const synthTail = synthSplitter.flush();
				if (synthTail.reasoning) {
					synthEmittedReasoning += synthTail.reasoning;
					accumulatedReasoning += synthTail.reasoning;
					emit({ source: "ai", threadId, type: "reasoning-delta", text: synthTail.reasoning });
				}
				if (synthTail.text) {
					synthEmittedText += synthTail.text;
					accumulatedText += synthTail.text;
					emit({ source: "ai", threadId, type: "text-delta", text: synthTail.text });
				}

				if (!synthEmittedText.trim()) {
					const fallbackSynthText = await Promise.resolve(synthResult.text).catch(() => "");
					if (fallbackSynthText.trim()) {
						const postSplitter = new ThinkTagSplitter();
						const sp = postSplitter.push(fallbackSynthText);
						const st = postSplitter.flush();
						const extraReasoning = `${sp.reasoning}${st.reasoning}`;
						const extraText = `${sp.text}${st.text}`;
						if (extraReasoning && !synthEmittedReasoning) {
							accumulatedReasoning += extraReasoning;
							emit({ source: "ai", threadId, type: "reasoning-delta", text: extraReasoning });
						}
						if (extraText) {
							accumulatedText += extraText;
							emit({ source: "ai", threadId, type: "text-delta", text: extraText });
						}
					}
				}
			} catch (synthErr) {
				const note = `\n\n> **Note:** Final synthesis pass failed (${synthErr instanceof Error ? synthErr.message : String(synthErr)}). Executed ${toolCalls.length} tool call(s) above.`;
				accumulatedText += note;
				emit({ source: "ai", threadId, type: "text-delta", text: note });
			}
		}

		const assistantMessage: AiChatMessage = {
			id: randomUUID(),
			role: "assistant",
			content: accumulatedText.trim() || "(Completed tool execution with no text response.)",
			reasoning: accumulatedReasoning.trim() || undefined,
			toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
			writes: writes.length > 0 ? writes : undefined,
			commands: commands.length > 0 ? commands : undefined,
			providerId: resolved.providerMeta.id,
			model: resolved.modelId,
			createdAt: new Date().toISOString(),
		};

		store.appendAiMessage(threadId, assistantMessage);
		persistWorkspaceChatSession({
			workspaceRoot: rootDir,
			thread: threadRecord,
			messages: store.getAiMessages(threadId),
			archived: false,
		});
		emit({ source: "ai", threadId, type: "done", message: assistantMessage });
		return assistantMessage;
	} catch (error) {
		const isAborted = abortController.signal.aborted;
		const messageText = isAborted
			? "Generation cancelled by user."
			: error instanceof Error
				? error.message
				: String(error);

		const errorAssistant: AiChatMessage = {
			id: randomUUID(),
			role: "assistant",
			content: accumulatedText.trim()
				? `${accumulatedText.trim()}\n\n> **Error:** ${messageText}`
				: `**Error:** ${messageText}`,
			reasoning: accumulatedReasoning.trim() || undefined,
			toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
			writes: writes.length > 0 ? writes : undefined,
			commands: commands.length > 0 ? commands : undefined,
			providerId,
			model: modelId,
			createdAt: new Date().toISOString(),
		};
		store.appendAiMessage(threadId, errorAssistant);
		persistWorkspaceChatSession({
			workspaceRoot: rootDir,
			thread: threadRecord,
			messages: store.getAiMessages(threadId),
			archived: false,
		});
		emit({ source: "ai", threadId, type: "error", error: messageText });
		emit({ source: "ai", threadId, type: "done", message: errorAssistant });
		return errorAssistant;
	} finally {
		if (activeRuns.get(threadId)?.abortController === abortController) {
			activeRuns.delete(threadId);
		}
	}
}
