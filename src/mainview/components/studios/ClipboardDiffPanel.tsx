import { ClipboardList, Copy, Plus, Trash2 } from "lucide-solid";
import { For, Show, createMemo, createSignal } from "solid-js";

export interface ClipboardDiffPanelProps {
	activeText: string;
	onInsertCode: (code: string) => void;
	onToast: (msg: string) => void;
}

interface DiffLine {
	kind: "same" | "add" | "del";
	text: string;
}

function computeLineDiff(leftText: string, rightText: string): DiffLine[] {
	const a = leftText.split(/\r?\n/);
	const b = rightText.split(/\r?\n/);
	const maxLen = Math.max(a.length, b.length);
	const out: DiffLine[] = [];
	let i = 0;
	let j = 0;
	let guard = 0;
	while ((i < a.length || j < b.length) && guard++ < maxLen * 3 + 50) {
		if (i < a.length && j < b.length && a[i] === b[j]) {
			out.push({ kind: "same", text: a[i] });
			i++;
			j++;
		} else if (j < b.length && (i >= a.length || a.slice(i, i + 4).indexOf(b[j]) === -1)) {
			out.push({ kind: "add", text: b[j] });
			j++;
		} else if (i < a.length) {
			out.push({ kind: "del", text: a[i] });
			i++;
		}
	}
	return out;
}

export default function ClipboardDiffPanel(props: ClipboardDiffPanelProps) {
	const [tab, setTab] = createSignal<"ring" | "diff">("ring");
	const [ring, setRing] = createSignal<Array<{ id: string; text: string; savedAt: string }>>([]);
	const [leftText, setLeftText] = createSignal("int sum(int a, int b) {\n    return a + b;\n}");
	const [rightText, setRightText] = createSignal("int sum(int a, int b) {\n    // C++23 optimized\n    return a + b;\n}");

	async function captureFromClipboard() {
		try {
			const clip = await navigator.clipboard.readText();
			if (!clip) {
				props.onToast("Clipboard is empty");
				return;
			}
			setRing((prev) => [
				{ id: crypto.randomUUID(), text: clip, savedAt: new Date().toLocaleTimeString() },
				...prev.slice(0, 29),
			]);
			props.onToast("Captured clipboard entry to ring");
		} catch {
			props.onToast("Clipboard read blocked — paste into Compare A/B or Capture Buffer");
		}
	}

	function captureActiveBuffer() {
		if (!props.activeText) return;
		setRing((prev) => [
			{
				id: crypto.randomUUID(),
				text: props.activeText,
				savedAt: new Date().toLocaleTimeString(),
			},
			...prev.slice(0, 29),
		]);
		props.onToast("Saved active buffer snapshot to ring");
	}

	const diffLines = createMemo(() => computeLineDiff(leftText(), rightText()));

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<ClipboardList class="w-3.5 h-3.5" />
							Clipboard Ring &amp; Unified Diff
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Snap Ring ({ring().length}) · Inline Text Compare
						</div>
					</div>
				</div>

				<div class="grid grid-cols-2 gap-1 bg-[var(--lw-bg-void)] p-0.5 rounded border border-[var(--lw-border)] text-[10.5px]">
					<button
						type="button"
						onClick={() => setTab("ring")}
						class={`py-1 rounded font-medium ${tab() === "ring" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						Clip Ring ({ring().length})
					</button>
					<button
						type="button"
						onClick={() => setTab("diff")}
						class={`py-1 rounded font-medium ${tab() === "diff" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						Quick Diff A/B
					</button>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2">
				<Show when={tab() === "ring"}>
					<div class="flex gap-1">
						<button
							type="button"
							onClick={() => void captureFromClipboard()}
							class="flex-1 py-1 px-2 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px] flex items-center justify-center gap-1"
						>
							<Plus class="w-3 h-3" />
							Read Clipboard
						</button>
						<button
							type="button"
							onClick={captureActiveBuffer}
							class="py-1 px-2 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[11px]"
						>
							Snapshot File
						</button>
					</div>

					<For each={ring()}>
						{(entry) => (
							<div class="p-2 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] space-y-1">
								<div class="flex items-center justify-between text-[10px] text-[var(--lw-muted)]">
									<span class="font-mono-code">{entry.savedAt} · {entry.text.length}c</span>
									<div class="flex gap-1">
										<button
											type="button"
											onClick={() => props.onInsertCode(entry.text)}
											class="text-[var(--lw-jade)] hover:underline"
										>
											Insert
										</button>
										<button
											type="button"
											onClick={() => {
												setLeftText(entry.text);
												setTab("diff");
											}}
											class="text-[var(--lw-amber)] hover:underline"
										>
											-&gt;A
										</button>
										<button
											type="button"
											onClick={() => {
												setRightText(entry.text);
												setTab("diff");
											}}
											class="text-[var(--lw-jade)] hover:underline"
										>
											-&gt;B
										</button>
										<button
											type="button"
											onClick={() => {
												void navigator.clipboard?.writeText(entry.text);
												props.onToast("Copied clip");
											}}
											title="Copy"
										>
											<Copy class="w-3 h-3" />
										</button>
										<button
											type="button"
											onClick={() => setRing((p) => p.filter((x) => x.id !== entry.id))}
											class="hover:text-rose-400"
										>
											<Trash2 class="w-3 h-3" />
										</button>
									</div>
								</div>
								<pre class="max-h-20 overflow-y-auto lw-scroll text-[10px] font-mono-code whitespace-pre-wrap break-all">
									{entry.text}
								</pre>
							</div>
						)}
					</For>
				</Show>

				<Show when={tab() === "diff"}>
					<div class="space-y-1.5">
						<div class="flex gap-1">
							<button
								type="button"
								onClick={() => setRightText(props.activeText)}
								class="px-2 py-0.5 rounded border border-[var(--lw-border)] text-[10px]"
							>
								Load Buffer -&gt; B
							</button>
						</div>
						<textarea
							rows={3}
							value={leftText()}
							onInput={(e) => setLeftText(e.currentTarget.value)}
							placeholder="Original (A)..."
							class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px]"
						/>
						<textarea
							rows={3}
							value={rightText()}
							onInput={(e) => setRightText(e.currentTarget.value)}
							placeholder="Modified (B)..."
							class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px]"
						/>
						<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px] space-y-0.5 max-h-52 overflow-y-auto lw-scroll">
							<For each={diffLines()}>
								{(d) => (
									<div
										class={`px-1 rounded whitespace-pre-wrap break-all ${
											d.kind === "add"
												? "bg-emerald-500/15 text-emerald-300"
												: d.kind === "del"
													? "bg-rose-500/15 text-rose-300"
													: "text-[var(--lw-muted)]"
										}`}
									>
										{d.kind === "add" ? "+ " : d.kind === "del" ? "- " : "  "}
										{d.text}
									</div>
								)}
							</For>
						</div>
					</div>
				</Show>
			</div>
		</div>
	);
}
