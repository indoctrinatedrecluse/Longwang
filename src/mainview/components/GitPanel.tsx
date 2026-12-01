import {
	Check,
	GitBranch,
	GitCommitHorizontal,
	GitCompare,
	Minus,
	Plus,
	RefreshCw,
} from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import type { GitRepoSummary } from "../../shared/ideTypes";

export interface GitPanelProps {
	workspaceRoot: string;
	summary: GitRepoSummary | null;
	onRefresh: () => Promise<void>;
	onStage: (relPath: string) => Promise<void>;
	onUnstage: (relPath: string) => Promise<void>;
	onCommit: (message: string) => Promise<void>;
	onOpenFile: (absPath: string) => void;
	onDiffFile: (relPath: string) => void;
}

export default function GitPanel(props: GitPanelProps) {
	const [commitMsg, setCommitMsg] = createSignal("");
	const [committing, setCommitting] = createSignal(false);

	async function handleCommit(e: Event) {
		e.preventDefault();
		if (!commitMsg().trim()) return;
		setCommitting(true);
		try {
			await props.onCommit(commitMsg().trim());
			setCommitMsg("");
		} finally {
			setCommitting(false);
		}
	}

	const toAbs = (rel: string) => `${props.workspaceRoot}/${rel}`;

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2">
				<div class="flex items-center justify-between">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
							East Sea Git SCM · UI Extension
						</div>
						<div class="text-xs font-mono-code text-[var(--lw-jade)] flex items-center gap-1.5 mt-0.5">
							<GitBranch class="w-3.5 h-3.5" />
							<span>{props.summary?.isRepo ? props.summary.branch : "No Git Repo"}</span>
							<Show when={props.summary?.ahead || props.summary?.behind}>
								<span class="text-[10px] text-[var(--lw-muted)]">
									(↑{props.summary?.ahead ?? 0} ↓{props.summary?.behind ?? 0})
								</span>
							</Show>
						</div>
					</div>
					<button
						type="button"
						title="Refresh Git Status"
						onClick={() => void props.onRefresh()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>

				<Show when={props.summary?.isRepo}>
					<form onSubmit={handleCommit} class="space-y-1.5">
						<input
							type="text"
							value={commitMsg()}
							onInput={(e) => setCommitMsg(e.currentTarget.value)}
							placeholder="Commit message..."
							aria-label="Git commit message"
							class="w-full px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
						/>
						<button
							type="submit"
							disabled={committing() || !commitMsg().trim()}
							class="w-full py-1 px-2 rounded bg-[var(--lw-jade)] text-[#041014] text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
						>
							<Check class="w-3.5 h-3.5" />
							{committing() ? "Committing..." : "Commit Staged"}
						</button>
					</form>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-3 text-xs">
				<Show
					when={props.summary?.isRepo}
					fallback={
						<div class="p-3 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-muted)] text-[11px]">
							{props.summary?.error || "Open a folder with a .git repository to manage changes."}
						</div>
					}
				>
					<div class="space-y-1">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Changed Files ({props.summary?.files.length ?? 0})
						</div>
						<Show
							when={(props.summary?.files.length ?? 0) > 0}
							fallback={
								<div class="text-[11px] text-[var(--lw-muted)] px-1">
									Working tree clean.
								</div>
							}
						>
							<For each={props.summary?.files ?? []}>
								{(f) => (
									<div class="flex items-center justify-between gap-1 px-2 py-1 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] hover:border-[var(--lw-jade)]/50">
										<button
											type="button"
											onClick={() => props.onOpenFile(toAbs(f.path))}
											class="flex-1 min-w-0 text-left truncate font-mono-code text-[11px]"
											title={f.path}
										>
											<span
												class={
													f.staged
														? "text-[var(--lw-jade)] mr-1.5"
														: f.untracked
															? "text-[var(--lw-amber)] mr-1.5"
															: "text-rose-400 mr-1.5"
												}
											>
												{f.untracked ? "U" : `${f.indexStatus}${f.worktreeStatus}`.trim()}
											</span>
											<span>{f.path}</span>
										</button>
										<div class="flex items-center gap-0.5 shrink-0">
											<button
												type="button"
												title="Diff vs HEAD"
												onClick={() => props.onDiffFile(toAbs(f.path))}
												class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
											>
												<GitCompare class="w-3 h-3" />
											</button>
											<Show when={f.staged}>
												<button
													type="button"
													title="Unstage"
													onClick={() => void props.onUnstage(f.path)}
													class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]"
												>
													<Minus class="w-3 h-3" />
												</button>
											</Show>
											<Show when={f.unstaged || f.untracked}>
												<button
													type="button"
													title="Stage"
													onClick={() => void props.onStage(f.path)}
													class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]"
												>
													<Plus class="w-3 h-3" />
												</button>
											</Show>
										</div>
									</div>
								)}
							</For>
						</Show>
					</div>

					<div class="space-y-1 pt-2 border-t border-[var(--lw-border)]">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold flex items-center gap-1">
							<GitCommitHorizontal class="w-3 h-3" />
							Recent Commits
						</div>
						<For each={props.summary?.recentCommits ?? []}>
							{(c) => (
								<div class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]/50 space-y-0.5">
									<div class="flex items-center justify-between text-[10px] font-mono-code">
										<span class="text-[var(--lw-amber)]">{c.hash}</span>
										<span class="text-[var(--lw-muted)]">{c.date}</span>
									</div>
									<div class="text-[11px] truncate text-[var(--lw-text)]">
										{c.subject}
									</div>
								</div>
							)}
						</For>
					</div>
				</Show>
			</div>
		</div>
	);
}
