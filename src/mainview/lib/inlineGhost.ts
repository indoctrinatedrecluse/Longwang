import {
	Annotation,
	Prec,
	StateEffect,
	StateField,
	type Extension,
} from "@codemirror/state";
import {
	Decoration,
	EditorView,
	WidgetType,
	keymap,
	type DecorationSet,
} from "@codemirror/view";

export interface GhostSuggestionState {
	pos: number;
	text: string;
}

export const setGhostSuggestionEffect =
	StateEffect.define<GhostSuggestionState | null>();

const acceptGhostAnnotation = Annotation.define<boolean>();

class InlineGhostWidget extends WidgetType {
	constructor(readonly text: string) {
		super();
	}

	eq(other: InlineGhostWidget): boolean {
		return other.text === this.text;
	}

	toDOM(): HTMLElement {
		const span = document.createElement("span");
		span.className = "lw-inline-ghost";
		span.setAttribute("aria-hidden", "true");
		span.textContent = this.text;
		return span;
	}

	ignoreEvent(): boolean {
		return true;
	}
}

export const ghostSuggestionField =
	StateField.define<GhostSuggestionState | null>({
		create() {
			return null;
		},
		update(value, tr) {
			for (const ef of tr.effects) {
				if (ef.is(setGhostSuggestionEffect)) {
					if (!ef.value || !ef.value.text) return null;
					const clampedPos = Math.max(
						0,
						Math.min(ef.value.pos, tr.state.doc.length),
					);
					return { pos: clampedPos, text: ef.value.text };
				}
			}
			if (tr.annotation(acceptGhostAnnotation)) {
				return null;
			}
			if (tr.docChanged || tr.selection) {
				return null;
			}
			return value;
		},
	});

const ghostDecorations = EditorView.decorations.compute(
	[ghostSuggestionField],
	(state): DecorationSet => {
		const ghost = state.field(ghostSuggestionField, false);
		if (!ghost || !ghost.text) return Decoration.none;
		const pos = Math.max(0, Math.min(ghost.pos, state.doc.length));
		return Decoration.set([
			Decoration.widget({
				widget: new InlineGhostWidget(ghost.text),
				side: 1,
			}).range(pos),
		]);
	},
);

export function createInlineGhostExtension(
	onManualTrigger?: () => void,
): Extension {
	return [
		ghostSuggestionField,
		ghostDecorations,
		Prec.highest(
			keymap.of([
				{
					key: "Tab",
					run(view) {
						const ghost = view.state.field(ghostSuggestionField, false);
						if (!ghost || !ghost.text) return false;
						const pos = Math.max(0, Math.min(ghost.pos, view.state.doc.length));
						view.dispatch({
							changes: { from: pos, to: pos, insert: ghost.text },
							selection: { anchor: pos + ghost.text.length },
							annotations: acceptGhostAnnotation.of(true),
						});
						return true;
					},
				},
				{
					key: "Escape",
					run(view) {
						const ghost = view.state.field(ghostSuggestionField, false);
						if (!ghost) return false;
						view.dispatch({ effects: setGhostSuggestionEffect.of(null) });
						return true;
					},
				},
				{
					key: "Alt-\\",
					run() {
						onManualTrigger?.();
						return true;
					},
				},
			]),
		),
	];
}
