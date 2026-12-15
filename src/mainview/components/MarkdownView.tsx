import { createMemo } from "solid-js";
import { decodeBase64Utf8, renderMarkdownHtml } from "../lib/markdownParser";

export interface MarkdownViewProps {
	markdown: string;
	class?: string;
	onInsertCode?: (code: string) => void;
	onApplyDiff?: (code: string) => void;
}

export default function MarkdownView(props: MarkdownViewProps) {
	const html = createMemo(() => renderMarkdownHtml(props.markdown || ""));

	const handleClick = (event: MouseEvent) => {
		const target = event.target as HTMLElement | null;
		const btn = target?.closest<HTMLButtonElement>("button.lw-md-code-btn");
		if (!btn) return;
		const encoded = btn.dataset.code || "";
		const code = decodeBase64Utf8(encoded);
		if (!code) return;

		if (btn.classList.contains("lw-md-copy-btn")) {
			void navigator.clipboard?.writeText(code);
			const prev = btn.textContent;
			btn.textContent = "Copied!";
			setTimeout(() => {
				btn.textContent = prev || "Copy";
			}, 1200);
		} else if (btn.classList.contains("lw-md-insert-btn")) {
			props.onInsertCode?.(code);
			const prev = btn.textContent;
			btn.textContent = "Inserted";
			setTimeout(() => {
				btn.textContent = prev || "Insert";
			}, 1200);
		} else if (btn.classList.contains("lw-md-diff-btn")) {
			props.onApplyDiff?.(code);
			const prev = btn.textContent;
			btn.textContent = "Diff Opened";
			setTimeout(() => {
				btn.textContent = prev || "Diff";
			}, 1200);
		}
	};

	return (
		<div
			class={`lw-md-prose ${props.class ?? ""}`}
			innerHTML={html()}
			onClick={handleClick}
		/>
	);
}
