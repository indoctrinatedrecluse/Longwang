import { cpp } from "@codemirror/lang-cpp";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { sql } from "@codemirror/lang-sql";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { tags } from "@lezer/highlight";

export interface LanguageResolution {
	languageId: string;
	label: string;
	extension: Extension;
}

export function resolveLanguage(filePath: string): LanguageResolution {
	const lower = filePath.toLowerCase();
	const dot = lower.lastIndexOf(".");
	const ext = dot >= 0 ? lower.slice(dot + 1) : "";

	switch (ext) {
		case "ts":
			return {
				languageId: "typescript",
				label: "TypeScript",
				extension: javascript({ typescript: true }),
			};
		case "tsx":
			return {
				languageId: "tsx",
				label: "TypeScript JSX",
				extension: javascript({ typescript: true, jsx: true }),
			};
		case "js":
		case "mjs":
		case "cjs":
			return {
				languageId: "javascript",
				label: "JavaScript",
				extension: javascript(),
			};
		case "jsx":
			return {
				languageId: "jsx",
				label: "JavaScript JSX",
				extension: javascript({ jsx: true }),
			};
		case "cpp":
		case "cc":
		case "cxx":
		case "hpp":
		case "hxx":
			return { languageId: "cpp", label: "C++23", extension: cpp() };
		case "c":
		case "h":
			return { languageId: "c", label: "C / Header", extension: cpp() };
		case "py":
			return { languageId: "python", label: "Python", extension: python() };
		case "rs":
			return { languageId: "rust", label: "Rust", extension: rust() };
		case "json":
		case "jsonc":
			return { languageId: "json", label: "JSON", extension: json() };
		case "html":
		case "htm":
			return { languageId: "html", label: "HTML", extension: html() };
		case "css":
		case "scss":
			return { languageId: "css", label: "CSS", extension: css() };
		case "md":
		case "mdx":
			return { languageId: "markdown", label: "Markdown", extension: markdown() };
		case "sql":
			return { languageId: "sql", label: "SQL", extension: sql() };
		case "yml":
		case "yaml":
			return { languageId: "yaml", label: "YAML", extension: yaml() };
		case "wren":
			return {
				languageId: "wren",
				label: "Wren Script",
				extension: javascript(),
			};
		default:
			return { languageId: "plaintext", label: "Plain Text", extension: [] };
	}
}

export const abyssalHighlightStyle = syntaxHighlighting(
	HighlightStyle.define([
		{ tag: tags.keyword, color: "#38bdf8", fontWeight: "600" },
		{
			tag: [tags.name, tags.deleted, tags.character, tags.macroName],
			color: "#dbe7f3",
		},
		{ tag: [tags.function(tags.variableName), tags.labelName], color: "#2dd4bf" },
		{
			tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)],
			color: "#f59e0b",
		},
		{ tag: [tags.definition(tags.name), tags.separator], color: "#e2e8f0" },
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
			color: "#fbbf24",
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
			color: "#67e8f9",
		},
		{ tag: [tags.meta, tags.comment], color: "#64748b", fontStyle: "italic" },
		{ tag: tags.string, color: "#86efac" },
		{ tag: tags.invalid, color: "#fb7185", textDecoration: "underline" },
	]),
);
