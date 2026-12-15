import { RangeSetBuilder } from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	EditorView,
	ViewPlugin,
	type ViewUpdate,
	WidgetType,
} from "@codemirror/view";
import type { CppSymbolItem } from "../../shared/rpcSchema";

const BRACKET_MARKS = [0, 1, 2, 3].map((idx) =>
	Decoration.mark({ class: `lw-bracket-${idx}` }),
);

const INDENT_MARK = Decoration.mark({ class: "lw-indent-guide-tab" });

function computeBracketDecorations(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const doc = view.state.doc;
	const items: Array<{ from: number; to: number; depth: number }> = [];

	// Scan from start of visible ranges (bounded cleanly for huge files)
	const maxScanFrom = Math.max(0, (view.visibleRanges[0]?.from ?? 0) - 20_000);
	const maxScanTo = Math.min(
		doc.length,
		(view.visibleRanges[view.visibleRanges.length - 1]?.to ?? 0) + 4_000,
	);
	const text = doc.sliceString(maxScanFrom, maxScanTo);
	let depth = 0;
	let inSingle = false;
	let inDouble = false;
	let inBacktick = false;
	let escaped = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (escaped) {
			escaped = false;
			continue;
		}
		if (ch === "\\") {
			escaped = true;
			continue;
		}
		if (!inDouble && !inBacktick && ch === "'") {
			inSingle = !inSingle;
			continue;
		}
		if (!inSingle && !inBacktick && ch === '"') {
			inDouble = !inDouble;
			continue;
		}
		if (!inSingle && !inDouble && ch === "`") {
			inBacktick = !inBacktick;
			continue;
		}
		if (inSingle || inDouble || inBacktick) continue;

		const absPos = maxScanFrom + i;
		if (ch === "(" || ch === "[" || ch === "{") {
			items.push({ from: absPos, to: absPos + 1, depth: depth % 4 });
			depth++;
		} else if (ch === ")" || ch === "]" || ch === "}") {
			depth = Math.max(0, depth - 1);
			items.push({ from: absPos, to: absPos + 1, depth: depth % 4 });
		}
	}

	for (const it of items) {
		builder.add(it.from, it.to, BRACKET_MARKS[it.depth]);
	}
	return builder.finish();
}

export function bracketPairColorization() {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = computeBracketDecorations(view);
			}
			update(update: ViewUpdate) {
				if (update.docChanged || update.viewportChanged) {
					this.decorations = computeBracketDecorations(update.view);
				}
			}
		},
		{ decorations: (v) => v.decorations },
	);
}

function computeIndentGuides(view: EditorView, step: number): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const doc = view.state.doc;
	const seenLines = new Set<number>();
	const safeStep = Math.max(2, Math.min(8, step));

	for (const range of view.visibleRanges) {
		let pos = range.from;
		while (pos <= range.to) {
			const line = doc.lineAt(pos);
			if (!seenLines.has(line.number)) {
				seenLines.add(line.number);
				const text = line.text;
				let i = 0;
				let col = 0;
				while (i < text.length && (text[i] === " " || text[i] === "\t")) {
					if (text[i] === "\t") {
						builder.add(line.from + i, line.from + i + 1, INDENT_MARK);
						col += safeStep;
					} else {
						if (col % safeStep === 0 && i + safeStep <= text.length) {
							builder.add(line.from + i, line.from + i + 1, INDENT_MARK);
						}
						col++;
					}
					i++;
				}
			}
			if (line.to + 1 > doc.length) break;
			pos = line.to + 1;
		}
	}
	return builder.finish();
}

export function indentGuidesPlugin(indentStep = 4) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = computeIndentGuides(view, indentStep);
			}
			update(update: ViewUpdate) {
				if (update.docChanged || update.viewportChanged) {
					this.decorations = computeIndentGuides(update.view, indentStep);
				}
			}
		},
		{ decorations: (v) => v.decorations },
	);
}

class ColorSwatchWidget extends WidgetType {
	constructor(
		readonly colorText: string,
		readonly from: number,
		readonly to: number,
	) {
		super();
	}

	override eq(other: ColorSwatchWidget) {
		return (
			other.colorText === this.colorText &&
			other.from === this.from &&
			other.to === this.to
		);
	}

