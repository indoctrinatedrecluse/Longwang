import {
	History,
	KeyRound,
	MessageSquarePlus,
	RefreshCw,
	Send,
	Sparkles,
	Square,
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
	WorkspaceArchivedChat,
} from "../../shared/aiTypes";
import {
	ArchivedHistoryDrawer,
	AssistantMessageBubble,
	PendingApprovalBanner,
} from "./AiMessageCards";

export interface AiChatPanelProps {
	catalog: AiProviderMeta[];
	credentials: AiCredentialView[];
	threads: AiThreadSummary[];
	activeThreadId: string;
	messages: AiChatMessage[];
	archivedStorageDir: string;
	archivedChats: WorkspaceArchivedChat[];
	streaming: boolean;
	streamingText: string;
	streamingReasoning: string;
	liveToolCalls: AiToolCallRecord[];
	pendingApprovals: AiPendingApproval[];
	activeFilePath: string | null;
	onLoadArchivedHistory: (providerId: AiProviderId) => Promise<void>;
	onOpenArchivedChat: (providerId: AiProviderId, threadId: string) => Promise<void>;
	onDeleteArchivedChat: (providerId: AiProviderId, threadId: string) => Promise<void>;
	onNewThread: (providerId: AiProviderId, modelId: string, mode: AgentPermissionMode) => Promise<void>;
	onOpenVault: () => void;
	onFetchModels: (providerId: AiProviderId) => Promise<AiTestConnectionResult>;
	onSend: (params: {
		providerId: AiProviderId;
		modelId: string;
		mode: AgentPermissionMode;
		prompt: string;
		includeHistoryContext: boolean;
		includeFileContext: boolean;
	}) => Promise<void>;
	onAbort: () => void;
	onApprove: (approvalId: string, approved: boolean) => void;
	onInsertCode?: (code: string) => void;
	onApplyDiff?: (code: string) => void;
	onInspectWriteDiff?: (write: import("../../shared/aiTypes").AiWriteRecord) => void;
	onReviewAllWrites?: (writes: import("../../shared/aiTypes").AiWriteRecord[]) => void;
	inlineAiEnabled: boolean;
	onToggleInlineAi: (
		enabled: boolean,
		providerId: AiProviderId,
		modelId: string,
	) => void;
	onInlineAiConfigChange: (providerId: AiProviderId, modelId: string) => void;
}

