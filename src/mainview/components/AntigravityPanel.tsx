import {
	BookOpen,
	Bot,
	CheckCircle2,
	Copy,
	ExternalLink,
	FolderSearch,
	History,
	MessageSquarePlus,
	RefreshCw,
	Send,
	Square,
	Terminal,
	TriangleAlert,
	X,
} from "lucide-solid";
import { For, Show, createEffect, createMemo, createSignal, onMount } from "solid-js";
import type {
	AgentPermissionMode,
	AgyBinaryStatus,
	AiChatMessage,
	AiPendingApproval,
	AiToolCallRecord,
	WorkspaceArchivedChat,
} from "../../shared/aiTypes";
import { wireDialogLightDismiss } from "../lib/dialogUtils";
import { hostRpc } from "../lib/rpcClient";
import {
	ArchivedHistoryDrawer,
	AssistantMessageBubble,
	PendingApprovalBanner,
} from "./AiMessageCards";

const ANTIGRAVITY_DOWNLOAD_URL = "https://antigravity.google/download";

export interface AntigravityPanelProps {
	binaryStatus: AgyBinaryStatus | null;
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
	onRefreshBinary: () => Promise<void>;
	onPickBinary: () => Promise<void>;
	onLogin: () => Promise<{ ok: boolean; message: string }>;
	onRunInTerminal?: (command: string) => void;
	onToast?: (msg: string) => void;
	onLoadArchivedHistory: () => Promise<void>;
	onOpenArchivedChat: (threadId: string) => Promise<void>;
	onDeleteArchivedChat: (threadId: string) => Promise<void>;
	onNewThread: (mode: AgentPermissionMode) => Promise<void>;
	onSend: (params: {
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
}

export default function AntigravityPanel(props: AntigravityPanelProps) {
	const [mode, setMode] = createSignal<AgentPermissionMode>("write-allowed-cmd-ask");
	const [promptDraft, setPromptDraft] = createSignal("");
	const [loginNotice, setLoginNotice] = createSignal("");
	const [busyLogin, setBusyLogin] = createSignal(false);
	const [guideOpen, setGuideOpen] = createSignal(false);
	const [historyOpen, setHistoryOpen] = createSignal(false);
	const [includeHistoryCtx, setIncludeHistoryCtx] = createSignal(false);
	const [includeFileCtx, setIncludeFileCtx] = createSignal(true);

	let scrollEl!: HTMLDivElement;
	let guideDialogEl!: HTMLDialogElement;

	const loginCommand = createMemo(() => {
		const exe = props.binaryStatus?.executablePath;
		if (!exe) return "agy acp --login";
		return exe.includes(" ") ? `"${exe}" acp --login` : `${exe} acp --login`;
	});

	onMount(() => {
		wireDialogLightDismiss(guideDialogEl, () => setGuideOpen(false));
	});

	createEffect(() => {
		if (!guideDialogEl) return;
		if (guideOpen()) {
			if (!guideDialogEl.open) guideDialogEl.showModal();
		} else if (guideDialogEl.open) {
			guideDialogEl.close();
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

	const copyCommand = async (cmd: string) => {
		try {
			await navigator.clipboard?.writeText(cmd);
			props.onToast?.(`Copied: ${cmd}`);
			setLoginNotice(`Copied command to clipboard: ${cmd}`);
		} catch {
			setLoginNotice(`Run manually in terminal: ${cmd}`);
		}
	};

	const submitPrompt = () => {
		const text = promptDraft().trim();
		if (!text || props.streaming) return;
		setPromptDraft("");
		void props.onSend({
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
			void props.onLoadArchivedHistory();
		}
	};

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
							title="Workspace .Antigravity History"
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
							title="Re-detect agy.exe"
							onClick={() => void props.onRefreshBinary()}
							class="p-1 rounded-[var(--lw-radius)] lw-btn-theme"
						>
							<RefreshCw class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							title="Archive Current ACP Chat & Start New"
							onClick={() => {
								setHistoryOpen(false);
								void props.onNewThread(mode());
							}}
							class="px-2 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-[10px] flex items-center gap-1"
						>
							<MessageSquarePlus class="w-3 h-3 text-[var(--lw-amber)]" />
							New
						</button>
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
								<Show when={!status().found}>
									<button
										type="button"
										onClick={() =>
											void hostRpc.updaterOpenExternal({
												url: ANTIGRAVITY_DOWNLOAD_URL,
											})
										}
										class="px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-amber)]/20 border border-[var(--lw-amber)]/60 text-[var(--lw-amber)] hover:bg-[var(--lw-amber)]/30 text-[10px] font-semibold flex items-center gap-1"
									>
										<ExternalLink class="w-3 h-3" />
										Install agy CLI
									</button>
								</Show>
								<button
									type="button"
									onClick={() => void props.onPickBinary()}
									class="px-2 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-[10px] flex items-center gap-1"
								>
									<FolderSearch class="w-3 h-3 text-[var(--lw-amber)]" />
									Select agy.exe…
								</button>
								<button
									type="button"
									onClick={() => setGuideOpen(true)}
									class="px-2 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-jade)]/15 border border-[var(--lw-jade)]/50 text-[var(--lw-jade)] hover:bg-[var(--lw-jade)]/25 text-[10px] flex items-center gap-1"
								>
									<BookOpen class="w-3 h-3" />
									Setup & Sign-In Guide
								</button>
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

				<select
					value={mode()}
					title="Antigravity ACP execution permission mode"
					onChange={(e) => setMode(e.currentTarget.value as AgentPermissionMode)}
					class="w-full px-2 py-1 rounded-[var(--lw-radius)] border text-[11px]"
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
					<option value="yolo">Mode: YOLO (--dangerously-skip)</option>
				</select>
			</div>

			<Show
				when={!historyOpen()}
				fallback={
					<ArchivedHistoryDrawer
						storageDir={props.archivedStorageDir}
						chats={props.archivedChats}
						onOpenChat={(tid) => {
							void props.onOpenArchivedChat(tid).then(() => {
								setHistoryOpen(false);
							});
						}}
						onDeleteChat={(tid) => void props.onDeleteArchivedChat(tid)}
						onClose={() => setHistoryOpen(false)}
					/>
				}
			>
				<div ref={scrollEl} class="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
					<Show when={props.messages.length === 0 && !props.streaming}>
						<div class="p-3 rounded-[var(--lw-radius)] border border-dashed border-[var(--lw-border)] text-[11px] text-[var(--lw-text-muted)] space-y-1">
							<div class="font-semibold text-[var(--lw-jade)]">
								Antigravity Native ACP Runtime
							</div>
							<p>
								Workspace chats persist separately under{" "}
								<span class="font-mono-code text-[var(--lw-amber)]">.Antigravity</span>{" "}
								and auto-archive cleanly when you start a new session.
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
									onApplyDiff={props.onApplyDiff}
									onInspectWriteDiff={props.onInspectWriteDiff}
									onReviewAllWrites={props.onReviewAllWrites}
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
							onApplyDiff={props.onApplyDiff}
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
					<div class="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--lw-text-muted)]">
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
							<span>Past Chats Memory</span>
						</label>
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
			</Show>

			<dialog
				ref={guideDialogEl}
				aria-labelledby="lw-agy-guide-title"
				class="m-auto w-[min(92vw,34rem)] max-h-[85vh] rounded-xl bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[var(--lw-text)] shadow-2xl p-0 backdrop:bg-black/70 overflow-hidden"
			>
				<div class="flex items-center justify-between px-4 py-3 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
					<div class="flex items-center gap-2">
						<Bot class="w-4 h-4 text-[var(--lw-amber)]" />
						<h2 id="lw-agy-guide-title" class="text-sm font-semibold text-[var(--lw-jade)]">
							Antigravity ACP — Setup & Manual Sign-In Guide
						</h2>
					</div>
					<button
						type="button"
						onClick={() => setGuideOpen(false)}
						class="p-1 rounded lw-btn-theme"
						aria-label="Close guide"
					>
						<X class="w-4 h-4" />
					</button>
				</div>

				<div class="p-4 space-y-3 overflow-y-auto max-h-[calc(85vh-3.25rem)] text-xs">
					<div
						class="p-2.5 rounded-[var(--lw-radius)] border text-[11px]"
						classList={{
							"bg-emerald-950/25 border-emerald-500/40 text-emerald-200": Boolean(
								props.binaryStatus?.found,
							),
							"bg-amber-950/25 border-amber-500/50 text-amber-200": !props.binaryStatus?.found,
						}}
					>
						<Show
							when={props.binaryStatus?.found}
							fallback={
								<span>
									<code>agy</code> CLI executable not yet detected. Install Antigravity or select{" "}
									<code>agy.exe</code> / <code>agy.cmd</code> below.
								</span>
							}
						>
							<div class="font-semibold">
								Detected: {props.binaryStatus?.executablePath}
							</div>
							<div class="text-[10px] opacity-80 mt-0.5">
								Source: {props.binaryStatus?.source}
								{props.binaryStatus?.version ? ` · ${props.binaryStatus?.version}` : ""}
							</div>
						</Show>
					</div>

					<div class="space-y-1.5">
						<div class="font-semibold text-[var(--lw-amber)]">
							Step 1 · Install Antigravity CLI (`agy`)
						</div>
						<p class="text-[11px] text-[var(--lw-text-muted)] leading-relaxed">
							Ensure Google Antigravity CLI is installed and available on PATH (typically{" "}
							<code>%LOCALAPPDATA%\agy\bin</code> or{" "}
							<code>%LOCALAPPDATA%\Programs\Antigravity\bin</code>).
						</p>
						<div class="flex flex-wrap gap-2 pt-0.5">
							<button
								type="button"
								onClick={() =>
									void hostRpc.updaterOpenExternal({ url: ANTIGRAVITY_DOWNLOAD_URL })
								}
								class="px-2.5 py-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-amber)]/20 border border-[var(--lw-amber)]/60 text-[var(--lw-amber)] hover:bg-[var(--lw-amber)]/30 text-[11px] font-semibold flex items-center gap-1.5"
							>
								<ExternalLink class="w-3.5 h-3.5" />
								Install Antigravity CLI
							</button>
							<button
								type="button"
								onClick={() => void props.onPickBinary()}
								class="px-2.5 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-[11px] flex items-center gap-1.5"
							>
								<FolderSearch class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
								Select agy.exe…
							</button>
							<button
								type="button"
								onClick={() => void props.onRefreshBinary()}
								class="px-2.5 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-[11px] flex items-center gap-1.5"
							>
								<RefreshCw class="w-3.5 h-3.5" />
								Re-detect
							</button>
						</div>
					</div>

					<div class="space-y-1.5 pt-2 border-t border-[var(--lw-border)]">
						<div class="font-semibold text-[var(--lw-jade)]">
							Step 2 · Authenticate Manually with `agy acp --login`
						</div>
						<p class="text-[11px] text-[var(--lw-text-muted)] leading-relaxed">
							ACP OAuth uses an interactive terminal + browser flow. Run the command below in
							Longwang&apos;s built-in ConPTY terminal (or your OS terminal), complete Google
							sign-in in your browser, and wait for the CLI to confirm authentication:
						</p>
						<div class="flex items-center gap-2 p-2 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code text-[11px]">
							<code class="flex-1 truncate text-[var(--lw-jade)]">{loginCommand()}</code>
							<button
								type="button"
								onClick={() => void copyCommand(loginCommand())}
								class="px-2 py-1 rounded lw-btn-theme text-[10px] flex items-center gap-1 shrink-0"
							>
								<Copy class="w-3 h-3" />
								Copy
							</button>
						</div>
						<div class="flex flex-wrap gap-2 pt-1">
							<Show when={props.onRunInTerminal}>
								<button
									type="button"
									onClick={() => {
										setGuideOpen(false);
										props.onRunInTerminal?.(loginCommand());
									}}
									class="px-2.5 py-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-jade)]/20 border border-[var(--lw-jade)]/60 text-[var(--lw-jade)] hover:bg-[var(--lw-jade)]/30 text-[11px] font-semibold flex items-center gap-1.5"
								>
									<Terminal class="w-3.5 h-3.5" />
									Run `agy acp --login` in Built-in Terminal
								</button>
							</Show>
							<Show when={props.binaryStatus?.found}>
								<button
									type="button"
									disabled={busyLogin()}
									onClick={() => void handleLogin()}
									class="px-2.5 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-[11px] flex items-center gap-1.5"
								>
									<ExternalLink class="w-3.5 h-3.5" />
									{busyLogin() ? "Launching…" : "Try External Login Window"}
								</button>
							</Show>
						</div>
					</div>

					<div class="space-y-1 pt-2 border-t border-[var(--lw-border)] text-[11px] text-[var(--lw-text-muted)]">
						<div class="font-semibold text-[var(--lw-text)]">Troubleshooting Tips</div>
						<ul class="list-disc pl-4 space-y-1">
							<li>
								If you already signed into the desktop Antigravity app, ACP often reuses the
								same Google session automatically once <code>agy</code> is detected.
							</li>
							<li>
								On Windows, if <code>agy</code> resolves to a <code>.cmd</code> shim and PowerShell
								blocks execution, run <code>cmd /c agy acp --login</code> in Terminal.
							</li>
						</ul>
					</div>
				</div>
			</dialog>
		</div>
	);
}
