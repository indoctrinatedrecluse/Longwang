import {
	Archive,
	CheckCircle2,
	ChevronDown,
	ChevronRight,
	FileEdit,
	FolderOpen,
	ShieldAlert,
	Sparkles,
	Terminal,
	Trash2,
	Wrench,
	XCircle,
} from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import type {
	AiChatMessage,
	AiPendingApproval,
	AiToolCallRecord,
	AiWriteRecord,
	WorkspaceArchivedChat,
} from "../../shared/aiTypes";
import MarkdownView from "./MarkdownView";

export function AssistantMessageBubble(props: {
	message: AiChatMessage;
	isLiveStreaming?: boolean;
	liveToolCalls?: AiToolCallRecord[];
	onInsertCode?: (code: string) => void;
	onApplyDiff?: (code: string) => void;
	onInspectWriteDiff?: (write: AiWriteRecord) => void;
	onReviewAllWrites?: (writes: AiWriteRecord[]) => void;
}) {
	const [reasoningOpen, setReasoningOpen] = createSignal<boolean>(Boolean(props.isLiveStreaming));
	// Requirement: Write & Command Call Summary MUST be minimized by default at the end of a query run.
	const [summaryOpen, setSummaryOpen] = createSignal<boolean>(false);

	const effectiveTools = () =>
		props.isLiveStreaming && props.liveToolCalls && props.liveToolCalls.length > 0
			? props.liveToolCalls
			: (props.message.toolCalls ?? []);

	const writes = () => props.message.writes ?? [];
	const commands = () => props.message.commands ?? [];
	const hasSummary = () => !props.message.pending && (writes().length > 0 || commands().length > 0);

	return (
		<div class="lw-ai-bubble-assistant rounded-[var(--lw-radius)] p-3 space-y-2.5 text-xs">
			<div class="flex items-center justify-between gap-2 text-[10px] text-[var(--lw-text-muted)]">
				<span class="font-semibold text-[var(--lw-amber)] flex items-center gap-1">
					<Sparkles class="w-3 h-3 text-[var(--lw-jade)]" />
					{props.message.providerId === "antigravity"
						? "Antigravity ACP"
						: props.message.model || "Longwang Oracle"}
				</span>
				<span>
					~{Math.max(1, Math.round(((props.message.content?.length ?? 0) + (props.message.reasoning?.length ?? 0)) / 4))} tok · {new Date(props.message.createdAt).toLocaleTimeString()}
				</span>
			</div>

			<Show when={(props.message.reasoning ?? "").trim().length > 0}>
				<div class="lw-ai-reasoning-card rounded-[var(--lw-radius)] overflow-hidden">
					<button
						type="button"
						onClick={() => setReasoningOpen((v) => !v)}
						class="w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--lw-jade)] hover:bg-white/5 cursor-pointer"
					>
						<span class="flex items-center gap-1.5">
							{reasoningOpen() ? (
								<ChevronDown class="w-3.5 h-3.5" />
							) : (
								<ChevronRight class="w-3.5 h-3.5" />
							)}
							<span>
								{props.isLiveStreaming ? "Reasoning (streaming…)" : "Reasoning Process"}
							</span>
						</span>
						<span class="text-[10px] text-[var(--lw-text-muted)]">
							{reasoningOpen() ? "Minimize" : `${props.message.reasoning!.length} chars`}
						</span>
					</button>
					<Show when={reasoningOpen()}>
						<div class="px-2.5 pb-2 pt-1 border-t border-[var(--lw-border)]/50 text-[11px] text-[var(--lw-text-muted)] whitespace-pre-wrap font-mono-code max-h-52 overflow-y-auto">
							{props.message.reasoning}
						</div>
					</Show>
				</div>
			</Show>

			<Show when={effectiveTools().length > 0}>
				<div class="flex flex-wrap gap-1.5">
					<For each={effectiveTools()}>
						{(tc) => (
							<div
								title={`${tc.name}: ${tc.argsPreview}${tc.resultPreview ? ` -> ${tc.resultPreview}` : ""}`}
								class="px-2 py-0.5 rounded-[var(--lw-radius)] border text-[10px] flex items-center gap-1 bg-[var(--lw-bg-void)]/75"
								classList={{
									"border-[var(--lw-amber)]/60 text-[var(--lw-amber)]":
										tc.status === "running" || tc.status === "awaiting-approval",
									"border-[var(--lw-jade)]/50 text-[var(--lw-jade)]": tc.status === "done",
									"border-[var(--lw-cinnabar)]/60 text-[var(--lw-cinnabar)]":
										tc.status === "denied" || tc.status === "error",
								}}
							>
								<Wrench class="w-2.5 h-2.5" />
								<span class="font-semibold">{tc.name}</span>
								<span class="opacity-75">[{tc.status}]</span>
							</div>
						)}
					</For>
				</div>
			</Show>

			<Show when={(props.message.content ?? "").trim().length > 0}>
				<MarkdownView
					markdown={props.message.content}
					onInsertCode={props.onInsertCode}
					onApplyDiff={props.onApplyDiff}
				/>
			</Show>

			<Show when={hasSummary()}>
				<div class="lw-ai-summary-card rounded-[var(--lw-radius)] overflow-hidden mt-2">
					<div class="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--lw-amber)] hover:bg-white/5">
						<button
							type="button"
							onClick={() => setSummaryOpen((v) => !v)}
							class="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
						>
							<span class="flex items-center gap-1.5 truncate">
								{summaryOpen() ? (
									<ChevronDown class="w-3.5 h-3.5 shrink-0" />
								) : (
									<ChevronRight class="w-3.5 h-3.5 shrink-0" />
								)}
								<span class="truncate">Write &amp; Command Summary</span>
							</span>
							<span class="text-[10px] text-[var(--lw-text-muted)] shrink-0">
								{writes().length} write(s) · {commands().length} cmd(s)
							</span>
						</button>
						<Show when={writes().length > 0 && props.onReviewAllWrites}>
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									props.onReviewAllWrites?.(writes());
								}}
								title="Open file-by-file diff review of all writes in the editor canvas"
								class="px-2 py-0.5 rounded bg-[var(--lw-jade)]/20 border border-[var(--lw-jade)]/60 text-[var(--lw-jade)] hover:bg-[var(--lw-jade)]/30 text-[10px] font-semibold shrink-0"
							>
								Review
							</button>
						</Show>
					</div>

					<Show when={summaryOpen()}>
						<div class="px-2.5 pb-2.5 pt-1.5 border-t border-[var(--lw-border)]/60 space-y-2 text-[11px]">
							<Show when={writes().length > 0}>
								<div class="space-y-1">
									<div class="flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--lw-jade)] font-semibold">
										<span>File Writes ({writes().length})</span>
										<Show when={props.onReviewAllWrites}>
											<button
												type="button"
												onClick={() => props.onReviewAllWrites?.(writes())}
												class="text-[var(--lw-amber)] hover:underline lowercase font-normal"
											>
												review all in editor →
											</button>
										</Show>
									</div>
									<For each={writes()}>
										{(w) => (
											<button
												type="button"
												onClick={() => props.onInspectWriteDiff?.(w)}
												title="Click to inspect diff in editor canvas"
												class="w-full px-2 py-1 rounded bg-[var(--lw-bg-void)]/75 border border-[var(--lw-border)] hover:border-[var(--lw-jade)] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
											>
												<span class="flex items-center gap-1.5 font-mono-code truncate">
													<FileEdit class="w-3 h-3 text-[var(--lw-jade)] shrink-0" />
													<span class="truncate">{w.filePath}</span>
												</span>
												<span class="flex items-center gap-1 shrink-0">
													<span class="text-[9.5px] px-1.5 py-0.2 rounded bg-[var(--lw-amber)]/15 text-[var(--lw-amber)]">
														Diff
													</span>
													<span class="text-[10px] px-1.5 py-0.2 rounded bg-[var(--lw-jade)]/15 text-[var(--lw-jade)]">
														{w.action}
													</span>
												</span>
											</button>
										)}
									</For>
								</div>
							</Show>

							<Show when={commands().length > 0}>
								<div class="space-y-1">
									<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
										Command Executions ({commands().length})
									</div>
									<For each={commands()}>
										{(cmd) => (
											<div class="p-2 rounded bg-[var(--lw-bg-void)]/80 border border-[var(--lw-border)] space-y-1">
												<div class="flex items-center justify-between gap-2 font-mono-code">
													<span class="flex items-center gap-1.5 truncate">
														<Terminal class="w-3 h-3 text-[var(--lw-amber)] shrink-0" />
														<span class="truncate">{cmd.command}</span>
													</span>
													<span
														class="text-[10px] px-1.5 py-0.2 rounded shrink-0"
														classList={{
															"bg-[var(--lw-jade)]/20 text-[var(--lw-jade)]":
																cmd.approved && cmd.exitCode === 0,
															"bg-[var(--lw-cinnabar)]/20 text-[var(--lw-cinnabar)]":
																!cmd.approved || cmd.exitCode !== 0,
														}}
													>
														{cmd.approved ? `exit ${cmd.exitCode}` : "denied"}
													</span>
												</div>
												<Show when={cmd.output.trim().length > 0}>
													<pre class="text-[10px] text-[var(--lw-text-muted)] font-mono-code whitespace-pre-wrap max-h-28 overflow-y-auto">
														{cmd.output}
													</pre>
												</Show>
											</div>
										)}
									</For>
								</div>
							</Show>
						</div>
					</Show>
				</div>
			</Show>
		</div>
	);
}

