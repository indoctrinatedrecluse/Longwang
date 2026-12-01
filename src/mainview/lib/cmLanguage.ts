import { cpp } from "@codemirror/lang-cpp";
import { css } from "@codemirror/lang-css";
import { go } from "@codemirror/lang-go";
import { html } from "@codemirror/lang-html";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { sql } from "@codemirror/lang-sql";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { kotlin } from "@codemirror/legacy-modes/mode/clike";
import { cmake } from "@codemirror/legacy-modes/mode/cmake";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import type { Extension } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import { csharp } from "@replit/codemirror-lang-csharp";
import { elixir } from "codemirror-lang-elixir";
import type { ResolvedGrammarBinding } from "../../shared/extensionTypes";

export interface LanguageResolution {
	languageId: string;
	label: string;
	extension: Extension;
	gatedOff?: boolean;
}

const GRAMMAR_FACTORIES: Record<string, () => Extension> = {
	cpp: () => cpp(),
	c: () => cpp(),
	rust: () => rust(),
	go: () => go(),
	java: () => java(),
	csharp: () => csharp(),
	python: () => python(),
	elixir: () => elixir(),
	lua: () => StreamLanguage.define(lua),
	typescript: () => javascript({ typescript: true }),
	tsx: () => javascript({ typescript: true, jsx: true }),
	javascript: () => javascript(),
	jsx: () => javascript({ jsx: true }),
	html: () => html(),
	css: () => css(),
	json: () => json(),
	sql: () => sql(),
	yaml: () => yaml(),
	markdown: () => markdown(),
	cmake: () => StreamLanguage.define(cmake),
	shell: () => StreamLanguage.define(shell),
	powershell: () => StreamLanguage.define(powerShell),
	toml: () => StreamLanguage.define(toml),
	ruby: () => StreamLanguage.define(ruby),
	kotlin: () => StreamLanguage.define(kotlin),
	wren: () => javascript(),
};

const FALLBACK_EXTENSIONS: Record<
	string,
	{ languageId: string; label: string; grammarId: string }
> = {
	ts: { languageId: "typescript", label: "TypeScript", grammarId: "typescript" },
	tsx: { languageId: "tsx", label: "TypeScript JSX", grammarId: "tsx" },
	js: { languageId: "javascript", label: "JavaScript", grammarId: "javascript" },
	mjs: { languageId: "javascript", label: "JavaScript", grammarId: "javascript" },
	cjs: { languageId: "javascript", label: "JavaScript", grammarId: "javascript" },
	jsx: { languageId: "jsx", label: "JavaScript JSX", grammarId: "jsx" },
	cpp: { languageId: "cpp", label: "C++23", grammarId: "cpp" },
	cc: { languageId: "cpp", label: "C++23", grammarId: "cpp" },
	cxx: { languageId: "cpp", label: "C++23", grammarId: "cpp" },
	hpp: { languageId: "cpp", label: "C++23", grammarId: "cpp" },
	hxx: { languageId: "cpp", label: "C++23", grammarId: "cpp" },
	c: { languageId: "c", label: "C17 / Header", grammarId: "cpp" },
	h: { languageId: "c", label: "C / Header", grammarId: "cpp" },
	rs: { languageId: "rust", label: "Rust", grammarId: "rust" },
	go: { languageId: "go", label: "Go", grammarId: "go" },
	java: { languageId: "java", label: "Java", grammarId: "java" },
	cs: { languageId: "csharp", label: "C# (.NET)", grammarId: "csharp" },
	py: { languageId: "python", label: "Python", grammarId: "python" },
	ex: { languageId: "elixir", label: "Elixir", grammarId: "elixir" },
	exs: { languageId: "elixir", label: "Elixir", grammarId: "elixir" },
	lua: { languageId: "lua", label: "Lua", grammarId: "lua" },
	json: { languageId: "json", label: "JSON", grammarId: "json" },
	jsonc: { languageId: "json", label: "JSON", grammarId: "json" },
	html: { languageId: "html", label: "HTML", grammarId: "html" },
	htm: { languageId: "html", label: "HTML", grammarId: "html" },
	css: { languageId: "css", label: "CSS", grammarId: "css" },
	scss: { languageId: "css", label: "CSS", grammarId: "css" },
	md: { languageId: "markdown", label: "Markdown", grammarId: "markdown" },
	mdx: { languageId: "markdown", label: "Markdown", grammarId: "markdown" },
	sql: { languageId: "sql", label: "SQL", grammarId: "sql" },
	yml: { languageId: "yaml", label: "YAML", grammarId: "yaml" },
	yaml: { languageId: "yaml", label: "YAML", grammarId: "yaml" },
	cmake: { languageId: "cmake", label: "CMake", grammarId: "cmake" },
	sh: { languageId: "shell", label: "Shell / Bash", grammarId: "shell" },
	bash: { languageId: "shell", label: "Shell / Bash", grammarId: "shell" },
	ps1: { languageId: "powershell", label: "PowerShell", grammarId: "powershell" },
	toml: { languageId: "toml", label: "TOML", grammarId: "toml" },
	kt: { languageId: "kotlin", label: "Kotlin", grammarId: "kotlin" },
	rb: { languageId: "ruby", label: "Ruby", grammarId: "ruby" },
	wren: { languageId: "wren", label: "Wren Script", grammarId: "wren" },
};

export function grammarForId(grammarId: string): Extension {
	return GRAMMAR_FACTORIES[grammarId]?.() ?? [];
}

export function resolveLanguage(
	filePath: string,
	resolvedGrammars?: Record<string, ResolvedGrammarBinding>,
): LanguageResolution {
	const lower = filePath.toLowerCase();
	const base = lower.split(/[/\\]/).pop() ?? "";
	const dot = base.lastIndexOf(".");
	const ext = base === "cmakelists.txt" ? "cmake" : dot >= 0 ? base.slice(dot + 1) : "";

	if (resolvedGrammars && Object.keys(resolvedGrammars).length > 0) {
		const extHit = resolvedGrammars[ext];
		if (extHit) {
			return {
				languageId: extHit.languageId,
				label: extHit.label,
				extension: grammarForId(extHit.grammarId),
			};
		}
		if (FALLBACK_EXTENSIONS[ext]) {
			return {
				languageId: "plaintext",
				label: `${FALLBACK_EXTENSIONS[ext].label} (Extension Disabled/Locked)`,
				extension: [],
				gatedOff: true,
			};
		}
		return { languageId: "plaintext", label: "Plain Text", extension: [] };
	}

	const fb = FALLBACK_EXTENSIONS[ext];
	if (fb) {
		return {
			languageId: fb.languageId,
			label: fb.label,
			extension: grammarForId(fb.grammarId),
		};
	}
	return { languageId: "plaintext", label: "Plain Text", extension: [] };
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
