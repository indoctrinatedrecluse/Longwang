import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import type { AiChatMessage, AiThreadSummary } from "../shared/aiTypes";

export interface WorkspaceArchivedChatSummary {
	threadId: string;
	providerId: string;
	workspaceRoot: string;
	title: string;
	model: string;
	mode: AiThreadSummary["mode"];
	updatedAt: string;
	messageCount: number;
	charCount: number;
	truncated: boolean;
	preview: string;
}

export interface StoredWorkspaceChatFile {
	thread: AiThreadSummary;
	archived: boolean;
	truncated: boolean;
	originalMessageCount: number;
	messages: AiChatMessage[];
}

export const MAX_CHAT_STORAGE_CHARS = 160_000;
export const MAX_CHAT_STORAGE_MESSAGES = 120;
export const MAX_MODEL_CONTEXT_CHARS = 48_000;
export const HISTORY_CONTEXT_CAP_CHARS = 1_600;
export const FILE_CONTEXT_CAP_CHARS = 3_600;

function getLongwangDataRoot(): string {
	if (process.env.LONGWANG_DATA_DIR?.trim()) {
		return resolve(process.env.LONGWANG_DATA_DIR.trim());
	}
	if (process.platform === "win32" && process.env.LOCALAPPDATA) {
		return join(process.env.LOCALAPPDATA, "Longwang");
	}
	return join(homedir(), ".longwang");
}

function normalizeRoot(rootPath: string): string {
	return resolve(rootPath || process.cwd())
		.replace(/\\/g, "/")
		.replace(/\/+$/, "")
		.toLowerCase();
}

export function getProviderFolderName(providerId: string): string {
	if (providerId === "antigravity") return ".Antigravity";
	const clean = providerId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
	return `.${clean || "custom"}`;
}

export function resolveWorkspaceFolderName(workspaceRoot: string): string {
	const resolved = resolve(workspaceRoot || process.cwd());
	const rawName = basename(resolved).replace(/[^a-zA-Z0-9._-]/g, "_") || "workspace";
	const dataRoot = getLongwangDataRoot();
	const candidateDir = join(dataRoot, rawName);
	const markerPath = join(candidateDir, ".workspace.json");
	const normTarget = normalizeRoot(resolved);

	if (existsSync(markerPath)) {
		try {
			const meta = JSON.parse(readFileSync(markerPath, "utf8")) as {
				workspaceRoot?: string;
			};
			if (meta.workspaceRoot && normalizeRoot(meta.workspaceRoot) !== normTarget) {
				const hash = createHash("sha1").update(normTarget).digest("hex").slice(0, 6);
				return `${rawName}_${hash}`;
			}
		} catch {
			// ignore malformed marker
		}
	}
	return rawName;
}

export function getWorkspaceProviderHistoryDir(
	workspaceRoot: string,
	providerId: string,
	createIfMissing = false,
): string {
	const dataRoot = getLongwangDataRoot();
	const wsName = resolveWorkspaceFolderName(workspaceRoot);
	const wsDir = join(dataRoot, wsName);
	const providerDir = join(wsDir, getProviderFolderName(providerId));

	if (createIfMissing) {
		mkdirSync(providerDir, { recursive: true });
		const markerPath = join(wsDir, ".workspace.json");
		if (!existsSync(markerPath)) {
			writeFileSync(
				markerPath,
				JSON.stringify(
					{ workspaceRoot: resolve(workspaceRoot || process.cwd()) },
					null,
					2,
				),
				"utf8",
			);
		}
	}
	return providerDir;
}

function measureMessagesChars(messages: AiChatMessage[]): number {
	let sum = 0;
	for (const m of messages) {
		sum += (m.content?.length ?? 0) + (m.reasoning?.length ?? 0);
	}
	return sum;
}

/**
 * Truncates long conversations cleanly to ~50% of the allowed budget so disk
 * state and UI responsiveness remain fast without losing recent context.
 */
