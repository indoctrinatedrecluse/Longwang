import { Bookmark, BookmarkPlus, RefreshCw, Trash2 } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type { EditorBookmarkItem } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface BookmarksPanelProps {
	workspaceRoot: string;
	activeFile: string | null;
	cursorLine: number;
	onOpenFile: (path: string, line?: number, col?: number) => void;
	onToast: (msg: string) => void;
}

export default function BookmarksPanel(props: BookmarksPanelProps) {
	const [items, setItems] = createSignal<EditorBookmarkItem[]>([]);
	const [filter, setFilter] = createSignal("");
	const [labelDraft, setLabelDraft] = createSignal("");
	const [noteDraft, setNoteDraft] = createSignal("");

	async function refresh() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioBookmarksList({ rootPath: props.workspaceRoot });
		setItems(res.items);
	}

	onMount(() => void refresh());
	createEffect(() => {
		void props.workspaceRoot;
		void refresh();
	});

	async function addBookmark(e: Event) {
		e.preventDefault();
		if (!props.workspaceRoot || !props.activeFile) {
			props.onToast("Open a file first to bookmark a line");
			return;
		}
		const fname = props.activeFile.split(/[/\\]/).pop() ?? props.activeFile;
		const res = await hostRpc.studioBookmarkSave({
			item: {
				id: crypto.randomUUID(),
				workspaceRoot: props.workspaceRoot,
				filePath: props.activeFile,
				line: props.cursorLine || 1,
				label: labelDraft().trim() || `${fname}:${props.cursorLine || 1}`,
				note: noteDraft().trim(),
				createdAt: Date.now(),
			},
		});
		setItems(res.items);
		setLabelDraft("");
		setNoteDraft("");
		props.onToast(`Bookmarked ${fname}:${props.cursorLine || 1}`);
	}

	const filtered = () => {
		const q = filter().trim().toLowerCase();
		if (!q) return items();
		return items().filter(
			(b) =>
				b.label.toLowerCase().includes(q) ||
				b.note.toLowerCase().includes(q) ||
				b.filePath.toLowerCase().includes(q),
		);
	};

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Bookmark class="w-3.5 h-3.5" />
							Workspace Bookmarks ({items().length})
						</div>
						<div class="text-[11px] text-[var(--lw-muted)] truncate">
							{props.activeFile
								? `Pinning L${props.cursorLine} in ${props.activeFile.split(/[/\\]/).pop()}`
								: "Open a file to pin cursor line"}
						</div>
					</div>
					<button
						type="button"
						onClick={() => void refresh()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Refresh Bookmarks"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>

				<form onSubmit={addBookmark} class="space-y-1.5">
					<input
						type="text"
						value={labelDraft()}
						onInput={(e) => setLabelDraft(e.currentTarget.value)}
						placeholder="Bookmark label (optional)..."
						class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
					/>
					<div class="flex gap-1">
						<input
							type="text"
							value={noteDraft()}
							onInput={(e) => setNoteDraft(e.currentTarget.value)}
							placeholder="Note (optional)..."
							class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
						/>
						<button
							type="submit"
							disabled={!props.activeFile}
							class="px-2.5 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-1 disabled:opacity-45"
						>
							<BookmarkPlus class="w-3.5 h-3.5" />
							Pin L{props.cursorLine}
						</button>
					</div>
				</form>

				<input
					type="search"
					value={filter()}
					onInput={(e) => setFilter(e.currentTarget.value)}
					placeholder="Filter bookmarks..."
					class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
				/>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-1.5">
				<Show
					when={filtered().length > 0}
					fallback={
						<div class="p-3 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] text-[var(--lw-muted)]">
							No bookmarks pinned yet for this workspace.
						</div>
					}
				>
					<For each={filtered()}>
						{(bm) => (
							<div class="p-2 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] flex items-start justify-between gap-2">
								<button
									type="button"
									onClick={() => props.onOpenFile(bm.filePath, bm.line, 1)}
									class="min-w-0 flex-1 text-left space-y-0.5 hover:text-[var(--lw-jade)]"
								>
									<div class="font-medium truncate">{bm.label}</div>
									<div class="text-[10px] font-mono-code text-[var(--lw-amber)] truncate">
										{bm.filePath.split(/[/\\]/).pop()}:{bm.line}
									</div>
									<Show when={bm.note}>
										<div class="text-[10.5px] text-[var(--lw-muted)] line-clamp-2">
											{bm.note}
										</div>
									</Show>
								</button>
								<button
									type="button"
									onClick={() =>
										void hostRpc
											.studioBookmarkDelete({
												rootPath: props.workspaceRoot,
												id: bm.id,
											})
											.then((r) => setItems(r.items))
									}
									class="p-1 text-[var(--lw-muted)] hover:text-rose-400 shrink-0"
									title="Remove Bookmark"
								>
									<Trash2 class="w-3 h-3" />
								</button>
							</div>
						)}
					</For>
				</Show>
			</div>
		</div>
	);
}
