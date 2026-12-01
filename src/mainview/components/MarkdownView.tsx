import { For, createMemo, type JSX } from "solid-js";

type BlockNode =
	| { kind: "h1" | "h2" | "h3"; text: string }
	| { kind: "ul"; items: Array<{ text: string; indent: number }> }
	| { kind: "code"; lang: string; code: string }
	| { kind: "quote"; text: string }
	| { kind: "p"; text: string };

function parseMarkdownBlocks(md: string): BlockNode[] {
	const lines = md.replace(/\r\n/g, "\n").split("\n");
	const blocks: BlockNode[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];
		const trimmed = line.trim();

		if (!trimmed) {
			i++;
			continue;
		}

		if (trimmed.startsWith("```")) {
			const lang = trimmed.slice(3).trim();
			const codeLines: string[] = [];
			i++;
			while (i < lines.length && !lines[i].trim().startsWith("```")) {
				codeLines.push(lines[i]);
				i++;
			}
			i++;
			blocks.push({ kind: "code", lang, code: codeLines.join("\n") });
			continue;
		}

		if (trimmed.startsWith("### ")) {
			blocks.push({ kind: "h3", text: trimmed.slice(4) });
			i++;
			continue;
		}
		if (trimmed.startsWith("## ")) {
			blocks.push({ kind: "h2", text: trimmed.slice(3) });
			i++;
			continue;
		}
		if (trimmed.startsWith("# ")) {
			blocks.push({ kind: "h1", text: trimmed.slice(2) });
			i++;
			continue;
		}

		if (trimmed.startsWith("> ")) {
			const quoteLines: string[] = [];
			while (i < lines.length && lines[i].trim().startsWith("> ")) {
				quoteLines.push(lines[i].trim().slice(2));
				i++;
			}
			blocks.push({ kind: "quote", text: quoteLines.join(" ") });
			continue;
		}

		if (/^\s*[-*]\s+/.test(line)) {
			const items: Array<{ text: string; indent: number }> = [];
			while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
				const raw = lines[i];
				const leading = raw.match(/^(\s*)/)?.[1].length ?? 0;
				const text = raw.replace(/^\s*[-*]\s+/, "");
				items.push({ text, indent: Math.min(2, Math.floor(leading / 2)) });
				i++;
			}
			blocks.push({ kind: "ul", items });
			continue;
		}

		const paraLines: string[] = [];
		while (
			i < lines.length &&
			lines[i].trim() !== "" &&
			!lines[i].trim().startsWith("#") &&
			!lines[i].trim().startsWith("```") &&
			!lines[i].trim().startsWith("> ") &&
			!/^\s*[-*]\s+/.test(lines[i])
		) {
			paraLines.push(lines[i].trim());
			i++;
		}
		blocks.push({ kind: "p", text: paraLines.join(" ") });
	}

	return blocks;
}

function renderInline(text: string): JSX.Element[] {
	const nodes: JSX.Element[] = [];
	const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
	let lastIdx = 0;
	let match: RegExpExecArray | null;

	while ((match = tokenRe.exec(text)) !== null) {
		if (match.index > lastIdx) {
			nodes.push(text.slice(lastIdx, match.index));
		}
		const tok = match[0];
		if (tok.startsWith("**") && tok.endsWith("**")) {
			nodes.push(
				<strong class="font-semibold text-[var(--lw-text)]">
					{tok.slice(2, -2)}
				</strong>,
			);
		} else if (tok.startsWith("`") && tok.endsWith("`")) {
			nodes.push(
				<code class="px-1 py-0.2 rounded bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)] font-mono-code text-[11px]">
					{tok.slice(1, -1)}
				</code>,
			);
		} else if (tok.startsWith("*") && tok.endsWith("*")) {
			nodes.push(<em class="italic text-[var(--lw-amber)]">{tok.slice(1, -1)}</em>);
		} else if (tok.startsWith("[")) {
			const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(tok);
			if (linkMatch) {
				nodes.push(
					<a
						href={linkMatch[2]}
						target="_blank"
						rel="noreferrer"
						class="underline text-[var(--lw-jade)] hover:text-[var(--lw-amber)]"
					>
						{linkMatch[1]}
					</a>,
				);
			} else {
				nodes.push(tok);
			}
		}
		lastIdx = match.index + tok.length;
	}

	if (lastIdx < text.length) {
		nodes.push(text.slice(lastIdx));
	}
	return nodes;
}

export default function MarkdownView(props: { markdown: string }) {
	const blocks = createMemo(() => parseMarkdownBlocks(props.markdown));

	return (
		<div class="space-y-2.5 text-xs leading-relaxed text-[var(--lw-text)]">
			<For each={blocks()}>
				{(b) => {
					if (b.kind === "h1") {
						return (
							<h2 class="text-sm font-bold text-[var(--lw-amber)] border-b border-[var(--lw-border)] pb-1">
								{renderInline(b.text)}
							</h2>
						);
					}
					if (b.kind === "h2") {
						return (
							<h3 class="text-xs font-bold uppercase tracking-wider text-[var(--lw-amber)] pt-1">
								{renderInline(b.text)}
							</h3>
						);
					}
					if (b.kind === "h3") {
						return (
							<h4 class="text-xs font-semibold text-[var(--lw-jade)]">
								{renderInline(b.text)}
							</h4>
						);
					}
					if (b.kind === "quote") {
						return (
							<blockquote class="border-l-2 border-[var(--lw-amber)] pl-3 italic text-[var(--lw-muted)]">
								{renderInline(b.text)}
							</blockquote>
						);
					}
					if (b.kind === "code") {
						return (
							<pre class="p-2.5 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px] overflow-x-auto lw-scroll">
								{b.code}
							</pre>
						);
					}
					if (b.kind === "ul") {
						return (
							<ul class="space-y-1">
								<For each={b.items}>
									{(item) => (
										<li
											style={{ "padding-left": `${item.indent * 14 + 4}px` }}
											class="flex items-start gap-2"
										>
											<span class="text-[var(--lw-jade)] mt-0.5 shrink-0">•</span>
											<span>{renderInline(item.text)}</span>
										</li>
									)}
								</For>
							</ul>
						);
					}
					return <p>{renderInline(b.text)}</p>;
				}}
			</For>
		</div>
	);
}
