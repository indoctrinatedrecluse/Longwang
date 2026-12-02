import {
	CheckCircle2,
	CircleDot,
	ExternalLink,
	GitBranch,
	GitCommitHorizontal,
	GitPullRequest,
	Play,
	Plus,
	RefreshCw,
	Rocket,
	Square,
	Tag,
	Archive,
	XCircle,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { GitGhStudioSnapshot } from "../../../shared/studioTypes";
import { hostRpc, onGhRunWatch } from "../../lib/rpcClient";

export interface GitGhStudioPanelProps {
	workspaceRoot: string;
	onToast: (msg: string) => void;
}

export default function GitGhStudioPanel(props: GitGhStudioPanelProps) {
	const [tab, setTab] = createSignal<"graph" | "actions" | "prs">("graph");
	const [snap, setSnap] = createSignal<GitGhStudioSnapshot | null>(null);
	const [loading, setLoading] = createSignal(false);
	const [newBranch, setNewBranch] = createSignal("");
	const [watchingRunId, setWatchingRunId] = createSignal<number | null>(null);
	const [watchLogs, setWatchLogs] = createSignal<string[]>([]);
	const [actionBusy, setActionBusy] = createSignal(false);
	const [newIssueTitle, setNewIssueTitle] = createSignal("");
	const [newIssueBody, setNewIssueBody] = createSignal("");

	async function refresh() {
		if (!props.workspaceRoot) return;
		setLoading(true);
		try {
			setSnap(await hostRpc.studioGitGhSnapshot({ rootPath: props.workspaceRoot }));
		} finally {
			setLoading(false);
		}
	}

	onMount(() => {
		void refresh();
		const unsub = onGhRunWatch((ev) => {
			setWatchLogs((prev) => [...prev.slice(-180), ev.line]);
			if (ev.finished) {
				setWatchingRunId(null);
				void refresh();
			}
		});
		onCleanup(unsub);
	});

	createEffect(() => {
		void props.workspaceRoot;
		void refresh();
	});

	async function runAction(tool: "git" | "gh", args: string[], okMsg?: string) {
		setActionBusy(true);
		try {
			const res = await hostRpc.studioGitGhAction({
				rootPath: props.workspaceRoot,
				tool,
				args,
			});
			props.onToast(res.ok && okMsg ? okMsg : res.output.split("\n")[0]);
			await refresh();
		} finally {
			setActionBusy(false);
		}
	}

	async function toggleWatch(runId: number) {
		if (watchingRunId() === runId) {
			await hostRpc.studioGhWatchStop();
			setWatchingRunId(null);
			setWatchLogs((p) => [...p, "[Stopped gh run watch]"]);
			return;
		}
		setWatchLogs([`[Starting gh run watch ${runId}...]`]);
		const res = await hostRpc.studioGhWatchStart({
			rootPath: props.workspaceRoot,
			runId,
		});
		if (res.started) {
			setWatchingRunId(runId);
			setTab("actions");
		} else {
			props.onToast(res.error ?? "Failed to start gh run watch");
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="min-w-0">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
							Git &amp; GitHub CLI Studio (gh)
						</div>
						<div class="text-[11px] font-mono-code text-[var(--lw-jade)] truncate">
							{snap()?.ghRepoSlug ?? (snap()?.gitAvailable ? "Local Git Repo" : "No Repo")}
						</div>
					</div>
					<div class="flex items-center gap-1">
						<button
							type="button"
							disabled={loading() || actionBusy()}
							onClick={() => void runAction("git", ["pull", "--rebase"], "Pulled remote")}
							class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[10.5px]"
							title="git pull --rebase"
						>
							Pull
						</button>
						<button
							type="button"
							disabled={loading() || actionBusy()}
							onClick={() => void runAction("git", ["push"], "Pushed to remote")}
							class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[10.5px]"
							title="git push"
						>
							Push
						</button>
						<button
							type="button"
							onClick={() => void refresh()}
							class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
							title="Refresh Git & gh"
						>
							<RefreshCw class={`w-3.5 h-3.5 ${loading() ? "animate-spin" : ""}`} />
						</button>
					</div>
				</div>

				<div class="grid grid-cols-3 gap-1 bg-[var(--lw-bg-void)] p-0.5 rounded border border-[var(--lw-border)] text-[10.5px]">
					<button
						type="button"
						onClick={() => setTab("graph")}
						class={`py-1 rounded font-medium ${tab() === "graph" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						Graph ({snap()?.commits.length ?? 0})
					</button>
					<button
						type="button"
						onClick={() => setTab("actions")}
						class={`py-1 rounded font-medium ${tab() === "actions" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						gh Runs ({snap()?.runs.length ?? 0})
					</button>
					<button
						type="button"
						onClick={() => setTab("prs")}
						class={`py-1 rounded font-medium ${tab() === "prs" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						PR / Issues
					</button>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-3">
				<Show when={tab() === "graph"}>
					{/* Branch creator & switcher */}
					<div class="space-y-1.5">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Branches &amp; Stashes
						</div>
						<form
							onSubmit={(e) => {
								e.preventDefault();
								const b = newBranch().trim();
								if (!b) return;
								setNewBranch("");
								void runAction("git", ["checkout", "-b", b], `Switched to ${b}`);
							}}
							class="flex gap-1"
						>
							<input
								type="text"
								value={newBranch()}
								onInput={(e) => setNewBranch(e.currentTarget.value)}
								placeholder="New branch name..."
								class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] font-mono-code"
							/>
							<button
								type="submit"
								class="px-2 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-0.5 text-[11px]"
							>
								<Plus class="w-3 h-3" />
								New
							</button>
						</form>
						<div class="flex flex-wrap gap-1">
							<For each={(snap()?.branches ?? []).filter((b) => !b.remote)}>
								{(b) => (
									<button
										type="button"
										onClick={() =>
											!b.current &&
											void runAction("git", ["checkout", b.name], `Checkout ${b.name}`)
										}
										class={`px-2 py-0.5 rounded border font-mono-code text-[10.5px] flex items-center gap-1 ${
											b.current
												? "border-[var(--lw-jade)] text-[var(--lw-jade)] bg-[color-mix(in_srgb,var(--lw-jade)_14%,transparent)]"
												: "border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
										}`}
									>
										<GitBranch class="w-3 h-3" />
										{b.name}
									</button>
								)}
							</For>
						</div>

						<div class="flex flex-wrap items-center gap-1 pt-1">
							<button
								type="button"
								onClick={() => void runAction("git", ["stash", "push"], "Stashed changes")}
								class="px-2 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[10.5px] flex items-center gap-1"
							>
								<Archive class="w-3 h-3 text-[var(--lw-amber)]" />
								Stash Push
							</button>
							<Show when={(snap()?.stashes.length ?? 0) > 0}>
								<button
									type="button"
									onClick={() => void runAction("git", ["stash", "pop"], "Popped latest stash")}
									class="px-2 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[10.5px]"
								>
									Pop Stash ({snap()?.stashes.length})
								</button>
							</Show>
						</div>
					</div>

					{/* Commit Graph */}
					<div class="space-y-1">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Commit History Graph
						</div>
						<For each={snap()?.commits ?? []}>
							{(c) => (
								<div class="p-2 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] space-y-1">
									<div class="flex items-start gap-2">
										<GitCommitHorizontal class="w-3.5 h-3.5 text-[var(--lw-amber)] shrink-0 mt-0.5" />
										<div class="min-w-0 flex-1">
											<div class="text-[11px] font-medium text-[var(--lw-text)] break-words">
												{c.subject}
											</div>
											<div class="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-mono-code text-[var(--lw-muted)]">
												<span class="text-[var(--lw-jade)]">{c.hash}</span>
												<span>{c.author}</span>
												<span>{c.date}</span>
												<For each={c.refs}>
													{(r) => (
														<span class="px-1 rounded bg-[var(--lw-bg-elevated)] border border-[var(--lw-border)] text-[var(--lw-amber)]">
															{r}
														</span>
													)}
												</For>
											</div>
										</div>
									</div>
								</div>
							)}
						</For>
					</div>
				</Show>

				<Show when={tab() === "actions"}>
					<Show
						when={snap()?.ghPath && snap()?.ghAuthenticated}
						fallback={
							<div class="p-3 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1.5 text-[11px] text-[var(--lw-muted)]">
								<div class="font-semibold text-[var(--lw-amber)]">
									{snap()?.ghPath ? "gh CLI Not Authenticated" : "gh CLI Not Found"}
								</div>
								<p>
									{snap()?.ghPath
										? "Run `gh auth login` in ConPTY terminal to enable Actions runs, `gh run watch`, PRs, and Releases."
										: "Install GitHub CLI (`winget install GitHub.cli`) and authenticate to stream live CI workflows."}
								</p>
							</div>
						}
					>
						<Show when={watchLogs().length > 0 || watchingRunId() !== null}>
							<div class="p-2 rounded border border-[var(--lw-jade)]/50 bg-[var(--lw-bg-void)] space-y-1.5">
								<div class="flex items-center justify-between text-[10.5px]">
									<span class="font-semibold text-[var(--lw-jade)]">
										Live gh run watch {watchingRunId() ? `#${watchingRunId()}` : "(Finished)"}
									</span>
									<Show when={watchingRunId() !== null}>
										<button
											type="button"
											onClick={() => void toggleWatch(watchingRunId()!)}
											class="px-1.5 py-0.5 rounded border border-rose-500/40 text-rose-400 flex items-center gap-1"
										>
											<Square class="w-2.5 h-2.5" />
											Stop
										</button>
									</Show>
								</div>
								<pre class="max-h-36 overflow-y-auto lw-scroll text-[10px] font-mono-code whitespace-pre-wrap break-words text-[var(--lw-text)]">
									{watchLogs().join("\n")}
								</pre>
							</div>
						</Show>

						<div class="space-y-1.5">
							<For each={snap()?.runs ?? []}>
								{(run) => {
									const isWatching = () => watchingRunId() === run.databaseId;
									const isOk = () => run.conclusion === "success";
									const isFail = () => run.conclusion === "failure";
									return (
										<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1">
											<div class="flex items-start justify-between gap-2">
												<div class="min-w-0">
													<div class="flex items-center gap-1.5">
														{isOk() ? (
															<CheckCircle2 class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
														) : isFail() ? (
															<XCircle class="w-3.5 h-3.5 text-rose-400 shrink-0" />
														) : (
															<CircleDot class="w-3.5 h-3.5 text-[var(--lw-amber)] shrink-0 animate-pulse" />
														)}
														<span class="font-medium truncate">{run.displayTitle}</span>
													</div>
													<div class="text-[10px] font-mono-code text-[var(--lw-muted)] mt-0.5">
														{run.workflowName} · {run.headBranch} · {run.status}/{run.conclusion || "running"}
													</div>
												</div>
												<div class="flex items-center gap-1 shrink-0">
													<button
														type="button"
														onClick={() => void toggleWatch(run.databaseId)}
														class={`px-2 py-0.5 rounded border text-[10px] font-mono-code flex items-center gap-1 ${
															isWatching()
																? "border-rose-400 text-rose-400"
																: "border-[var(--lw-jade)]/50 text-[var(--lw-jade)]"
														}`}
														title="Stream live gh run watch"
													>
														<Play class="w-2.5 h-2.5" />
														{isWatching() ? "Stop" : "Watch"}
													</button>
													<button
														type="button"
														onClick={() =>
															void hostRpc.updaterOpenExternal({ url: run.url })
														}
														class="p-1 rounded border border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
														title="Open Run in Browser"
													>
														<ExternalLink class="w-3 h-3" />
													</button>
												</div>
											</div>
										</div>
									);
								}}
							</For>
						</div>
					</Show>
				</Show>

				<Show when={tab() === "prs"}>
					<div class="space-y-3">
						<div class="space-y-1">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
								Pull Requests ({snap()?.prs.length ?? 0})
							</div>
							<For each={snap()?.prs ?? []}>
								{(pr) => (
									<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1">
										<div class="flex items-start justify-between gap-2">
											<div class="min-w-0">
												<div class="flex items-center gap-1.5 font-medium">
													<GitPullRequest class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
													<span class="truncate">#{pr.number} {pr.title}</span>
												</div>
												<div class="text-[10px] font-mono-code text-[var(--lw-muted)]">
													{pr.headRefName} · @{pr.author} · {pr.state}
												</div>
											</div>
											<div class="flex items-center gap-1 shrink-0">
												<button
													type="button"
													onClick={() =>
														void runAction("gh", ["pr", "checkout", String(pr.number)], `Checked out PR #${pr.number}`)
													}
													class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[10px]"
												>
													Checkout
												</button>
												<button
													type="button"
													onClick={() => void hostRpc.updaterOpenExternal({ url: pr.url })}
													class="p-1 rounded border border-[var(--lw-border)] text-[var(--lw-muted)]"
												>
													<ExternalLink class="w-3 h-3" />
												</button>
											</div>
										</div>
									</div>
								)}
							</For>
						</div>

						<div class="space-y-1.5">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
								Issues &amp; Create Issue ({snap()?.issues.length ?? 0})
							</div>
							<Show when={snap()?.ghAuthenticated}>
								<form
									onSubmit={(e) => {
										e.preventDefault();
										const t = newIssueTitle().trim();
										if (!t) return;
										const b = newIssueBody().trim() || "Created via Longwang Git & gh Studio";
										setNewIssueTitle("");
										setNewIssueBody("");
										void runAction("gh", ["issue", "create", "--title", t, "--body", b], "Created GitHub Issue");
									}}
									class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1"
								>
									<input
										type="text"
										value={newIssueTitle()}
										onInput={(e) => setNewIssueTitle(e.currentTarget.value)}
										placeholder="New issue title..."
										class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[11px]"
									/>
									<div class="flex gap-1">
										<input
											type="text"
											value={newIssueBody()}
											onInput={(e) => setNewIssueBody(e.currentTarget.value)}
											placeholder="Details (optional)..."
											class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[11px]"
										/>
										<button
											type="submit"
											class="px-2 py-1 rounded bg-[var(--lw-amber)] text-[#120b02] font-semibold text-[11px]"
										>
											Create
										</button>
									</div>
								</form>
							</Show>
							<For each={snap()?.issues ?? []}>
								{(iss) => (
									<button
										type="button"
										onClick={() => void hostRpc.updaterOpenExternal({ url: iss.url })}
										class="w-full text-left p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] hover:border-[var(--lw-jade)] flex items-center justify-between gap-2"
									>
										<span class="truncate">#{iss.number} {iss.title}</span>
										<ExternalLink class="w-3 h-3 shrink-0 text-[var(--lw-muted)]" />
									</button>
								)}
							</For>
						</div>

						<div class="space-y-1">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold flex items-center gap-1">
								<Rocket class="w-3 h-3 text-[var(--lw-amber)]" />
								<span>Releases ({snap()?.releases.length ?? 0})</span>
							</div>
							<For each={snap()?.releases ?? []}>
								{(rel) => (
									<button
										type="button"
										onClick={() => void hostRpc.updaterOpenExternal({ url: rel.url })}
										class="w-full text-left px-2 py-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] hover:border-[var(--lw-amber)] flex items-center justify-between gap-2 font-mono-code text-[11px]"
									>
										<span class="flex items-center gap-1.5 text-[var(--lw-amber)]">
											<Tag class="w-3 h-3" />
											{rel.tagName}
										</span>
										<span class="truncate text-[var(--lw-muted)]">{rel.name}</span>
									</button>
								)}
							</For>
						</div>
					</div>
				</Show>
			</div>
		</div>
	);
}
