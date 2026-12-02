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
import { brainfuck } from "@codemirror/legacy-modes/mode/brainfuck";
import { dart, kotlin, scala } from "@codemirror/legacy-modes/mode/clike";
import { clojure } from "@codemirror/legacy-modes/mode/clojure";
import { cmake } from "@codemirror/legacy-modes/mode/cmake";
import { d } from "@codemirror/legacy-modes/mode/d";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { erlang } from "@codemirror/legacy-modes/mode/erlang";
import { fortran } from "@codemirror/legacy-modes/mode/fortran";
import { gas } from "@codemirror/legacy-modes/mode/gas";
import { haskell } from "@codemirror/legacy-modes/mode/haskell";
import { julia } from "@codemirror/legacy-modes/mode/julia";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { oCaml } from "@codemirror/legacy-modes/mode/mllike";
import { nsis } from "@codemirror/legacy-modes/mode/nsis";
import { octave } from "@codemirror/legacy-modes/mode/octave";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { protobuf } from "@codemirror/legacy-modes/mode/protobuf";
import { r } from "@codemirror/legacy-modes/mode/r";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { sass } from "@codemirror/legacy-modes/mode/sass";
import { simpleMode } from "@codemirror/legacy-modes/mode/simple-mode";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { verilog } from "@codemirror/legacy-modes/mode/verilog";
import { vhdl } from "@codemirror/legacy-modes/mode/vhdl";
import { wast } from "@codemirror/legacy-modes/mode/wast";
import { xml } from "@codemirror/legacy-modes/mode/xml";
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