	override toDOM(view: EditorView): HTMLElement {
		const btn = document.createElement("span");
		btn.className = "lw-color-swatch";
		btn.style.background = this.colorText;
		btn.title = `${this.colorText} — click to pick color`;

		if (/^#[0-9a-f]{3,8}$/i.test(this.colorText)) {
			btn.addEventListener("mousedown", (e) => {
				e.preventDefault();
				e.stopPropagation();
				const picker = document.createElement("input");
				picker.type = "color";
				const hex6 =
					this.colorText.length === 4
						? `#${this.colorText[1]}${this.colorText[1]}${this.colorText[2]}${this.colorText[2]}${this.colorText[3]}${this.colorText[3]}`
						: this.colorText.slice(0, 7);
				picker.value = /^#[0-9a-f]{6}$/i.test(hex6) ? hex6 : "#2dd4bf";
				picker.style.position = "fixed";
				picker.style.opacity = "0";
				picker.style.pointerEvents = "none";
				document.body.appendChild(picker);
				const cleanup = () => picker.remove();
				picker.addEventListener("change", () => {
					view.dispatch({
						changes: { from: this.from, to: this.to, insert: picker.value },
					});
					cleanup();
				});
				picker.addEventListener("blur", cleanup, { once: true });
				picker.click();
			});
		}
		return btn;
	}

	override ignoreEvent() {
		return true;
	}
}

const COLOR_REGEX =
	/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\b(?:rgb|rgba|hsl|hsla|oklch)\([^)\n]{3,42}\)/g;

function computeColorSwatches(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const doc = view.state.doc;
	const seenLines = new Set<number>();

	for (const range of view.visibleRanges) {
		let pos = range.from;
		while (pos <= range.to) {
			const line = doc.lineAt(pos);
			if (!seenLines.has(line.number)) {
				seenLines.add(line.number);
				COLOR_REGEX.lastIndex = 0;
				let m: RegExpExecArray | null;
				while ((m = COLOR_REGEX.exec(line.text)) !== null) {
					const from = line.from + m.index;
					const to = from + m[0].length;
					builder.add(
						from,
						from,
						Decoration.widget({
							widget: new ColorSwatchWidget(m[0], from, to),
							side: -1,
						}),
					);
				}
			}
			if (line.to + 1 > doc.length) break;
			pos = line.to + 1;
		}
	}
	return builder.finish();
}

export function inlineColorSwatchesPlugin() {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = computeColorSwatches(view);
			}
			update(update: ViewUpdate) {
				if (update.docChanged || update.viewportChanged) {
					this.decorations = computeColorSwatches(update.view);
				}
			}
		},
		{ decorations: (v) => v.decorations },
	);
}

export interface StickyScopeHeader {
	line: number;
	label: string;
	kind: string;
}

export function extractStickyScopes(
	lines: string[],
	topVisibleLine: number,
	symbols?: CppSymbolItem[],
): StickyScopeHeader[] {
	if (topVisibleLine <= 1 || lines.length === 0) return [];
	const clampedTop = Math.min(topVisibleLine, lines.length);

	// Prefer Tree-sitter symbols if supplied and we can track brace depth cleanly
	const symbolByLine = new Map<number, CppSymbolItem>();
	for (const s of symbols ?? []) {
		symbolByLine.set(s.line, s);
	}

	const stack: Array<{ line: number; label: string; kind: string; indent: number }> = [];
	for (let i = 0; i < clampedTop - 1; i++) {
		const lineNo = i + 1;
		const raw = lines[i] ?? "";
		const trimmed = raw.trim();
		if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("# ")) {
			const mdMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
			if (mdMatch) {
				const level = mdMatch[1].length;
				while (stack.length > 0 && stack[stack.length - 1].indent >= level) {
					stack.pop();
				}
				stack.push({ line: lineNo, label: mdMatch[2].slice(0, 56), kind: "heading", indent: level });
			}
			continue;
		}

		const indent = raw.search(/\S/);
		const sym = symbolByLine.get(lineNo);
		if (sym) {
			while (stack.length > 0 && stack[stack.length - 1].indent >= indent && indent >= 0) {
				stack.pop();
			}
			stack.push({ line: lineNo, label: sym.name, kind: sym.kind, indent: Math.max(0, indent) });
			continue;
		}

		const scopeMatch =
			/^(?:export\s+)?(?:async\s+)?(?:namespace|class|struct|interface|enum|fn|func|def|function|impl|module)\s+([A-Za-z_][\w:<>]*)/.exec(
				trimmed,
			) ??
			(/^(?:export\s+)?(?:const|let)\s+([A-Za-z_]\w*)\s*=\s*(?:async\s*)?\(/.exec(trimmed));
		if (scopeMatch && (trimmed.includes("{") || trimmed.endsWith(":"))) {
			while (stack.length > 0 && stack[stack.length - 1].indent >= indent && indent >= 0) {
				stack.pop();
			}
			stack.push({
				line: lineNo,
				label: scopeMatch[1],
				kind: "scope",
				indent: Math.max(0, indent),
			});
		} else if (trimmed === "}" || trimmed.startsWith("};")) {
			while (stack.length > 0 && stack[stack.length - 1].indent >= indent && indent >= 0) {
				stack.pop();
			}
		}
	}

	return stack.slice(-3).map(({ line, label, kind }) => ({ line, label, kind }));
}
