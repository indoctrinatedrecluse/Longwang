import DOMPurify from "dompurify";
import { Marked } from "marked";

function escapeHtml(raw: string): string {
	return raw
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function encodeBase64Utf8(text: string): string {
	try {
		const bytes = new TextEncoder().encode(text);
		let bin = "";
		for (const b of bytes) bin += String.fromCharCode(b);
		return btoa(bin);
	} catch {
		return "";
	}
}

export function decodeBase64Utf8(encoded: string): string {
	try {
		const bin = atob(encoded);
		const bytes = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
		return new TextDecoder().decode(bytes);
	} catch {
		return "";
	}
}

/**
 * Balances unclosed triple-backtick code fences during live token streaming so
 * partially streamed code responses render cleanly without raw fence leakage.
 */
export function preprocessMarkdownForStream(raw: string): string {
	const normalized = (raw ?? "").replace(/\r\n/g, "\n");
	const fenceMatches = normalized.match(/^```/gm);
	if (fenceMatches && fenceMatches.length % 2 === 1) {
		return `${normalized}\n\`\`\``;
	}
	return normalized;
}

const markedInstance = new Marked({
	gfm: true,
	breaks: true,
	renderer: {
		code({ text, lang }) {
			const safeLang = escapeHtml((lang || "text").trim() || "text");
			const payload = encodeBase64Utf8(text);
			return [
				`<div class="lw-md-code-wrap">`,
				`<div class="lw-md-code-header">`,
				`<span>${safeLang}</span>`,
				`<div class="lw-md-code-actions">`,
				`<button type="button" class="lw-md-code-btn lw-md-copy-btn" data-code="${payload}">Copy</button>`,
				`<button type="button" class="lw-md-code-btn lw-md-insert-btn" data-code="${payload}">Insert</button>`,
				`<button type="button" class="lw-md-code-btn lw-md-diff-btn" data-code="${payload}">Diff</button>`,
				`</div>`,
				`</div>`,
				`<pre><code>${escapeHtml(text)}</code></pre>`,
				`</div>`,
			].join("");
		},
		link({ href, title, text }) {
			const cleanHref = href && /^https?:\/\//i.test(href) ? escapeHtml(href) : "#";
			const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
			return `<a href="${cleanHref}"${titleAttr} target="_blank" rel="noreferrer">${text}</a>`;
		},
	},
});

export function renderMarkdownHtml(raw: string): string {
	const trimmed = (raw ?? "").trim();
	if (!trimmed) return "";

	const prepared = preprocessMarkdownForStream(raw);
	const html = markedInstance.parse(prepared, { async: false });

	if (typeof window !== "undefined" && typeof DOMPurify?.sanitize === "function") {
		return DOMPurify.sanitize(html, {
			ADD_ATTR: ["target", "rel", "data-code", "type"],
		});
	}

	return html.replace(/<script[\s\S]*?<\/script>/gi, "");
}
