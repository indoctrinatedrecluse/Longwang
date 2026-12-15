import { Cpu, GitPullRequest, History, PackageCheck, RefreshCw, RotateCcw } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import { hostRpc } from "../../lib/rpcClient";

export interface HistoryAuditCommunityPanelProps {
	workspaceRoot: string;
	activeFile: string | null;
	onApplyActiveText: (text: string) => void;
	onToast: (msg: string) => void;
}

export default function HistoryAuditCommunityPanel(props: HistoryAuditCommunityPanelProps) {
	const [tab, setTab] = createSignal<"history" | "deps" | "gh" | "lsp">("history");
	const [revisions, setRevisions] = createSignal<Awaited<ReturnType<typeof hostRpc.studioFileHistoryList>>["revisions"]>([]);
	const [deps, setDeps] = createSignal<Awaited<ReturnType<typeof hostRpc.studioDepsAudit>>["ecosystems"]>([]);
	const [ghData, setGhData] = createSignal<Awaited<ReturnType<typeof hostRpc.studioGhCommunitySnapshot>> | null>(null);
	const [lspServers, setLspServers] = createSignal<Awaited<ReturnType<typeof hostRpc.studioLspServers>>["servers"]>([]);

	async function loadRevisions() {
		if (!props.activeFile) {
			setRevisions([]);
			return;
		}
		const res = await hostRpc.studioFileHistoryList({ filePath: props.activeFile });
		setRevisions(res.revisions);
	}

	async function loadDeps() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioDepsAudit({ rootPath: props.workspaceRoot });
		setDeps(res.ecosystems);
	}

	async function loadGh() {
		if (!props.workspaceRoot) return;
		setGhData(await hostRpc.studioGhCommunitySnapshot({ rootPath: props.workspaceRoot }));
	}

	async function loadLsp() {
		const res = await hostRpc.studioLspServers();
		setLspServers(res.servers);
	}

	onMount(() => void loadRevisions());
	createEffect(() => {
		void props.activeFile;
		if (tab() === "history") void loadRevisions();
	});

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="px-3 py-2 border-b border-[var(--lw-border)] flex items-center justify-between gap-2 shrink-0">
				<div class="flex items-center gap-1.5">
					<History class="w-4 h-4 text-[var(--lw-jade)]" />
					<span class="text-xs font-semibold">Timeline, Audit, GitHub &amp; LSP</span>
				</div>
			</div>

			<div class="px-2 py-1.5 border-b border-[var(--lw-border)]/70 flex flex-wrap gap-1 text-[10px] shrink-0">
				<For
					each={[
						["history", "Local History"],
						["deps", "Deps Audit"],
						["gh", "GH PR/Issues"],
						["lsp", "LSP Bridges"],
					] as const}
				>
					{([id, label]) => (
						<button
							type="button"
							onClick={() => {
								setTab(id);
								if (id === "history") void loadRevisions();
								if (id === "deps") void loadDeps();
								if (id === "gh") void loadGh();
								if (id === "lsp") void loadLsp();
							}}
							class={`px-2 py-0.5 rounded border ${
								tab() === id
									? "border-[var(--lw-jade)] bg-[var(--lw-jade)]/15 text-[var(--lw-jade)] font-semibold"
									: "border-[var(--lw-border)] text-[var(--lw-muted)]"
							}`}
						>
							{label}
						</button>
					)}
				</For>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2 text-xs">
				<Show when={tab() === "history"}>
					<div class="space-y-1.5">
						<div class="text-[10.5px] text-[var(--lw-muted)]">
							Per-save SQLite revisions for {props.activeFile ? props.activeFile.split(/[/\\]/).pop() : "active file"} ({revisions().length})
						</div>
						<Show
							when={revisions().length > 0}
							fallback={<div class="text-[11px] text-[var(--lw-muted)]">Save the current file (`Ctrl+S`) to record a local timeline snapshot.</div>}
						>
							<For each={revisions()}>
								{(rev) => (
									<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-2 text-[11px]">
										<div class="min-w-0">
											<div class="font-mono-code text-[var(--lw-jade)]">
												{new Date(rev.createdAt).toLocaleString()}
											</div>
											<div class="text-[10px] text-[var(--lw-muted)]">{rev.byteLength} bytes</div>
										</div>
										<button
											type="button"
											onClick={() => {
												props.onApplyActiveText(rev.content);
												props.onToast("Restored file revision into editor");
											}}
											class="px-2 py-1 rounded lw-btn-amber text-[10.5px] flex items-center gap-1 shrink-0"
										>
											<RotateCcw class="w-3 h-3" />
											Restore
										</button>
									</div>
								)}
							</For>
						</Show>
					</div>
				</Show>

				<Show when={tab() === "deps"}>
					<div class="space-y-2">
						<button type="button" onClick={() => void loadDeps()} class="w-full py-1 px-2 rounded lw-btn-theme text-[11px] flex items-center justify-center gap-1">
							<RefreshCw class="w-3 h-3" />
							Scan Workspace Manifests
						</button>
						<For each={deps()}>
							{(eco) => (
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1">
									<div class="flex items-center justify-between font-semibold text-[var(--lw-amber)]">
										<span class="flex items-center gap-1">
											<PackageCheck class="w-3.5 h-3.5" />
											{eco.manifestFile}
										</span>
										<span class="text-[10px] text-[var(--lw-jade)]">{eco.auditSummary}</span>
									</div>
									<div class="max-h-36 overflow-y-auto lw-scroll space-y-0.5 font-mono-code text-[10.5px]">
										<For each={eco.dependencies}>
											{(d) => (
												<div class="flex justify-between">
													<span>{d.name}</span>
													<span class="text-[var(--lw-muted)]">{d.version}</span>
												</div>
											)}
										</For>
									</div>
								</div>
							)}
						</For>
					</div>
				</Show>

				<Show when={tab() === "gh"}>
					<div class="space-y-2">
						<button type="button" onClick={() => void loadGh()} class="w-full py-1 px-2 rounded lw-btn-theme text-[11px] flex items-center justify-center gap-1">
							<GitPullRequest class="w-3 h-3 text-[var(--lw-jade)]" />
							Refresh PRs, Issues &amp; Gists
						</button>
						<Show when={ghData()}>
							{(gh) => (
								<div class="space-y-2">
									<Show when={gh().error}>
										<div class="text-rose-400 text-[11px]">{gh().error}</div>
									</Show>
									<div class="text-[10px] uppercase text-[var(--lw-amber)] font-semibold">Pull Requests ({gh().prs.length})</div>
									<For each={gh().prs}>
										{(pr) => (
											<div class="p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]">
												<span class="text-[var(--lw-jade)] font-mono-code mr-1">#{pr.number}</span>
												<span>{pr.title}</span>
											</div>
										)}
									</For>
									<div class="text-[10px] uppercase text-[var(--lw-amber)] font-semibold">Issues ({gh().issues.length})</div>
									<For each={gh().issues}>
										{(iss) => (
											<div class="p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]">
												<span class="text-[var(--lw-amber)] font-mono-code mr-1">#{iss.number}</span>
												<span>{iss.title}</span>
											</div>
										)}
									</For>
								</div>
							)}
						</Show>
					</div>
				</Show>

				<Show when={tab() === "lsp"}>
					<div class="space-y-1.5">
						<div class="text-[10.5px] text-[var(--lw-muted)]">
							Auto-detected Language Servers (`clangd` + Universal Polyglot LSP Bridge)
						</div>
						<For each={lspServers()}>
							{(srv) => (
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-2 text-[11px] font-mono-code">
									<span class="flex items-center gap-1.5">
										<Cpu class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
										<span>{srv.languageId} ({srv.command})</span>
									</span>
									<span class={srv.executablePath ? "text-emerald-400" : "text-[var(--lw-muted)]"}>
										{srv.executablePath ? "Ready" : "Not Found"}
									</span>
								</div>
							)}
						</For>
					</div>
				</Show>
			</div>
		</div>
	);
}