export function PendingApprovalBanner(props: {
	approval: AiPendingApproval;
	onDecide: (approvalId: string, approved: boolean) => void;
}) {
	return (
		<div class="lw-ai-approval-card rounded-[var(--lw-radius)] p-2.5 space-y-2 text-xs">
			<div class="flex items-start justify-between gap-2">
				<div class="flex items-center gap-1.5 font-semibold text-[var(--lw-amber)]">
					<ShieldAlert class="w-4 h-4 shrink-0" />
					<span>{props.approval.description}</span>
				</div>
				<span class="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/30 text-[var(--lw-text)]">
					{props.approval.kind}
				</span>
			</div>
			<div class="px-2 py-1.5 rounded bg-[var(--lw-bg-void)]/85 border border-[var(--lw-border)] font-mono-code text-[11px] break-all">
				{props.approval.detail}
			</div>
			<div class="flex items-center justify-end gap-2">
				<button
					type="button"
					onClick={() => props.onDecide(props.approval.approvalId, false)}
					class="px-2.5 py-1 rounded-[var(--lw-radius)] border border-[var(--lw-cinnabar)]/60 text-[var(--lw-cinnabar)] hover:bg-[var(--lw-cinnabar)]/15 flex items-center gap-1 text-[11px]"
				>
					<XCircle class="w-3.5 h-3.5" />
					Deny
				</button>
				<button
					type="button"
					onClick={() => props.onDecide(props.approval.approvalId, true)}
					class="px-2.5 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-jade)]/20 border border-[var(--lw-jade)] text-[var(--lw-jade)] hover:bg-[var(--lw-jade)]/30 flex items-center gap-1 text-[11px] font-semibold"
				>
					<CheckCircle2 class="w-3.5 h-3.5" />
					Allow Once
				</button>
			</div>
		</div>
	);
}

