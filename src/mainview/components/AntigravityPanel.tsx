import {
	Bot,
	CheckCircle2,
	FolderSearch,
	LogIn,
	MessageSquarePlus,
	RefreshCw,
	Send,
	Square,
	Trash2,
	TriangleAlert,
} from "lucide-solid";
import { For, Show, createEffect, createSignal } from "solid-js";
import type {
	AgentPermissionMode,
	AgyBinaryStatus,
	AiChatMessage,
	AiPendingApproval,
	AiThreadSummary,
	AiToolCallRecord,
} from "../../shared/aiTypes";
import { AssistantMessageBubble, PendingApprovalBanner } from "./AiMessageCards";

export interface AntigravityPanelProps {
	binaryStatus: AgyBinaryStatus | null;
	threads: AiThreadSummary[];
	activeThreadId: string;
	messages: AiChatMessage[];
	streaming: boolean;
	streamingText: string;
	streamingReasoning: string;
	liveToolCalls: AiToolCallRecord[];
	pendingApprovals: AiPendingApproval[];
	activeFilePath: string | null;
	onRefreshBinary: () => Promise<void>;
	onPickBinary: () => Promise<void>;
	onLogin: () => Promise<{ ok: boolean; message: string }>;
	onSelectThread: (threadId: string) => void;
	onNewThread: () => void;
	onDeleteThread: (threadId: string) => void;
	onSend: (params: { mode: AgentPermissionMode; prompt: string }) => Promise<void>;
	onAbort: () => void;
	onApprove: (approvalId: string, approved: boolean) => void;
	onInsertCode?: (code: string) => void;
}

