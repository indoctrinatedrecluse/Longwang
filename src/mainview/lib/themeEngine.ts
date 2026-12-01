import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import type { LongwangTheme } from "../../shared/themeTypes";

export function applyThemeToDocument(theme: LongwangTheme): void {
	const root = document.documentElement;
	root.dataset.theme = theme.mode;
	root.style.colorScheme = theme.mode;

	const radiusPx =
		theme.radiusStyle === "sharp"
			? "4px"
			: theme.radiusStyle === "pill"
				? "12px"
				: "8px";
	root.style.setProperty("--lw-radius", radiusPx);

	const t = theme.tokens;
	root.style.setProperty("--lw-bg-void", t.bgVoid);
	root.style.setProperty("--lw-bg-panel", t.bgPanel);
	root.style.setProperty("--lw-bg-elevated", t.bgElevated);
	root.style.setProperty("--lw-border", t.border);
	root.style.setProperty("--lw-text", t.text);
	root.style.setProperty("--lw-muted", t.muted);
	root.style.setProperty("--lw-jade", t.jade);
	root.style.setProperty("--lw-amber", t.amber);
	root.style.setProperty("--lw-cinnabar", t.cinnabar);
	root.style.setProperty("--lw-scrollbar-thumb", t.scrollbarThumb);
	root.style.setProperty("--lw-scrollbar-track", t.scrollbarTrack);
	root.style.setProperty("--scrollbar-thumb", t.scrollbarThumb);
	root.style.setProperty("--scrollbar-track", t.scrollbarTrack);

	root.style.setProperty(
		"--lw-accent-glow",
		t.accentGlow ?? "rgba(45, 212, 191, 0.35)",
	);
	root.style.setProperty(
		"--lw-btn-bg",
		t.buttonBg ?? t.bgElevated,
	);
	root.style.setProperty(
		"--lw-btn-hover",
		t.buttonHoverBg ?? "rgba(45, 212, 191, 0.16)",
	);
	root.style.setProperty("--lw-btn-text", t.buttonText ?? t.text);
	root.style.setProperty("--lw-menu-bg", t.menuBg ?? t.bgPanel);
	root.style.setProperty("--lw-menu-border", t.menuBorder ?? t.border);
	root.style.setProperty(
		"--lw-menu-hover",
		t.menuHoverBg ?? "rgba(45, 212, 191, 0.16)",
	);
	root.style.setProperty(
		"--lw-win-btn-bg",
		t.winBtnBg ?? "rgba(255, 255, 255, 0.04)",
	);
	root.style.setProperty(
		"--lw-win-btn-hover",
		t.winBtnHoverBg ?? "rgba(45, 212, 191, 0.22)",
	);
	root.style.setProperty(
		"--lw-win-close-hover",
		t.winCloseHoverBg ?? "rgba(225, 29, 72, 0.85)",
	);
	root.style.setProperty(
		"--lw-seal-bg",
		t.sealBg ?? "linear-gradient(145deg, #e11d48, #9f1239)",
	);
	root.style.setProperty(
		"--lw-seal-border",
		t.sealBorder ?? "rgba(251, 191, 36, 0.6)",
	);
}

export function buildSyntaxExtension(theme: LongwangTheme): Extension {
	const s = theme.syntax;
	return syntaxHighlighting(
		HighlightStyle.define([
			{ tag: tags.keyword, color: s.keyword, fontWeight: "600" },
			{
				tag: [tags.name, tags.deleted, tags.character, tags.macroName],
				color: theme.tokens.text,
			},
			{
				tag: [tags.function(tags.variableName), tags.labelName],
				color: s.fn,
			},
			{
				tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)],
				color: s.number,
			},
			{
				tag: [tags.definition(tags.name), tags.separator],
				color: theme.tokens.text,
			},
			{
				tag: [
					tags.typeName,
					tags.className,
					tags.number,
					tags.changed,
					tags.annotation,
					tags.modifier,
					tags.self,
					tags.namespace,
				],
				color: s.type,
			},
			{
				tag: [
					tags.operator,
					tags.operatorKeyword,
					tags.url,
					tags.escape,
					tags.regexp,
					tags.link,
					tags.special(tags.string),
				],
				color: s.operator,
			},
			{ tag: [tags.meta, tags.comment], color: s.comment, fontStyle: "italic" },
			{ tag: tags.string, color: s.string },
			{ tag: tags.invalid, color: s.invalid, textDecoration: "underline" },
		]),
	);
}