export function ArchivedHistoryDrawer(props: {
	storageDir: string;
	chats: WorkspaceArchivedChat[];
	onOpenChat: (threadId: string) => void;
	onDeleteChat: (threadId: string) => void;
	onClose: () => void;
}) {
	return (
		<div class="flex-1 min-h-0 flex flex-col bg-[var(--lw-bg-panel)]">
			<div class="px-3 py-2 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)]/75 flex items-center justify-between gap-2">
				<div class="min-w-0">
					<div class="text-xs font-semibold text-[var(--lw-amber)] flex items-center gap-1.5">
						<Archive class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
						<span>Workspace Chat History</span>
					</div>
					<div
						title={props.storageDir}
						class="text-[10px] font-mono-code text-[var(--lw-text-muted)] truncate"
					>
						{props.storageDir}
					</div>
				</div>
				<button
					type="button"
					onClick={props.onClose}
					class="px-2 py-0.5 rounded text-[10px] lw-btn-theme shrink-0"
				>
					Back
				</button>
			</div>

			<div class="flex-1 min-h-0 overflow-y-auto lw-scroll p-2.5 space-y-2">
				<Show when={props.chats.length === 0}>
					<div class="p-3 rounded-[var(--lw-radius)] border border-dashed border-[var(--lw-border)] text-[11px] text-[var(--lw-text-muted)]">
						No archived chats found in this workspace folder yet. Starting a new chat automatically archives the active session here.
					</div>
				</Show>

				<For each={props.chats}>
					{(chat) => (
						<div class="p-2.5 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)]/80 space-y-1.5">
							<div class="flex items-start justify-between gap-2">
								<div class="min-w-0">
									<div class="text-xs font-semibold text-[var(--lw-text)] truncate">
										{chat.title}
									</div>
									<div class="text-[10px] text-[var(--lw-text-muted)] flex flex-wrap items-center gap-1.5 mt-0.5">
										<span class="font-mono-code text-[var(--lw-jade)]">{chat.model}</span>
										<span>· {chat.messageCount} msgs</span>
										<span>· {Math.max(1, Math.round(chat.charCount / 1024))} KB</span>
										<Show when={chat.truncated}>
											<span class="px-1 rounded bg-amber-500/20 text-amber-300">
												50% trimmed
											</span>
										</Show>
									</div>
								</div>
								<span class="text-[10px] text-[var(--lw-text-muted)] shrink-0">
									{new Date(chat.updatedAt).toLocaleDateString()}
								</span>
							</div>

							<Show when={chat.preview}>
								<div class="text-[11px] text-[var(--lw-text-muted)] line-clamp-2">
									{chat.preview}
								</div>
							</Show>

							<div class="flex items-center justify-end gap-1.5 pt-1">
								<button
									type="button"
									onClick={() => props.onDeleteChat(chat.threadId)}
									class="px-2 py-1 rounded-[var(--lw-radius)] border border-[var(--lw-cinnabar)]/40 text-[var(--lw-cinnabar)] hover:bg-[var(--lw-cinnabar)]/15 text-[10px] flex items-center gap-1"
								>
									<Trash2 class="w-3 h-3" />
									Remove
								</button>
								<button
									type="button"
									onClick={() => props.onOpenChat(chat.threadId)}
									class="px-2.5 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-jade)]/20 border border-[var(--lw-jade)]/60 text-[var(--lw-jade)] hover:bg-[var(--lw-jade)]/30 text-[10px] font-semibold flex items-center gap-1"
								>
									<FolderOpen class="w-3 h-3" />
									Open Chat
								</button>
							</div>
						</div>
					)}
				</For>
			</div>
		</div>
	);
}