const zigMode = simpleMode({
	start: [
		{ regex: /"(?:[^\\]|\\.)*?(?:"|$)/, token: "string" },
		{ regex: /'(?:[^\\']|\\.)'/, token: "string" },
		{ regex: /\\\\.*$/, token: "string" },
		{
			regex:
				/\b(?:const|var|fn|pub|return|if|else|while|for|switch|break|continue|defer|errdefer|try|catch|orelse|struct|enum|union|error|comptime|inline|noinline|export|extern|packed|test|usingnamespace|and|or|unreachable|async|await|resume|suspend)\b/,
			token: "keyword",
		},
		{
			regex:
				/\b(?:void|bool|noreturn|anyerror|anytype|type|comptime_int|comptime_float|usize|isize|u8|u16|u32|u64|u128|i8|i16|i32|i64|i128|f16|f32|f64|f80|f128|true|false|null|undefined)\b/,
			token: "atom",
		},
		{ regex: /@[A-Za-z_]\w*/, token: "builtin" },
		{ regex: /0x[a-fA-F0-9_]+|0b[01_]+|0o[0-7_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?[\d_]+)?/, token: "number" },
		{ regex: /\/\/.*/, token: "comment" },
	],
	languageData: { commentTokens: { line: "//" } },
});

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
	// v0.5.0 Expanded Common & Uncommon Languages
	zig: () => StreamLanguage.define(zigMode),
	swift: () => StreamLanguage.define(swift),
	dart: () => StreamLanguage.define(dart),
	scala: () => StreamLanguage.define(scala),
	r: () => StreamLanguage.define(r),
	julia: () => StreamLanguage.define(julia),
	octave: () => StreamLanguage.define(octave),
	haskell: () => StreamLanguage.define(haskell),
	ocaml: () => StreamLanguage.define(oCaml),
	erlang: () => StreamLanguage.define(erlang),
	clojure: () => StreamLanguage.define(clojure),
	d: () => StreamLanguage.define(d),
	fortran: () => StreamLanguage.define(fortran),
	perl: () => StreamLanguage.define(perl),
	verilog: () => StreamLanguage.define(verilog),
	vhdl: () => StreamLanguage.define(vhdl),
	gas: () => StreamLanguage.define(gas),
	wast: () => StreamLanguage.define(wast),
	xml: () => StreamLanguage.define(xml),
	dockerfile: () => StreamLanguage.define(dockerFile),
	protobuf: () => StreamLanguage.define(protobuf),
	stex: () => StreamLanguage.define(stex),
	nsis: () => StreamLanguage.define(nsis),
	sass: () => StreamLanguage.define(sass),
	diff: () => StreamLanguage.define(diff),
	brainfuck: () => StreamLanguage.define(brainfuck),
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
	scss: { languageId: "css", label: "SCSS", grammarId: "css" },
	sass: { languageId: "sass", label: "Sass", grammarId: "sass" },
	md: { languageId: "markdown", label: "Markdown", grammarId: "markdown" },
	mdx: { languageId: "markdown", label: "Markdown", grammarId: "markdown" },
	sql: { languageId: "sql", label: "SQL", grammarId: "sql" },
	yml: { languageId: "yaml", label: "YAML", grammarId: "yaml" },
	yaml: { languageId: "yaml", label: "YAML", grammarId: "yaml" },
	cmake: { languageId: "cmake", label: "CMake", grammarId: "cmake" },
	sh: { languageId: "shell", label: "Shell / Bash", grammarId: "shell" },
	bash: { languageId: "shell", label: "Shell / Bash", grammarId: "shell" },
	zsh: { languageId: "shell", label: "Zsh", grammarId: "shell" },
	ps1: { languageId: "powershell", label: "PowerShell", grammarId: "powershell" },
	psm1: { languageId: "powershell", label: "PowerShell", grammarId: "powershell" },
	toml: { languageId: "toml", label: "TOML", grammarId: "toml" },
	kt: { languageId: "kotlin", label: "Kotlin", grammarId: "kotlin" },
	kts: { languageId: "kotlin", label: "Kotlin Script", grammarId: "kotlin" },
	rb: { languageId: "ruby", label: "Ruby", grammarId: "ruby" },
	rake: { languageId: "ruby", label: "Ruby", grammarId: "ruby" },
	wren: { languageId: "wren", label: "Wren Script", grammarId: "wren" },
	// Expanded Languages
	zig: { languageId: "zig", label: "Zig", grammarId: "zig" },
	swift: { languageId: "swift", label: "Swift", grammarId: "swift" },
	dart: { languageId: "dart", label: "Dart / Flutter", grammarId: "dart" },
	scala: { languageId: "scala", label: "Scala", grammarId: "scala" },
	sc: { languageId: "scala", label: "Scala Script", grammarId: "scala" },
	r: { languageId: "r", label: "R Statistical", grammarId: "r" },
	rmd: { languageId: "r", label: "R Markdown", grammarId: "r" },
	jl: { languageId: "julia", label: "Julia", grammarId: "julia" },
	m: { languageId: "octave", label: "Octave / MATLAB", grammarId: "octave" },
	hs: { languageId: "haskell", label: "Haskell", grammarId: "haskell" },
	lhs: { languageId: "haskell", label: "Literate Haskell", grammarId: "haskell" },
	ml: { languageId: "ocaml", label: "OCaml", grammarId: "ocaml" },
	mli: { languageId: "ocaml", label: "OCaml Interface", grammarId: "ocaml" },
	erl: { languageId: "erlang", label: "Erlang", grammarId: "erlang" },
	hrl: { languageId: "erlang", label: "Erlang Header", grammarId: "erlang" },
	clj: { languageId: "clojure", label: "Clojure", grammarId: "clojure" },
	cljs: { languageId: "clojure", label: "ClojureScript", grammarId: "clojure" },
	edn: { languageId: "clojure", label: "EDN / Clojure", grammarId: "clojure" },
	d: { languageId: "d", label: "D Language", grammarId: "d" },
	f90: { languageId: "fortran", label: "Fortran 90+", grammarId: "fortran" },
	f95: { languageId: "fortran", label: "Fortran 95", grammarId: "fortran" },
	f03: { languageId: "fortran", label: "Fortran 2003", grammarId: "fortran" },
	pl: { languageId: "perl", label: "Perl", grammarId: "perl" },
	pm: { languageId: "perl", label: "Perl Module", grammarId: "perl" },
	v: { languageId: "verilog", label: "Verilog", grammarId: "verilog" },
	sv: { languageId: "verilog", label: "SystemVerilog", grammarId: "verilog" },
	vhd: { languageId: "vhdl", label: "VHDL", grammarId: "vhdl" },
	vhdl: { languageId: "vhdl", label: "VHDL", grammarId: "vhdl" },
	s: { languageId: "asm", label: "Assembly (GAS)", grammarId: "gas" },
	asm: { languageId: "asm", label: "Assembly (x86)", grammarId: "gas" },
	wat: { languageId: "wast", label: "WebAssembly Text", grammarId: "wast" },
	wast: { languageId: "wast", label: "WebAssembly Text", grammarId: "wast" },
	xml: { languageId: "xml", label: "XML", grammarId: "xml" },
	svg: { languageId: "xml", label: "SVG / XML", grammarId: "xml" },
	csproj: { languageId: "xml", label: "MSBuild / XML", grammarId: "xml" },
	dockerfile: { languageId: "dockerfile", label: "Dockerfile", grammarId: "dockerfile" },
	proto: { languageId: "protobuf", label: "Protocol Buffers", grammarId: "protobuf" },
	tex: { languageId: "stex", label: "LaTeX / TeX", grammarId: "stex" },
	sty: { languageId: "stex", label: "LaTeX Style", grammarId: "stex" },
	nsi: { languageId: "nsis", label: "NSIS Installer", grammarId: "nsis" },
	nsh: { languageId: "nsis", label: "NSIS Header", grammarId: "nsis" },
	diff: { languageId: "diff", label: "Unified Diff", grammarId: "diff" },
	patch: { languageId: "diff", label: "Patch Diff", grammarId: "diff" },
	bf: { languageId: "brainfuck", label: "Brainfuck", grammarId: "brainfuck" },
	b: { languageId: "brainfuck", label: "Brainfuck", grammarId: "brainfuck" },
};

export function grammarForId(grammarId: string): Extension {
	return GRAMMAR_FACTORIES[grammarId]?.() ?? [];
}

export function resolveLanguage(
	filePath: string,
	resolvedGrammars?: Record<string, ResolvedGrammarBinding>,
	overrideLanguageId?: string | null,
): LanguageResolution {
	if (overrideLanguageId) {
		const hit = Object.values(FALLBACK_EXTENSIONS).find(
			(f) => f.languageId === overrideLanguageId,
		);
		if (hit) {
			return {
				languageId: hit.languageId,
				label: `${hit.label} (Manual)`,
				extension: grammarForId(hit.grammarId),
			};
		}
		if (overrideLanguageId === "plaintext") {
			return { languageId: "plaintext", label: "Plain Text", extension: [] };
		}
	}

	const lower = filePath.toLowerCase();
	const base = lower.split(/[/\\]/).pop() ?? "";
	const dot = base.lastIndexOf(".");
	const ext =
		base === "cmakelists.txt"
			? "cmake"
			: base === "dockerfile" || base.startsWith("dockerfile.")
				? "dockerfile"
				: dot >= 0
					? base.slice(dot + 1)
					: "";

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
		{ tag: tags.invalid, color: "#fb7185" },
	]),
);
