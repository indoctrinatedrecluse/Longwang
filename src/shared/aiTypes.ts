export type AiProviderId =
	| "openai"
	| "openrouter"
	| "deepseek"
	| "google"
	| "anthropic"
	| "groq"
	| "mistral"
	| "xai"
	| "together"
	| "ollama"
	| "custom";

export type AgentPermissionMode = "ask-all" | "write-allowed-cmd-ask" | "read-only" | "yolo";

export interface AiProviderMeta {
	id: AiProviderId;
	name: string;
	defaultBaseUrl: string;
	defaultModels: string[];
	requiresKey: boolean;
	keyPlaceholder: string;
}

export interface AiCredentialView {
	providerId: AiProviderId;
	apiKey: string;
	hasKey: boolean;
	customBaseUrl: string;
	defaultModel: string;
	discoveredModels: string[];
}

export interface AiTestConnectionResult {
	ok: boolean;
	providerId: AiProviderId;
	endpointUsed: string;
	models: string[];
	latencyMs: number;
	message: string;
}

export interface AiWriteRecord {
	filePath: string;
	action: "created" | "edited";
	summary: string;
	beforeText?: string;
	afterText?: string;
}

export interface AiCommandRecord {
	command: string;
	exitCode: number;
	output: string;
	approved: boolean;
}

export interface AiToolCallRecord {
	id: string;
	name: string;
	kind: "read" | "write" | "command" | "search";
	argsPreview: string;
	status: "running" | "awaiting-approval" | "done" | "denied" | "error";
	resultPreview?: string;
	approvalId?: string;
}

export interface AiChatMessage {
	id: string;
	role: "user" | "assistant";
	content: string;
	reasoning?: string;
	toolCalls?: AiToolCallRecord[];
	writes?: AiWriteRecord[];
	commands?: AiCommandRecord[];
	providerId?: string;
	model?: string;
	createdAt: string;
	pending?: boolean;
}

export interface AiThreadSummary {
	id: string;
	title: string;
	workspaceRoot: string;
	providerId: AiProviderId | "antigravity";
	model: string;
	mode: AgentPermissionMode;
	updatedAt: string;
}

export interface AiPendingApproval {
	approvalId: string;
	source: "ai" | "acp";
	threadId: string;
	toolName: string;
	kind: "write" | "command" | "other";
	description: string;
	detail: string;
}

export type AiStreamEvent =
	| { source: "ai" | "acp"; threadId: string; type: "text-delta"; text: string }
	| { source: "ai" | "acp"; threadId: string; type: "reasoning-delta"; text: string }
	| {
			source: "ai" | "acp";
			threadId: string;
			type: "tool-update";
			toolCall: AiToolCallRecord;
	  }
	| {
			source: "ai" | "acp";
			threadId: string;
			type: "approval-request";
			approval: AiPendingApproval;
	  }
	| {
			source: "ai" | "acp";
			threadId: string;
			type: "done";
			message: AiChatMessage;
	  }
	| {
			source: "ai" | "acp";
			threadId: string;
			type: "error";
			error: string;
	  };

export interface AgyBinaryStatus {
	found: boolean;
	executablePath: string | null;
	source: "PATH" | "fallback-dir" | "manual" | "none";
	version: string | null;
	searchedPaths: string[];
	installGuide: string[];
	accountHint: string;
}

export interface WorkspaceArchivedChat {
	threadId: string;
	providerId: string;
	workspaceRoot: string;
	title: string;
	model: string;
	mode: AgentPermissionMode;
	updatedAt: string;
	messageCount: number;
	charCount: number;
	truncated: boolean;
	preview: string;
}
