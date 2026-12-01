import { MergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { EditorView, highlightActiveLine, lineNumbers } from "@codemirror/view";
import { GitCompare, X } from "lucide-solid";
import { createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { CrdtSnapshotRecord } from "../../shared/rpcSchema";
import type { ResolvedGrammarBinding } from "../../shared/extensionTypes";
import type { LongwangTheme } from "../../shared/themeTypes";
import { abyssalHighlightStyle, resolveLanguage } from "../lib/cmLanguage";
import { wireDialogLightDismiss } from "../lib/dialogUtils";
import { buildSyntaxExtension } from "../lib/themeEngine";

export interface DiffMergeModalProps {
	open: boolean;
	filePath: string | null;
	liveText: string;
	savedText: string;
	snapshots: CrdtSnapshotRecord[];
	activeTheme: LongwangTheme | null;
	resolvedGrammars: Record<string, ResolvedGrammarBinding>;
	onLoadGitHead: (filePath: string) => Promise<string | null>;
	onLoadSnapshotText: (snapshot: CrdtSnapshotRecord) => string;
	onClose: () => void;
}

export default function DiffMergeModal(props: DiffMergeModalProps) {
	let dialogEl!: HTMLDialogElement;
	let mountEl!: HTMLDivElement;
	let mergeView: MergeView | undefined;
	const [compareSource, setCompareSource] = createSignal<"saved" | "git-head" | string>("saved");
	const [baselineText, setBaselineText] = createSignal("");
	const [statusMsg, setStatusMsg] = createSignal("Saved Disk Copy vs Live Buffer");

	async function loadBaseline(source: string) {
		if (!props.filePath) return;
		if (source === "saved") {
			setBaselineText(props.savedText);
			setStatusMsg("Saved Disk Copy vs Live Buffer");
			return;
		}
		if (source === "git-head") {
			const head = await props.onLoadGitHead(props.filePath);
			if (head !== null) {
				setBaselineText(head);
				setStatusMsg("Git HEAD vs Live Buffer");
			} else {
				setBaselineText(props.savedText);
				setStatusMsg("Git HEAD unavailable for this file (showing Saved)");
			}
			return;
		}
		const snap = props.snapshots.find((s) => String(s.id) === source);
		if (snap) {
			setBaselineText(props.onLoadSnapshotText(snap));
			setStatusMsg(`Loro Pearl "${snap.label}" vs Live Buffer`);
		}
	}

	function rebuildMergeView() {
		if (!mountEl || !props.open) return;
		mergeView?.destroy();
		mountEl.innerHTML = "";
		const filePath = props.filePath ?? "untitled.txt";
		const lang = resolveLanguage(filePath, props.resolvedGrammars);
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

		mergeView = new MergeView({
			parent: mountEl,
			a: {
				doc: baselineText(),
				extensions: shared,
			},
			b: {
				doc: props.liveText,
				extensions: shared,
			},
		});
	}

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	onCleanup(() => {
		mergeView?.destroy();
		mergeView = undefined;
	});

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			dialogEl.showModal();
			void loadBaseline(compareSource());
		} else if (!props.open && dialogEl.open) {
			mergeView?.destroy();
			mergeView = undefined;
			dialogEl.close();
		}
	});

	createEffect(() => {
		baselineText();
		props.liveText;
		if (props.open) {
			rebuildMergeView();
		}
	});

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-diff-modal-title"
			{...({ closedby: "any" } as any)}
			class="w-[1040px] max-w-[96vw] h-[84vh] mx-auto mt-[6vh] overflow-hidden lw-corner-ornament"
		>
			<div class="px-4 py-2.5 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5 min-w-0">
					<div class="w-6 h-6 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-xs font-bold shrink-0">
						鏡
					</div>
					<div class="min-w-0">
						<h1 id="lw-diff-modal-title" class="text-sm font-semibold flex items-center gap-1.5 truncate">
							<GitCompare class="w-4 h-4 text-[var(--lw-jade)] shrink-0" />
							<span>Mirror Tide Diff Studio · @codemirror/merge</span>
						</h1>
						<div class="text-[10.5px] font-mono-code text-[var(--lw-muted)] truncate">
							{statusMsg()} · {props.filePath ?? "No file"}
						</div>
					</div>
				</div>

				<div class="flex items-center gap-2">
					<select
						aria-label="Diff baseline source"
						value={compareSource()}
						onChange={(e) => {
							const v = e.currentTarget.value;
							setCompareSource(v);
							void loadBaseline(v);
						}}
						class="px-2 py-1 text-xs rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)]"
					>
						<option value="saved">Saved on Disk</option>
						<option value="git-head">Git HEAD</option>
						{props.snapshots.map((s) => (
							<option value={String(s.id)}>Loro Pearl: {s.label}</option>
						))}
					</select>
					<form method="dialog">
						<button
							type="submit"
							aria-label="Close Diff Studio"
							class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
						>
							<X class="w-4 h-4" />
						</button>
					</form>
				</div>
			</div>

			<div
				ref={mountEl}
				class="flex-1 min-h-0 overflow-auto lw-scroll bg-[var(--lw-bg-void)] text-xs font-mono-code"
			/>
		</dialog>
	);
}
