import {
	KeyRound,
	MessageSquarePlus,
	RefreshCw,
	Send,
	Sparkles,
	Square,
	Trash2,
} from "lucide-solid";
import { For, Show, createEffect, createSignal } from "solid-js";
import type {
	AgentPermissionMode,
	AiChatMessage,
	AiCredentialView,
	AiPendingApproval,
	AiProviderId,
	AiProviderMeta,
	AiTestConnectionResult,
	AiThreadSummary,
	AiToolCallRecord,
} from "../../shared/aiTypes";
import { AssistantMessageBubble, PendingApprovalBanner } from "./AiMessageCards";

export interface AiChatPanelProps {
	catalog: AiProviderMeta[];
	credentials: AiCredentialView[];
	threads: AiThreadSummary[];
	activeThreadId: string;
	messages: AiChatMessage[];
	streaming: boolean;
	streamingText: string;
	streamingReasoning: string;
	liveToolCalls: AiToolCallRecord[];
	pendingApprovals: AiPendingApproval[];
	activeFilePath: string | null;
	onSelectThread: (threadId: string) => void;
	onNewThread: () => void;
	onDeleteThread: (threadId: string) => void;
	onOpenVault: () => void;
	onFetchModels: (providerId: AiProviderId) => Promise<AiTestConnectionResult>;
	onSend: (params: {
		providerId: AiProviderId;
		modelId: string;
		mode: AgentPermissionMode;
		prompt: string;
	}) => Promise<void>;
	onAbort: () => void;
	onApprove: (approvalId: string, approved: boolean) => void;
	onInsertCode?: (code: string) => void;
}

