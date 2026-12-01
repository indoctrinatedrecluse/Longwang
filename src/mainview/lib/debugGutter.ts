import { RangeSet, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, gutter, type DecorationSet } from "@codemirror/view";

class BreakpointMarker extends GutterMarker {
	toDOM() {
		const el = document.createElement("span");
		el.className = "lw-bp-dot";
		el.title = "GDB Breakpoint";
		el.textContent = "●";
		return el;
	}
}

const bpMarker = new BreakpointMarker();

export const setBreakpointsEffect = StateEffect.define<number[]>();
export const setDebugLineEffect = StateEffect.define<number | null>();

const breakpointField = StateField.define<RangeSet<GutterMarker>>({
	create() {
		return RangeSet.empty;
	},
	update(set, tr) {
		for (const ef of tr.effects) {
			if (ef.is(setBreakpointsEffect)) {
				const builders: Array<{ from: number }> = [];
				for (const ln of [...ef.value].sort((a, b) => a - b)) {
					if (ln >= 1 && ln <= tr.state.doc.lines) {
						builders.push({ from: tr.state.doc.line(ln).from });
					}
				}
				return RangeSet.of(builders.map((b) => bpMarker.range(b.from)));
			}
		}
		return set.map(tr.changes);
	},
});

const debugLineDeco = Decoration.line({
	attributes: { class: "lw-debug-active-line" },
});

const debugLineField = StateField.define<DecorationSet>({
	create() {
		return Decoration.none;
	},
	update(decos, tr) {
		for (const ef of tr.effects) {
			if (ef.is(setDebugLineEffect)) {
				if (ef.value === null || ef.value < 1 || ef.value > tr.state.doc.lines) {
					return Decoration.none;
				}
				const line = tr.state.doc.line(ef.value);
				return Decoration.set([debugLineDeco.range(line.from)]);
			}
		}
		return decos.map(tr.changes);
	},
	provide: (f) => EditorView.decorations.from(f),
});

export function buildDebugExtensions(
	onToggleLine: (line: number) => void,
): Extension[] {
	return [
		breakpointField,
		debugLineField,
		gutter({
			class: "lw-bp-gutter",
			markers: (v) => v.state.field(breakpointField),
			initialSpacer: () => bpMarker,
			domEventHandlers: {
				mousedown(view, line) {
					const ln = view.state.doc.lineAt(line.from).number;
					onToggleLine(ln);
					return true;
				},
			},
		}),
	];
}