export default function AiChatPanel(props: AiChatPanelProps) {
	const [providerId, setProviderId] = createSignal<AiProviderId>("openai");
	const [modelId, setModelId] = createSignal("gpt-4.1");
	const [mode, setMode] = createSignal<AgentPermissionMode>("write-allowed-cmd-ask");
	const [promptDraft, setPromptDraft] = createSignal("");
	const [fetchingModels, setFetchingModels] = createSignal(false);
	const [modelNotice, setModelNotice] = createSignal("");
	const [historyOpen, setHistoryOpen] = createSignal(false);
	const [includeHistoryCtx, setIncludeHistoryCtx] = createSignal(false);
	const [includeFileCtx, setIncludeFileCtx] = createSignal(true);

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
		props.onInlineAiConfigChange(providerId(), modelId());
	});

	createEffect(() => {
		const pid = providerId();
		if (historyOpen()) {
			void props.onLoadArchivedHistory(pid);
		}
	});

	createEffect(() => {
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
			includeHistoryContext: includeHistoryCtx(),
			includeFileContext: includeFileCtx(),
		});
	};

	const openHistoryDrawer = () => {
		const next = !historyOpen();
		setHistoryOpen(next);
		if (next) {
			void props.onLoadArchivedHistory(providerId());
		}
	};

	return (
		<div class="h-full flex flex-col min-h-0">
			<div class="p-2 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)]/65 space-y-2 shrink-0">
				<div class="flex flex-wrap items-center justify-between gap-1.5">
					<div class="flex items-center gap-1.5 text-xs font-semibold text-[var(--lw-amber)] min-w-0">
						<Sparkles class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
						<span class="truncate">Longwang Oracle · BYOK</span>
					</div>
					<div class="flex flex-wrap items-center gap-1">
						<button
							type="button"
							title="Workspace Chat History"
							onClick={openHistoryDrawer}
							class="px-2 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-[10px] flex items-center gap-1"
							classList={{
								"border-[var(--lw-jade)] text-[var(--lw-jade)]": historyOpen(),
							}}
						>
							<History class="w-3 h-3" />
							History
						</button>
						<button
							type="button"
							title="Configure Encrypted API Vault"
							onClick={props.onOpenVault}
							class="p-1 rounded-[var(--lw-radius)] lw-btn-theme"
						>
							<KeyRound class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
						</button>
						<button
							type="button"
							title="Archive Current Chat & Start New"
							onClick={() => {
								setHistoryOpen(false);
								void props.onNewThread(providerId(), modelId(), mode());
							}}
							class="px-2 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-[10px] flex items-center gap-1"
						>
							<MessageSquarePlus class="w-3 h-3 text-[var(--lw-jade)]" />
							New
						</button>
					</div>
				</div>

				<div class="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]/70 text-[10.5px]">
					<div class="min-w-0">
						<span class="font-medium text-[var(--lw-text)]">Inline Autocomplete</span>
						<span class="ml-1.5 text-[10px] text-[var(--lw-muted)] font-mono-code">
							Tab / Alt+\
						</span>
					</div>
					<button
						type="button"
						aria-pressed={props.inlineAiEnabled}
						onClick={() =>
							props.onToggleInlineAi(!props.inlineAiEnabled, providerId(), modelId())
						}
						class={`px-2 py-0.5 rounded font-mono-code text-[10px] font-semibold transition-colors shrink-0 ${
							props.inlineAiEnabled
								? "bg-[color-mix(in_srgb,var(--lw-jade)_22%,transparent)] text-[var(--lw-jade)] border border-[var(--lw-jade)]"
								: "border border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						{props.inlineAiEnabled ? "ON · BYOK" : "OFF"}
					</button>
				</div>

				<div class="grid grid-cols-2 gap-1.5">
					<select
						value={providerId()}
						onChange={(e) => {
							const pid = e.currentTarget.value as AiProviderId;
							setProviderId(pid);
						}}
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
						title="Agent tool & shell execution permission mode"
						onChange={(e) => setMode(e.currentTarget.value as AgentPermissionMode)}
						class="px-2 py-1 rounded-[var(--lw-radius)] border text-[11px]"
						classList={{
							"bg-rose-950/35 border-rose-500/60 text-rose-200": mode() === "yolo",
							"bg-emerald-950/30 border-emerald-500/50 text-emerald-200": mode() === "read-only",
							"bg-[var(--lw-bg-panel)] border-[var(--lw-border)]":
								mode() !== "yolo" && mode() !== "read-only",
						}}
					>
						<option value="write-allowed-cmd-ask">Mode: Default (Write Auto · Cmd Ask)</option>
						<option value="ask-all">Mode: Ask Everything</option>
						<option value="read-only">Mode: Read-Only (Inspect Only)</option>
						<option value="yolo">Mode: YOLO (Auto All)</option>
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

			<Show
				when={!historyOpen()}
				fallback={
					<ArchivedHistoryDrawer
						storageDir={props.archivedStorageDir}
						chats={props.archivedChats}
						onOpenChat={(tid) => {
							void props.onOpenArchivedChat(providerId(), tid).then(() => {
								setHistoryOpen(false);
							});
						}}
						onDeleteChat={(tid) => void props.onDeleteArchivedChat(providerId(), tid)}
						onClose={() => setHistoryOpen(false)}
					/>
				}
			>
				<div ref={scrollEl} class="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
					<Show when={props.messages.length === 0 && !props.streaming}>
						<div class="p-3 rounded-[var(--lw-radius)] border border-dashed border-[var(--lw-border)] text-[11px] text-[var(--lw-text-muted)] space-y-1.5">
							<div class="font-semibold text-[var(--lw-amber)]">
								Oracle Ready · {currentMeta()?.name}
							</div>
							<p>
								Workspace chats isolate cleanly under{" "}
								<span class="font-mono-code text-[var(--lw-jade)]">
									.{providerId()}
								</span>{" "}
								and auto-archive when starting a new session.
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
									onApplyDiff={props.onApplyDiff}
									onInspectWriteDiff={props.onInspectWriteDiff}
									onReviewAllWrites={props.onReviewAllWrites}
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
							onApplyDiff={props.onApplyDiff}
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
					<div class="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-[var(--lw-text-muted)]">
						<div class="flex items-center gap-2">
							<label class="flex items-center gap-1 cursor-pointer select-none">
								<input
									type="checkbox"
									checked={includeFileCtx()}
									onChange={(e) => setIncludeFileCtx(e.currentTarget.checked)}
								/>
								<span>File Context</span>
							</label>
							<label class="flex items-center gap-1 cursor-pointer select-none">
								<input
									type="checkbox"
									checked={includeHistoryCtx()}
									onChange={(e) => setIncludeHistoryCtx(e.currentTarget.checked)}
								/>
								<span>Memory</span>
							</label>
						</div>
						<div class="flex items-center gap-1">
							<button
								type="button"
								title="Mention active file in prompt"
								onClick={() =>
									setPromptDraft((d) =>
										`${d}${d && !d.endsWith(" ") ? " " : ""}${props.activeFilePath ? `@${props.activeFilePath.split(/[/\\]/).pop()} ` : "@active-file "}`,
									)
								}
								class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-jade)]"
							>
								@file
							</button>
							<button
								type="button"
								title="Ask AI to inspect current git diff"
								onClick={() =>
									setPromptDraft((d) =>
										`${d}${d && !d.endsWith(" ") ? " " : ""}@git-diff `,
									)
								}
								class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)]"
							>
								@git-diff
							</button>
							<span class="font-mono-code opacity-80">
								~{Math.max(1, Math.round(props.messages.reduce((sum, m) => sum + (m.content?.length ?? 0) + (m.reasoning?.length ?? 0), 0) / 4))} tok
							</span>
						</div>
					</div>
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
			</Show>
		</div>
	);
}