export default function AntigravityPanel(props: AntigravityPanelProps) {
	const [mode, setMode] = createSignal<AgentPermissionMode>("write-allowed-cmd-ask");
	const [promptDraft, setPromptDraft] = createSignal("");
	const [loginNotice, setLoginNotice] = createSignal("");
	const [busyLogin, setBusyLogin] = createSignal(false);

	let scrollEl!: HTMLDivElement;

	createEffect(() => {
		void props.messages.length;
		void props.streamingText;
		void props.streamingReasoning;
		if (scrollEl) {
			scrollEl.scrollTop = scrollEl.scrollHeight;
		}
	});

	const handleLogin = async () => {
		setBusyLogin(true);
		setLoginNotice("");
		try {
			const res = await props.onLogin();
			setLoginNotice(res.message);
		} finally {
			setBusyLogin(false);
		}
	};

	const submitPrompt = () => {
		const text = promptDraft().trim();
		if (!text || props.streaming) return;
		setPromptDraft("");
		void props.onSend({ mode: mode(), prompt: text });
	};

	const acpThreads = () => props.threads.filter((t) => t.providerId === "antigravity");

	return (
		<div class="h-full flex flex-col min-h-0">
			<div class="p-2 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)]/75 space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-1.5">
					<div class="flex items-center gap-1.5 text-xs font-semibold text-[var(--lw-jade)]">
						<Bot class="w-4 h-4 text-[var(--lw-amber)]" />
						<span>Antigravity ACP Agent</span>
					</div>
					<div class="flex items-center gap-1">
						<button
							type="button"
							title="Re-detect agy.exe"
							onClick={() => void props.onRefreshBinary()}
							class="p-1 rounded-[var(--lw-radius)] lw-btn-theme"
						>
							<RefreshCw class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							title="New ACP Session"
							onClick={props.onNewThread}
							class="p-1 rounded-[var(--lw-radius)] lw-btn-theme"
						>
							<MessageSquarePlus class="w-3.5 h-3.5" />
						</button>
						<Show when={acpThreads().length > 0}>
							<button
								type="button"
								title="Delete Active ACP Thread"
								onClick={() => props.onDeleteThread(props.activeThreadId)}
								class="p-1 rounded-[var(--lw-radius)] lw-btn-theme hover:text-[var(--lw-cinnabar)]"
							>
								<Trash2 class="w-3.5 h-3.5" />
							</button>
						</Show>
					</div>
				</div>

				<Show when={props.binaryStatus}>
					{(status) => (
						<div
							class="p-2 rounded-[var(--lw-radius)] border text-[11px] space-y-1.5"
							classList={{
								"bg-emerald-950/25 border-emerald-500/40": status().found,
								"bg-amber-950/30 border-amber-500/50": !status().found,
							}}
						>
							<div class="flex items-center justify-between gap-2">
								<span class="font-semibold flex items-center gap-1.5">
									{status().found ? (
										<CheckCircle2 class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
									) : (
										<TriangleAlert class="w-3.5 h-3.5 text-amber-400 shrink-0" />
									)}
									<span>
										{status().found
											? `Connected (${status().source})`
											: "`agy` ACP Binary Not Detected"}
									</span>
								</span>
								<Show when={status().version}>
									<span class="text-[10px] font-mono-code text-[var(--lw-text-muted)]">
										{status().version}
									</span>
								</Show>
							</div>

							<Show when={status().executablePath}>
								<div class="text-[10px] font-mono-code text-[var(--lw-text-muted)] truncate">
									{status().executablePath}
								</div>
							</Show>

							<Show when={!status().found}>
								<ul class="space-y-1 text-[10px] text-[var(--lw-text-muted)] pl-1">
									<For each={status().installGuide}>{(step) => <li>{step}</li>}</For>
								</ul>
							</Show>

							<div class="flex flex-wrap gap-1.5 pt-0.5">
								<button
									type="button"
									onClick={() => void props.onPickBinary()}
									class="px-2 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-[10px] flex items-center gap-1"
								>
									<FolderSearch class="w-3 h-3 text-[var(--lw-amber)]" />
									Select agy.exe…
								</button>
								<Show when={status().found}>
									<button
										type="button"
										disabled={busyLogin()}
										onClick={() => void handleLogin()}
										class="px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-jade)]/15 border border-[var(--lw-jade)]/50 text-[var(--lw-jade)] hover:bg-[var(--lw-jade)]/25 text-[10px] flex items-center gap-1"
									>
										<LogIn class="w-3 h-3" />
										{busyLogin() ? "Launching…" : "Sign In with Google"}
									</button>
								</Show>
							</div>

							<div class="text-[10px] text-[var(--lw-text-muted)]">
								{status().accountHint}
							</div>
						</div>
					)}
				</Show>

				<Show when={loginNotice()}>
					<div class="p-2 rounded bg-[var(--lw-jade)]/10 border border-[var(--lw-jade)]/40 text-[10px] text-[var(--lw-jade)]">
						{loginNotice()}
					</div>
				</Show>

				<div class="flex items-center gap-1.5">
					<Show when={acpThreads().length > 0}>
						<select
							value={props.activeThreadId}
							onChange={(e) => props.onSelectThread(e.currentTarget.value)}
							class="flex-1 min-w-0 px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[11px]"
						>
							<Show when={!acpThreads().some((t) => t.id === props.activeThreadId)}>
								<option value={props.activeThreadId}>New Antigravity Session</option>
							</Show>
							<For each={acpThreads()}>{(t) => <option value={t.id}>{t.title}</option>}</For>
						</select>
					</Show>

					<select
						value={mode()}
						onChange={(e) => setMode(e.currentTarget.value as AgentPermissionMode)}
						class="flex-1 min-w-0 px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[11px]"
					>
						<option value="write-allowed-cmd-ask">Write Auto · Cmd Ask</option>
						<option value="yolo">YOLO (--dangerously-skip)</option>
						<option value="ask-all">Ask Everything</option>
					</select>
				</div>
			</div>

			<div ref={scrollEl} class="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
				<Show when={props.messages.length === 0 && !props.streaming}>
					<div class="p-3 rounded-[var(--lw-radius)] border border-dashed border-[var(--lw-border)] text-[11px] text-[var(--lw-text-muted)] space-y-1">
						<div class="font-semibold text-[var(--lw-jade)]">
							Antigravity Native ACP Runtime
						</div>
						<p>
							Streams thoughts, edits workspace files, and executes commands via your paid Personal or Business Google AI Antigravity subscription (`agy acp --stdio`).
						</p>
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

				<For each={props.pendingApprovals.filter((a) => a.source === "acp" && a.threadId === props.activeThreadId)}>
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
							id: "live-acp-stream",
							role: "assistant",
							content: props.streamingText,
							reasoning: props.streamingReasoning,
							providerId: "antigravity",
							model: "antigravity-acp",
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
						placeholder="Prompt Antigravity ACP agent across your workspace…"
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
									disabled={!props.binaryStatus?.found}
									onClick={submitPrompt}
									class="px-2.5 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-amber)]/20 border border-[var(--lw-amber)]/70 text-[var(--lw-amber)] hover:bg-[var(--lw-amber)]/30 disabled:opacity-40 text-[11px] font-semibold flex items-center gap-1"
								>
									<Send class="w-3 h-3" />
									Run ACP
								</button>
							}
						>
							<button
								type="button"
								onClick={props.onAbort}
								class="px-2.5 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-cinnabar)]/20 border border-[var(--lw-cinnabar)] text-[var(--lw-cinnabar)] text-[11px] font-semibold flex items-center gap-1"
							>
								<Square class="w-3 h-3" />
								Cancel
							</button>
						</Show>
					</div>
				</div>
			</div>
		</div>
	);
}
