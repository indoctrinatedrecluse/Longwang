import { MergeView, unifiedMergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { EditorView, highlightActiveLine, lineNumbers } from "@codemirror/view";
import {
	ChevronLeft,
	ChevronRight,
	Columns2,
	FileCode2,
	GitCompare,
	RotateCcw,
	Rows2,
	X,
} from "lucide-solid";
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import type { ResolvedGrammarBinding } from "../../shared/extensionTypes";
import { computeLineDiffStats } from "../../shared/ideTypes";
import type { LongwangTheme } from "../../shared/themeTypes";
import { abyssalHighlightStyle, resolveLanguage } from "../lib/cmLanguage";
import { buildSyntaxExtension } from "../lib/themeEngine";

export interface EditorDiffItem {
	filePath: string;
	action: "created" | "edited" | "diff";
	summary?: string;
	beforeText: string;
	afterText: string;
}

export interface EditorDiffCanvasProps {
	title: string;
	items: EditorDiffItem[];
	initialIndex?: number;
	activeTheme: LongwangTheme | null;
	resolvedGrammars: Record<string, ResolvedGrammarBinding>;
	onOpenInEditor?: (filePath: string) => void;
	onRevertWrite?: (item: EditorDiffItem) => Promise<void>;
	onClose: () => void;
}

export default function EditorDiffCanvas(props: EditorDiffCanvasProps) {
	let mountEl!: HTMLDivElement;
	let mergeView: MergeView | undefined;
	let unifiedView: EditorView | undefined;

	const [activeIdx, setActiveIdx] = createSignal(props.initialIndex ?? 0);
	const [viewStyle, setViewStyle] = createSignal<"split" | "unified">("split");
	const [collapseUnchanged, setCollapseUnchanged] = createSignal(true);
	const [reverting, setReverting] = createSignal(false);

	createEffect(() => {
		const nextIdx = Math.max(0, Math.min(props.initialIndex ?? 0, Math.max(0, props.items.length - 1)));
		setActiveIdx(nextIdx);
	});

	const currentItem = createMemo<EditorDiffItem | null>(
		() => props.items[activeIdx()] ?? props.items[0] ?? null,
	);

	const totalStats = createMemo(() => {
		let added = 0;
		let removed = 0;
		for (const item of props.items) {
			const s = computeLineDiffStats(item.beforeText, item.afterText);
			added += s.added;
			removed += s.removed;
		}
		return { added, removed };
	});

	const currentStats = createMemo(() => {
		const item = currentItem();
		return item ? computeLineDiffStats(item.beforeText, item.afterText) : { added: 0, removed: 0 };
	});

	function cleanupViews() {
		mergeView?.destroy();
		mergeView = undefined;
		unifiedView?.destroy();
		unifiedView = undefined;
		if (mountEl) mountEl.innerHTML = "";
	}

	function rebuildDiff() {
		const item = currentItem();
		if (!mountEl || !item) return;
		cleanupViews();

		const lang = resolveLanguage(item.filePath, props.resolvedGrammars);
		const syntaxExt = props.activeTheme
			? buildSyntaxExtension(props.activeTheme)
			: abyssalHighlightStyle;

		const shared = [
			lineNumbers(),
			highlightActiveLine(),
			lang.extension,
			syntaxExt,
			EditorView.editable.of(false),
			EditorState.readOnly.of(true),
		];

		const collapseOpt = collapseUnchanged() ? { margin: 3, minSize: 4 } : undefined;

		if (viewStyle() === "split") {
			mergeView = new MergeView({
				parent: mountEl,
				collapseUnchanged: collapseOpt,
				a: {
					doc: item.beforeText,
					extensions: shared,
				},
				b: {
					doc: item.afterText,
					extensions: shared,
				},
			});
		} else {
			unifiedView = new EditorView({
				parent: mountEl,
				state: EditorState.create({
					doc: item.afterText,
					extensions: [
						...shared,
						unifiedMergeView({
							original: item.beforeText,
							highlightChanges: true,
							gutter: true,
							collapseUnchanged: collapseOpt,
						}),
					],
				}),
			});
		}
	}

	createEffect(() => {
		void currentItem();
		void viewStyle();
		void collapseUnchanged();
		void props.activeTheme;
		rebuildDiff();
	});

	onCleanup(() => cleanupViews());

	return (
		<div class="h-full w-full flex flex-col min-h-0 bg-[var(--lw-bg-void)]">
			{/* Top Diff Canvas Header */}
			<div class="px-3 py-1.5 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)] flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
				<div class="flex items-center gap-2 min-w-0">
					<GitCompare class="w-4 h-4 text-[var(--lw-jade)] shrink-0" />
					<span class="font-semibold text-[var(--lw-amber)] truncate">{props.title}</span>
					<span class="text-[11px] font-mono-code text-emerald-400">+{totalStats().added}</span>
					<span class="text-[11px] font-mono-code text-rose-400">-{totalStats().removed}</span>
					<Show when={props.items.length > 1}>
						<div class="flex items-center gap-1 ml-1">
							<button
								type="button"
								disabled={activeIdx() <= 0}
								onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
								class="p-0.5 rounded lw-btn-theme disabled:opacity-35"
								title="Previous File"
							>
								<ChevronLeft class="w-3.5 h-3.5" />
							</button>
							<select
								aria-label="Select diff file"
								value={String(activeIdx())}
								onChange={(e) => setActiveIdx(Number(e.currentTarget.value))}
								class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] text-[11px] font-mono-code max-w-[240px]"
							>
								<For each={props.items}>
									{(it, idx) => (
										<option value={String(idx())}>
											[{idx() + 1}/{props.items.length}] {it.filePath.split(/[/\\]/).pop()} ({it.action})
										</option>
									)}
								</For>
							</select>
							<button
								type="button"
								disabled={activeIdx() >= props.items.length - 1}
								onClick={() => setActiveIdx((i) => Math.min(props.items.length - 1, i + 1))}
								class="p-0.5 rounded lw-btn-theme disabled:opacity-35"
								title="Next File"
							>
								<ChevronRight class="w-3.5 h-3.5" />
							</button>
						</div>
					</Show>
				</div>

				<div class="flex flex-wrap items-center gap-1.5 text-[11px] shrink-0">
					<button
						type="button"
						onClick={() => setViewStyle((s) => (s === "split" ? "unified" : "split"))}
						class="px-2 py-0.5 rounded lw-btn-theme flex items-center gap-1"
						title="Switch Side-by-Side / Unified Diff"
					>
						{viewStyle() === "split" ? (
							<Rows2 class="w-3 h-3 text-[var(--lw-jade)]" />
						) : (
							<Columns2 class="w-3 h-3 text-[var(--lw-jade)]" />
						)}
						<span>{viewStyle() === "split" ? "Unified" : "Side-by-Side"}</span>
					</button>
					<button
						type="button"
						onClick={() => setCollapseUnchanged((v) => !v)}
						class={`px-2 py-0.5 rounded border ${
							collapseUnchanged()
								? "border-[var(--lw-jade)] text-[var(--lw-jade)] bg-[var(--lw-jade)]/10"
								: "border-[var(--lw-border)] text-[var(--lw-muted)]"
						}`}
						title="Collapse unchanged context lines"
					>
						Fold Unchanged
					</button>
					<Show when={currentItem() && props.onOpenInEditor}>
						<button
							type="button"
							onClick={() => {
								const fp = currentItem()?.filePath;
								if (fp) props.onOpenInEditor?.(fp);
							}}
							class="px-2 py-0.5 rounded lw-btn-theme flex items-center gap-1"
						>
							<FileCode2 class="w-3 h-3 text-[var(--lw-amber)]" />
							<span>Open File</span>
						</button>
					</Show>
					<Show when={currentItem() && currentItem()!.action !== "diff" && props.onRevertWrite}>
						<button
							type="button"
							disabled={reverting()}
							onClick={async () => {
								const item = currentItem();
								if (!item || !props.onRevertWrite) return;
								setReverting(true);
								try {
									await props.onRevertWrite(item);
								} finally {
									setReverting(false);
								}
							}}
							class="px-2 py-0.5 rounded border border-rose-500/60 bg-rose-950/30 text-rose-300 hover:bg-rose-950/50 flex items-center gap-1"
							title="Revert this file back to pre-write contents"
						>
							<RotateCcw class="w-3 h-3" />
							<span>Revert</span>
						</button>
					</Show>
					<button
						type="button"
						onClick={props.onClose}
						class="px-2 py-0.5 rounded lw-btn-theme hover:text-rose-400 flex items-center gap-1"
					>
						<X class="w-3 h-3" />
						<span>Close Diff</span>
					</button>
				</div>
			</div>

			{/* File Strip Sub-bar */}
			<Show when={currentItem()}>
				{(item) => (
					<div class="px-3 py-1 border-b border-[var(--lw-border)]/60 bg-[var(--lw-bg-void)] flex items-center justify-between gap-2 text-[10.5px] font-mono-code text-[var(--lw-muted)] shrink-0">
						<span class="truncate">
							{item().filePath}
							<Show when={item().summary}>
								<span class="ml-2 text-[var(--lw-amber)]">· {item().summary}</span>
							</Show>
						</span>
						<span class="shrink-0">
							Before ({item().beforeText.split(/\r?\n/).length}L) → After ({item().afterText.split(/\r?\n/).length}L) ·{" "}
							<span class="text-emerald-400">+{currentStats().added}</span>{" "}
							<span class="text-rose-400">-{currentStats().removed}</span>
						</span>
					</div>
				)}
			</Show>

			{/* Diff Editor Surface */}
			<div ref={mountEl} class="flex-1 min-h-0 overflow-auto lw-scroll text-xs" />
		</div>
	);
}
