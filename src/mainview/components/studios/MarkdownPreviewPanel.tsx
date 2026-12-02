import { BookOpenText, Copy, List } from "lucide-solid";
import { For, Show, createMemo, createSignal } from "solid-js";
import { renderMarkdownHtml } from "../../lib/markdownParser";

export interface MarkdownPreviewPanelProps {
	activeFile: string | null;
	activeText: string;
	onJumpLine: (line: number) => void;
	onToast: (msg: string) => void;
}

export default function MarkdownPreviewPanel(props: MarkdownPreviewPanelProps) {
	const [showToc, setShowToc] = createSignal(true);

	const stats = createMemo(() => {
		const txt = props.activeText || "";
		const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
		const lines = txt ? txt.split(/\r?\n/).length : 0;
		const readMin = Math.max(1, Math.ceil(words / 220));
		return { words, lines, readMin };
	});

	const headings = createMemo(() => {
		const out: Array<{ level: number; text: string; line: number }> = [];
		const lines = (props.activeText || "").split(/\r?\n/);
		lines.forEach((ln, idx) => {
			const m = /^(#{1,4})\s+(.+)$/.exec(ln.trim());
			if (m) {
				out.push({
					level: m[1].length,
					text: m[2].replace(/[#`*_]/g, "").trim(),
					line: idx + 1,
				});
			}
		});
		return out;
	});

	const renderedHtml = createMemo(() =>
		renderMarkdownHtml(props.activeText || "*Open a Markdown or text file to preview.*"),
	);

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div class="min-w-0">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<BookOpenText class="w-3.5 h-3.5" />
							Live Markdown &amp; Doc Studio
						</div>
						<div class="text-[10.5px] font-mono-code text-[var(--lw-muted)] truncate">
							{stats().words} words · ~{stats().readMin} min · {stats().lines} lines
						</div>
					</div>
					<div class="flex items-center gap-1 shrink-0">
						<button
							type="button"
							onClick={() => setShowToc((v) => !v)}
							class={`p-1 rounded border text-[10.5px] ${
								showToc()
									? "border-[var(--lw-jade)] text-[var(--lw-jade)]"
									: "border-[var(--lw-border)] text-[var(--lw-muted)]"
							}`}
							title="Toggle Outline TOC"
						>
							<List class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							onClick={() => {
								void navigator.clipboard?.writeText(renderedHtml());
								props.onToast("Copied sanitized HTML");
							}}
							class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)]"
							title="Copy Rendered HTML"
						>
							<Copy class="w-3.5 h-3.5" />
						</button>
					</div>
				</div>

				<Show when={showToc() && headings().length > 0}>
					<div class="max-h-28 overflow-y-auto lw-scroll space-y-0.5 p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
						<For each={headings()}>
							{(h) => (
								<button
									type="button"
									onClick={() => props.onJumpLine(h.line)}
									style={{ "padding-left": `${(h.level - 1) * 10 + 4}px` }}
									class="w-full text-left py-0.5 pr-1 rounded hover:bg-[var(--lw-bg-elevated)] truncate text-[11px] flex items-center justify-between gap-2"
								>
									<span class="truncate">{h.text}</span>
									<span class="text-[10px] font-mono-code text-[var(--lw-muted)] shrink-0">
										L{h.line}
									</span>
								</button>
							)}
						</For>
					</div>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-3">
				<div class="lw-md-prose text-xs" innerHTML={renderedHtml()} />
			</div>
		</div>
	);
}