export function truncateMessagesToHalfBudget(
	messages: AiChatMessage[],
	maxChars = MAX_CHAT_STORAGE_CHARS,
	maxMessages = MAX_CHAT_STORAGE_MESSAGES,
): { messages: AiChatMessage[]; truncated: boolean } {
	const totalChars = measureMessagesChars(messages);
	if (messages.length <= maxMessages && totalChars <= maxChars) {
		return { messages, truncated: false };
	}

	const halfCharsBudget = Math.max(2048, Math.floor(maxChars * 0.5));
	const halfMsgBudget = Math.max(4, Math.floor(maxMessages * 0.5));
	const keptRev: AiChatMessage[] = [];
	let accChars = 0;

	for (let i = messages.length - 1; i >= 0; i--) {
		const m = messages[i];
		const size = (m.content?.length ?? 0) + (m.reasoning?.length ?? 0);
		if (
			keptRev.length > 0 &&
			(keptRev.length >= halfMsgBudget || accChars + size > halfCharsBudget)
		) {
			break;
		}
		keptRev.push(m);
		accChars += size;
	}

	const kept = keptRev.reverse();
	// Strip bloated raw reasoning on older retained turns except the latest one
	for (let i = 0; i < kept.length - 1; i++) {
		if (kept[i].reasoning && kept[i].reasoning!.length > 600) {
			kept[i] = {
				...kept[i],
				reasoning: `${kept[i].reasoning!.slice(0, 600)}… [truncated]`,
			};
		}
	}

	return { messages: kept, truncated: true };
}

export function persistWorkspaceChatSession(params: {
	workspaceRoot: string;
	thread: AiThreadSummary;
	messages: AiChatMessage[];
	archived: boolean;
}): StoredWorkspaceChatFile | null {
	const { workspaceRoot, thread, messages, archived } = params;
	if (messages.length === 0) return null;

	const dir = getWorkspaceProviderHistoryDir(workspaceRoot, thread.providerId, true);
	const trimmed = truncateMessagesToHalfBudget(messages);

	const payload: StoredWorkspaceChatFile = {
		thread: {
			...thread,
			updatedAt: thread.updatedAt || new Date().toISOString(),
		},
		archived,
		truncated: trimmed.truncated,
		originalMessageCount: messages.length,
		messages: trimmed.messages,
	};

	const safeId = thread.id.replace(/[^a-zA-Z0-9._-]/g, "");
	writeFileSync(join(dir, `${safeId}.json`), JSON.stringify(payload, null, 2), "utf8");
	return payload;
}

export function listWorkspaceArchivedChats(
	workspaceRoot: string,
	providerId: string,
	includeActive = false,
): WorkspaceArchivedChatSummary[] {
	const dir = getWorkspaceProviderHistoryDir(workspaceRoot, providerId, false);
	if (!existsSync(dir)) return [];

	const summaries: WorkspaceArchivedChatSummary[] = [];
	for (const entry of readdirSync(dir)) {
		if (!entry.endsWith(".json")) continue;
		try {
			const parsed = JSON.parse(
				readFileSync(join(dir, entry), "utf8"),
			) as StoredWorkspaceChatFile;
			if (!parsed?.thread || !Array.isArray(parsed.messages)) continue;
			if (!includeActive && !parsed.archived) continue;
			if (parsed.messages.length === 0) continue;

			const lastUser = [...parsed.messages].reverse().find((m) => m.role === "user");
			const previewSource = lastUser?.content || parsed.messages[0]?.content || "";
			summaries.push({
				threadId: parsed.thread.id,
				providerId: parsed.thread.providerId,
				workspaceRoot: parsed.thread.workspaceRoot,
				title: parsed.thread.title || previewSource.slice(0, 48) || "Archived Chat",
				model: parsed.thread.model,
				mode: parsed.thread.mode,
				updatedAt: parsed.thread.updatedAt,
				messageCount: parsed.messages.length,
				charCount: measureMessagesChars(parsed.messages),
				truncated: Boolean(parsed.truncated),
				preview: previewSource.replace(/\s+/g, " ").slice(0, 96),
			});
		} catch {
			// skip corrupted history files cleanly
		}
	}

	summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	return summaries;
}