export default function AiChatPanel(props: AiChatPanelProps) {
	const [providerId, setProviderId] = createSignal<AiProviderId>("openai");
	const [modelId, setModelId] = createSignal("gpt-4.1");
	const [mode, setMode] = createSignal<AgentPermissionMode>("write-allowed-cmd-ask");
	const [promptDraft, setPromptDraft] = createSignal("");
	const [fetchingModels, setFetchingModels] = createSignal(false);
	const [modelNotice, setModelNotice] = createSignal("");

	let scrollEl!: HTMLDivElement;

	const currentCred = () => props.credentials.find((c) => c.providerId === providerId());
	const currentMeta = () =>
		props.catalog.find((p) => p.id === providerId()) ?? props.catalog[0];

	const availableModels = () => {
		const credModels = currentCred()?.discoveredModels ?? [];
		return credModels.length > 0 ? credModels : (currentMeta()?.defaultModels ?? []);
	};

	createEffect(() => {
		const models = availableModels();
		const savedDefault = currentCred()?.defaultModel;
		if (!models.includes(modelId())) {
			setModelId(savedDefault && models.includes(savedDefault) ? savedDefault : (models[0] ?? ""));
		}
	});

	createEffect(() => {
		// Auto-scroll on message updates
		void props.messages.length;
		void props.streamingText;
		void props.streamingReasoning;
		if (scrollEl) {
			scrollEl.scrollTop = scrollEl.scrollHeight;
		}
	});

	const handleRefreshModels = async () => {
		setFetchingModels(true);
		setModelNotice("");
		try {
			const res = await props.onFetchModels(providerId());
			if (res.models.length > 0 && !res.models.includes(modelId())) {
				setModelId(res.models[0]);
			}
			setModelNotice(res.ok ? `${res.models.length} models (${res.latencyMs}ms)` : res.message);
		} finally {
			setFetchingModels(false);
		}
	};

	const submitPrompt = () => {
		const text = promptDraft().trim();
		if (!text || props.streaming) return;
		setPromptDraft("");
		void props.onSend({
			providerId: providerId(),
			modelId: modelId(),
			mode: mode(),
			prompt: text,
		});
	};

	const byokThreads = () => props.threads.filter((t) => t.providerId !== "antigravity");

	return (
		<div class="h-full flex flex-col min-h-0">
			<div class="p-2 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)]/65 space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-1.5">
					<div class="flex items-center gap-1.5 text-xs font-semibold text-[var(--lw-amber)]">
						<Sparkles class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
						<span>Longwang Oracle · BYOK</span>
					</div>
					<div class="flex items-center gap-1">
						<button
							type="button"
							title="Configure Encrypted API Vault"
							onClick={props.onOpenVault}
							class="px-2 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-[10px] flex items-center gap-1"
						>
							<KeyRound class="w-3 h-3 text-[var(--lw-amber)]" />
							Vault
						</button>
						<button
							type="button"
							title="New Chat Thread"
							onClick={props.onNewThread}
							class="p-1 rounded-[var(--lw-radius)] lw-btn-theme"
						>
							<MessageSquarePlus class="w-3.5 h-3.5" />
						</button>
						<Show when={byokThreads().length > 0}>
							<button
								type="button"
								title="Delete Active Thread"
								onClick={() => props.onDeleteThread(props.activeThreadId)}
								class="p-1 rounded-[var(--lw-radius)] lw-btn-theme hover:text-[var(--lw-cinnabar)]"
							>
								<Trash2 class="w-3.5 h-3.5" />
							</button>
						</Show>
					</div>
				</div>

				<Show when={byokThreads().length > 0}>
					<select
						value={props.activeThreadId}
						onChange={(e) => props.onSelectThread(e.currentTarget.value)}
						class="w-full px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[11px]"
					>
						<Show when={!byokThreads().some((t) => t.id === props.activeThreadId)}>
							<option value={props.activeThreadId}>New Oracle Session</option>
						</Show>
						<For each={byokThreads()}>
							{(t) => <option value={t.id}>{t.title}</option>}
						</For>
					</select>
				</Show>

				<div class="grid grid-cols-2 gap-1.5">
					<select
						value={providerId()}
						onChange={(e) => setProviderId(e.currentTarget.value as AiProviderId)}
						class="px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[11px]"
					>
						<For each={props.catalog}>
							{(p) => (
								<option value={p.id}>
									{p.name}
									{props.credentials.find((c) => c.providerId === p.id)?.hasKey ? " ✓" : ""}
								</option>
							)}
						</For>
					</select>

					<select
						value={mode()}
						onChange={(e) => setMode(e.currentTarget.value as AgentPermissionMode)}
						class="px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[11px]"
					>
						<option value="write-allowed-cmd-ask">Write Auto · Cmd Ask</option>
						<option value="yolo">YOLO / Turbo (All Auto)</option>
						<option value="ask-all">Ask Everything</option>
					</select>
				</div>

				<div class="flex items-center gap-1.5">
					<select
						value={modelId()}
						onChange={(e) => setModelId(e.currentTarget.value)}
						class="flex-1 min-w-0 px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[11px] font-mono-code"
					>
						<For each={availableModels()}>{(m) => <option value={m}>{m}</option>}</For>
					</select>
					<button
						type="button"
						disabled={fetchingModels()}
						onClick={() => void handleRefreshModels()}
						title="Query Available Models from Provider"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme shrink-0"
					>
						<RefreshCw class="w-3.5 h-3.5" classList={{ "animate-spin": fetchingModels() }} />
					</button>
				</div>

				<Show when={modelNotice()}>
					<div class="text-[10px] text-[var(--lw-text-muted)] truncate">{modelNotice()}</div>
				</Show>
			</div>

			<div ref={scrollEl} class="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
				<Show when={props.messages.length === 0 && !props.streaming}>
					<div class="p-3 rounded-[var(--lw-radius)] border border-dashed border-[var(--lw-border)] text-[11px] text-[var(--lw-text-muted)] space-y-1.5">
						<div class="font-semibold text-[var(--lw-amber)]">
							Oracle Ready · {currentMeta()?.name}
						</div>
						<p>
							Ask to inspect C++ symbols, edit workspace files, or run build commands. Configure BYOK keys in <strong>Vault</strong> anytime.
						</p>
						<Show when={currentMeta()?.requiresKey && !currentCred()?.hasKey}>
							<button
								type="button"
								onClick={props.onOpenVault}
								class="mt-1 px-2.5 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-amber)]/15 border border-[var(--lw-amber)]/50 text-[var(--lw-amber)] font-semibold"
							>
								Add {currentMeta()?.name} Key
							</button>
						</Show>
					</div>
				</Show>

				<For each={props.messages}>
					{(msg) =>
						msg.role === "user" ? (
							<div class="lw-ai-bubble-user rounded-[var(--lw-radius)] p-2.5 text-xs whitespace-pre-wrap">
								{msg.content}
							</div>
						) : (
							<AssistantMessageBubble
								message={msg}
								onInsertCode={props.onInsertCode}
							/>
						)
					}
				</For>

				<For each={props.pendingApprovals.filter((a) => a.source === "ai" && a.threadId === props.activeThreadId)}>
					{(approval) => (
						<PendingApprovalBanner
							approval={approval}
							onDecide={props.onApprove}
						/>
					)}
				</For>

				<Show when={props.streaming}>
					<AssistantMessageBubble
						isLiveStreaming={true}
						liveToolCalls={props.liveToolCalls}
						onInsertCode={props.onInsertCode}
						message={{
							id: "live-stream",
							role: "assistant",
							content: props.streamingText,
							reasoning: props.streamingReasoning,
							providerId: providerId(),
							model: modelId(),
							createdAt: new Date().toISOString(),
							pending: true,
						}}
					/>
				</Show>
			</div>

			<div class="p-2 border-t border-[var(--lw-border)] bg-[var(--lw-bg-void)]/75 shrink-0 space-y-1.5">
				<Show when={props.activeFilePath}>
					<div class="text-[10px] text-[var(--lw-text-muted)] font-mono-code truncate">
						Context: {props.activeFilePath}
					</div>
				</Show>
				<div class="lw-ai-composer rounded-[var(--lw-radius)] p-1.5 flex flex-col gap-1.5">
					<textarea
						rows={2}
						value={promptDraft()}
						onInput={(e) => setPromptDraft(e.currentTarget.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !e.shiftKey) {
								e.preventDefault();
								submitPrompt();
							}
						}}
						placeholder="Ask Longwang Oracle to code, analyze C++, or run commands…"
						class="w-full bg-transparent outline-none resize-none text-xs px-1"
					/>
					<div class="flex items-center justify-between gap-2">
						<span class="text-[10px] text-[var(--lw-text-muted)]">
							Enter to send · Shift+Enter newline
						</span>
						<Show
							when={props.streaming}
							fallback={
								<button
									type="button"
									onClick={submitPrompt}
									class="px-2.5 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-jade)]/20 border border-[var(--lw-jade)]/70 text-[var(--lw-jade)] hover:bg-[var(--lw-jade)]/30 text-[11px] font-semibold flex items-center gap-1"
								>
									<Send class="w-3 h-3" />
									Send
								</button>
							}
						>
							<button
								type="button"
								onClick={props.onAbort}
								class="px-2.5 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-cinnabar)]/20 border border-[var(--lw-cinnabar)] text-[var(--lw-cinnabar)] text-[11px] font-semibold flex items-center gap-1"
							>
								<Square class="w-3 h-3" />
								Stop
							</button>
						</Show>
					</div>
				</div>
			</div>
		</div>
	);
}
