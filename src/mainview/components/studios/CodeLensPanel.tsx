import { Radar, RefreshCw } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type {
	FileComplexityMetrics,
	GitBlameLineInfo,
	TodoRadarItem,
} from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface CodeLensPanelProps {
	workspaceRoot: string;
	activeFile: string | null;
	activeText: string;
	onOpenFile: (path: string, line?: number, col?: number) => void;
}

export default function CodeLensPanel(props: CodeLensPanelProps) {
	const [tab, setTab] = createSignal<"radar" | "blame" | "metrics">("radar");
	const [todos, setTodos] = createSignal<TodoRadarItem[]>([]);
	const [tagFilter, setTagFilter] = createSignal("ALL");
	const [blameLines, setBlameLines] = createSignal<GitBlameLineInfo[]>([]);
	const [blameAuthors, setBlameAuthors] = createSignal<Record<string, number>>({});
	const [blameError, setBlameError] = createSignal("");
	const [metrics, setMetrics] = createSignal<FileComplexityMetrics | null>(null);

	async function scanRadar() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioTodoRadar({ rootPath: props.workspaceRoot });
		setTodos(res.items);
	}

	async function refreshActiveLens() {
		if (props.activeText) {
			setMetrics(await hostRpc.studioFileMetrics({ source: props.activeText }));
		} else {
			setMetrics(null);
		}
		if (props.activeFile && props.workspaceRoot) {
			const res = await hostRpc.studioBlameFile({
				filePath: props.activeFile,
				rootPath: props.workspaceRoot,
			});
			setBlameLines(res.lines);
			setBlameAuthors(res.authors);
			setBlameError(res.error ?? "");
		}
	}

	onMount(() => {
		void scanRadar();
		void refreshActiveLens();
	});

	createEffect(() => {
		void props.workspaceRoot;
		void scanRadar();
	});

	createEffect(() => {
		void props.activeFile;
		void props.activeText;
		void refreshActiveLens();
	});

	const filteredTodos = () =>
		tagFilter() === "ALL"
			? todos()
			: todos().filter((t) => t.tag === tagFilter());

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Radar class="w-3.5 h-3.5" />
							Git Blame &amp; TODO Radar
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Per-Line Attribution · Markers · File Complexity
						</div>
					</div>
					<button
						type="button"
						onClick={() => {
							void scanRadar();
							void refreshActiveLens();
						}}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Rescan Radar & Blame"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>

				<div class="grid grid-cols-3 gap-1 bg-[var(--lw-bg-void)] p-0.5 rounded border border-[var(--lw-border)] text-[10.5px]">
					<button
						type="button"
						onClick={() => setTab("radar")}
						class={`py-1 rounded font-medium ${tab() === "radar" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						Radar ({todos().length})
					</button>
					<button
						type="button"
						onClick={() => setTab("blame")}
						class={`py-1 rounded font-medium ${tab() === "blame" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						Blame
					</button>
					<button
						type="button"
						onClick={() => setTab("metrics")}
						class={`py-1 rounded font-medium ${tab() === "metrics" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						Metrics
					</button>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2">
				<Show when={tab() === "radar"}>
					<div class="flex flex-wrap gap-1">
						<For each={["ALL", "TODO", "FIXME", "BUG", "HACK", "NOTE"]}>
							{(tag) => (
								<button
									type="button"
									onClick={() => setTagFilter(tag)}
									class={`px-1.5 py-0.5 rounded border text-[10px] font-mono-code ${
										tagFilter() === tag
											? "border-[var(--lw-amber)] text-[var(--lw-amber)]"
											: "border-[var(--lw-border)] text-[var(--lw-muted)]"
									}`}
								>
									{tag}
								</button>
							)}
						</For>
					</div>
					<For each={filteredTodos()}>
						{(item) => (
							<button
								type="button"
								onClick={() => props.onOpenFile(item.filePath, item.line, 1)}
								class="w-full text-left p-2 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] hover:border-[var(--lw-amber)] space-y-0.5"
							>
								<div class="flex items-center justify-between text-[10px] font-mono-code">
									<span class="text-[var(--lw-amber)] font-semibold">{item.tag}</span>
									<span class="text-[var(--lw-muted)] truncate ml-2">
										{item.relPath}:{item.line}
									</span>
								</div>
								<div class="text-[11px] text-[var(--lw-text)] line-clamp-2">{item.text}</div>
							</button>
						)}
					</For>
				</Show>

				<Show when={tab() === "blame"}>
					<Show when={Object.keys(blameAuthors()).length > 0}>
						<div class="flex flex-wrap gap-1 pb-1">
							<For each={Object.entries(blameAuthors())}>
								{([author, cnt]) => (
									<span class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] text-[10px] font-mono-code">
										{author}: <span class="text-[var(--lw-jade)]">{cnt}</span>
									</span>
								)}
							</For>
						</div>
					</Show>
					<Show
						when={blameLines().length > 0}
						fallback={
							<div class="text-[11px] text-[var(--lw-muted)]">
								{blameError() || "Open a Git-tracked file to view line attribution."}
							</div>
						}
					>
						<div class="space-y-0.5 font-mono-code text-[10px]">
							<For each={blameLines().slice(0, 200)}>
								{(b) => (
									<button
										type="button"
										onClick={() =>
											props.activeFile && props.onOpenFile(props.activeFile, b.line, 1)
										}
										class="w-full text-left px-1.5 py-0.5 rounded bg-[var(--lw-bg-void)] hover:bg-[var(--lw-bg-elevated)] flex items-center gap-2"
										title={`${b.hash} · ${b.summary}`}
									>
										<span class="text-[var(--lw-muted)] w-7 shrink-0">L{b.line}</span>
										<span class="text-[var(--lw-amber)] w-20 truncate shrink-0">
											{b.author}
										</span>
										<span class="text-[var(--lw-jade)] shrink-0">{b.date}</span>
										<span class="truncate text-[var(--lw-text)]">{b.code}</span>
									</button>
								)}
							</For>
						</div>
					</Show>
				</Show>

				<Show when={tab() === "metrics"}>
					<Show
						when={metrics()}
						fallback={<div class="text-[11px] text-[var(--lw-muted)]">Open a file first.</div>}
					>
						{(m) => (
							<div class="grid grid-cols-2 gap-1.5 font-mono-code text-[11px]">
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
									<div class="text-[10px] text-[var(--lw-muted)]">Total Lines</div>
									<div class="font-bold text-[var(--lw-text)]">{m().totalLines}</div>
								</div>
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
									<div class="text-[10px] text-[var(--lw-muted)]">Code Lines</div>
									<div class="font-bold text-[var(--lw-jade)]">{m().codeLines}</div>
								</div>
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
									<div class="text-[10px] text-[var(--lw-muted)]">Comments</div>
									<div class="font-bold text-[var(--lw-amber)]">{m().commentLines}</div>
								</div>
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
									<div class="text-[10px] text-[var(--lw-muted)]">Symbols / Includes</div>
									<div class="font-bold">
										{m().symbolCount} / {m().includeCount}
									</div>
								</div>
							</div>
						)}
					</Show>
				</Show>
			</div>
		</div>
	);
}