export function loadWorkspaceArchivedChat(
	workspaceRoot: string,
	providerId: string,
	threadId: string,
): StoredWorkspaceChatFile | null {
	const dir = getWorkspaceProviderHistoryDir(workspaceRoot, providerId, false);
	const safeId = threadId.replace(/[^a-zA-Z0-9._-]/g, "");
	const filePath = join(dir, `${safeId}.json`);
	if (!existsSync(filePath)) return null;
	try {
		return JSON.parse(readFileSync(filePath, "utf8")) as StoredWorkspaceChatFile;
	} catch {
		return null;
	}
}

export function deleteWorkspaceArchivedChat(
	workspaceRoot: string,
	providerId: string,
	threadId: string,
): boolean {
	const dir = getWorkspaceProviderHistoryDir(workspaceRoot, providerId, false);
	const safeId = threadId.replace(/[^a-zA-Z0-9._-]/g, "");
	const filePath = join(dir, `${safeId}.json`);
	if (!existsSync(filePath)) return false;
	rmSync(filePath, { force: true });
	return true;
}

/**
 * Builds a strictly capped supplementary context block combining:
 * 1) Brief digest of up to 3 recent archived chats from the SAME workspace & provider (when enabled)
 * 2) Active file & open workspace tab context (when enabled and not already duplicated in the prompt)
 */
export function buildControlledAdditionalContext(params: {
	workspaceRoot: string;
	providerId: string;
	currentThreadId: string;
	userPrompt: string;
	activeFilePath?: string | null;
	openFilePaths?: string[];
	includeHistoryContext?: boolean;
	includeFileContext?: boolean;
}): string {
	const sections: string[] = [];

	if (params.includeHistoryContext) {
		const archived = listWorkspaceArchivedChats(
			params.workspaceRoot,
			params.providerId,
			false,
		).filter((c) => c.threadId !== params.currentThreadId);

		if (archived.length > 0) {
			const digestLines: string[] = [];
			let used = 0;
			for (const item of archived.slice(0, 3)) {
				const loaded = loadWorkspaceArchivedChat(
					params.workspaceRoot,
					params.providerId,
					item.threadId,
				);
				if (!loaded || loaded.messages.length === 0) continue;
				const firstUser = loaded.messages.find((m) => m.role === "user")?.content ?? "";
				const lastAssistant =
					[...loaded.messages].reverse().find((m) => m.role === "assistant")?.content ?? "";
				const entry = `- [${item.title}] Q: ${firstUser.replace(/\s+/g, " ").slice(0, 180)} | Outcome: ${lastAssistant.replace(/\s+/g, " ").slice(0, 260)}`;
				if (used + entry.length > HISTORY_CONTEXT_CAP_CHARS) break;
				digestLines.push(entry);
				used += entry.length;
			}
			if (digestLines.length > 0) {
				sections.push(
					`[Workspace Archived History Context (${digestLines.length} recent session(s))]\n${digestLines.join("\n")}`,
				);
			}
		}
	}

	if (params.includeFileContext) {
		const fileLines: string[] = [];
		const openList = (params.openFilePaths ?? []).slice(0, 10);
		if (openList.length > 0) {
			fileLines.push(`Open tabs: ${openList.join(", ")}`);
		}
		if (
			params.activeFilePath &&
			existsSync(params.activeFilePath) &&
			!params.userPrompt.includes(params.activeFilePath)
		) {
			try {
				const content = readFileSync(params.activeFilePath, "utf8");
				const capped =
					content.length > FILE_CONTEXT_CAP_CHARS
						? `${content.slice(0, FILE_CONTEXT_CAP_CHARS)}\n// ... [truncated for context budget]`
						: content;
				fileLines.push(
					`Active editor buffer (${params.activeFilePath}):\n\`\`\`\n${capped}\n\`\`\``,
				);
			} catch {
				// ignore binary/unreadable file
			}
		}
		if (fileLines.length > 0) {
			sections.push(`[Workspace File Context]\n${fileLines.join("\n")}`);
		}
	}

	return sections.join("\n\n");
}
