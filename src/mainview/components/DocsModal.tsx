import { BookOpen, Search, Terminal, X } from "lucide-solid";
import { For, Show, createEffect, createMemo, createSignal, onMount } from "solid-js";
import type { ExtensionResolutionSummary } from "../../shared/extensionTypes";
import type { ToolchainResolutionReport } from "../../shared/toolchainTypes";
import { wireDialogLightDismiss } from "../lib/dialogUtils";

export interface DocsModalProps {
	open: boolean;
	extensionResolution: ExtensionResolutionSummary;
	toolchainReport: ToolchainResolutionReport | null;
	onOpenCommandPalette: () => void;
	onOpenExtensionManager: () => void;
	onClose: () => void;
}

interface DocSection {
	id: string;
	category: string;
	title: string;
	summary: string;
	details: string[];
	keywords: string[];
}

const STATIC_DOCS: DocSection[] = [
	{
		id: "workspace-memory",
		category: "Workspace & Editor",
		title: "Per-Workspace Remembrance & Deferred Parsing",
		summary:
			"Each workspace folder remembers its open file tabs and active buffer independently in bun:sqlite.",
		details: [
			"Opening, switching, or closing a workspace folder automatically saves all dirty buffers (`Ctrl+S` / `Ctrl+Shift+S`), stores that folder's open tabs in `workspace_sessions`, closes tabs belonging to other workspaces, and restores tabs saved for the newly opened folder.",
			"Use `File -> Close Workspace Folder` or the Command Palette (`Ctrl+K`) to close a workspace cleanly and return to Recent Realms.",
			"Syntax highlighting and diagnostics wait briefly after launch/open so incremental Lezer trees settle cleanly without flashing premature red underlines.",
		],
		keywords: ["workspace", "remember", "autosave", "close", "sqlite", "tabs", "syntax", "red underline"],
	},
	{
		id: "cpp-ide",
		category: "C++23 IDE (Dragon Kiln)",
		title: "Dragon Kiln PRO Mode, CMake, GDB Debugger & ASM Explorer",
		summary:
			"Full-featured C/C++23 development suite powered by auto-discovered MSVC, Clang++, MinGW g++, CMake, Ninja, CTest, GDB/MI, and c++filt.",
		details: [
			"Switch between `Polyglot` and `C++23 IDE` in the top titlebar to activate the floating Dragon Kiln PRO HUD.",
			"**GDB/MI Step Debugger (`Shift+F5`)**: Click in the editor gutter left of line numbers to place red breakpoint orbs. Supports Continue, Step Over, Step Into, Step Out, Call Stack navigation, Locals, and live Watch Expression evaluation (`-data-evaluate-expression`). Requires `gdb.exe` (e.g. MinGW / MSYS2).",
			"**ASM & Include Explorer**: Compiles the active C++ buffer to Intel x64 Assembly (`-S -masm=intel` / MSVC `/FAs`) with `c++filt` demangling or Preprocessed source (`-E`) across `-O0`..`-O3` optimization levels.",
			"**C++23 STL & Header Intelligence**: Provides C++23 STL (`std::expected`, `std::jthread`, `std::print`), `#include <...>` / workspace header completion, hover docs, `F12` symbol jump, `Alt+O` Header/Source toggle, and `+ H/CPP Pair` creation.",
		],
		keywords: ["cpp", "c++", "cmake", "msvc", "mingw", "clang", "gdb", "debug", "breakpoint", "assembly", "asm", "f12", "f5"],
	},
	{
		id: "tui-terminal",
		category: "Terminal & TUI",
		title: "Four Seas ConPTY & Full-Screen TUI Support (@xterm/xterm)",
		summary:
			"Hardware-backed Windows PseudoConsole wired to xterm.js supporting full interactive TUIs, mouse & arrow-key navigation, and alternate screen buffers.",
		details: [
			"Launch interactive TUI tools directly inside the ConPTY TUI panel — such as `ir pmon`, `ir nettop`, `ir edit`, `ir fm`, `vim`, or PowerShell CLI tools.",
			"When focus is inside the terminal pane, keyboard shortcuts (`Ctrl+S` to save in `ir edit`, arrow keys, `Esc`, `q`, `Tab`, `Ctrl+C`, `F1`–`F10`) pass directly through to the ConPTY TUI rather than triggering outer editor shortcuts.",
			"Quick clickable TUI keys (`^C`, `Esc`, `^S`, `q`) are also pinned in the terminal bar, alongside a live Shell Profile switcher (`pwsh`, Windows PowerShell, `cmd.exe`, Git Bash, MSYS2, Cygwin, WSL).",
		],
		keywords: ["terminal", "tui", "conpty", "xterm", "ir", "pmon", "nettop", "edit", "keys", "ctrl+c", "esc", "pwsh", "cygwin", "git bash"],
	},
	{
		id: "extensions-conflicts",
		category: "Extensions & Licensing",
		title: "Modular Language Packs, UI Extensions, Conflict Engine & License Gating",
		summary:
			"Languages (C++, Rust, Go, Java, C#, Python, JS/TS, Elixir, Lua) and UI modules (Minimap, Diff Studio, Git SCM, GDB, ASM Explorer) live cleanly as discrete extensions.",
		details: [
			"Disable or lock a language pack in Extension Manager (`Ctrl+Shift+X`) to immediately gate off its syntax grammar, LSP launch, completions, and runner execution.",
			"**Conflict Resolution Engine**: Resolves overlapping `language`, `grammar`, `ui-slot`, `command`, `snippet`, `capability`, and `keybinding` contributions across built-in modules, user `.lwext.json` packs, and native C++23 `.dll` plugins using configurable priority strategies (`user-first`, `native-first`, `builtin-first`) plus SQLite-pinned per-conflict overrides.",
		],
		keywords: ["extension", "lwext", "dll", "conflict", "license", "pro", "gate", "rust", "go", "java", "elixir", "lua", "python", "csharp"],
	},
	{
		id: "ui-features",
		category: "UI Extensions & Themes",
		title: "Minimap, Merge Diff Studio, Git SCM, Wren Oracles & Loro CRDT",
		summary:
			"IDE-grade visual utilities integrated into a customizable `.lwtheme` & Still/Video backdrop palace.",
		details: [
			"**Jade Scroll Minimap (`Alt+M`)**: Real CodeMirror 6 document overview map (`@replit/codemirror-minimap`).",
			"**Mirror Tide Diff Studio (`Alt+D`)**: Side-by-side CodeMirror MergeView (`@codemirror/merge`) comparing your live buffer against Disk, Git `HEAD`, or saved Loro CRDT Pearl checkpoints.",
			"**East Sea Git SCM (`Ctrl+Shift+G`)**: Live `git status`, file staging/unstaging, commits, diff view, and recent commit log.",
			"**Wren 0.4.0 VM & Loro CRDT**: Run live Wren buffer-transforming macros (and save presets to SQLite), or capture/restore Loro CRDT snapshots.",
			"**Backdrops & Themes (`Ctrl+,`)**: Still-by-default palace stage with one-click `Still` / `Video` toggle & cycling, plus full custom `.lwtheme` color editing.",
		],
		keywords: ["minimap", "diff", "merge", "git", "wren", "loro", "crdt", "theme", "lwtheme", "backdrop", "still", "video"],
	},
	{
		id: "shortcuts",
		category: "Keyboard Shortcuts",
		title: "Global & C++ IDE Keybindings",
		summary: "Primary keyboard navigation for Polyglot and Dragon Kiln modes.",
		details: [
			"`Ctrl+K` / `F1` — Unified Command Palette (`>`, `/`, `@`, `:` modes)",
			"`Ctrl+P` — Quick Open workspace file · `Ctrl+G` — Go to Line · `Ctrl+Shift+O` — Symbol Outline",
			"`Ctrl+S` / `Ctrl+Shift+S` — Save buffer / Save all dirty buffers",
			"`Ctrl+Shift+B` — Build CMake Project · `F5` — Compile & Run C++ File · `Ctrl+F5` — Polyglot Runner",
			"`Shift+F5` — Start GDB/MI Debugger · `F12` — C++ Workspace Definition · `Alt+O` — Switch H/CPP",
			"`Alt+M` — Toggle Minimap · `Alt+D` — Diff Studio · `Ctrl+Shift+G` — Git SCM · `Ctrl+Shift+X` — Extensions",
		],
		keywords: ["shortcut", "keybinding", "ctrl", "alt", "f5", "f12", "f1"],
	},
];

export default function DocsModal(props: DocsModalProps) {
	let dialogEl!: HTMLDialogElement;
	let searchInputEl!: HTMLInputElement;
	const [query, setQuery] = createSignal("");
	const [activeCat, setActiveCat] = createSignal("All");

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			dialogEl.showModal();
			queueMicrotask(() => searchInputEl?.focus());
		} else if (!props.open && dialogEl.open) {
			dialogEl.close();
		}
	});

	const dynamicDocs = createMemo<DocSection[]>(() => {
		const sections: DocSection[] = [...STATIC_DOCS];
		const langs = props.extensionResolution.resolvedLanguages;
		sections.push({
			id: "live-languages",
			category: "Live Telemetry",
			title: `Active Language Extensions (${langs.length})`,
			summary:
				"Currently active & entitled language packs registered in the Conflict Resolution Engine.",
			details: langs.map(
				(l) =>
					`**${l.name}** (\`${l.id}\`) — Extensions: ${l.fileExtensions.map((e) => `.${e}`).join(", ")} · Owner: \`${l.extensionId}\`${l.lspServerCommand ? ` · LSP: \`${l.lspServerCommand}\`` : ""}`,
			),
			keywords: langs.flatMap((l) => [l.id, l.name.toLowerCase(), ...l.fileExtensions]),
		});

		const tc = props.toolchainReport;
		if (tc) {
			sections.push({
				id: "live-toolchains",
				category: "Live Telemetry",
				title: `Detected Host Compilers & Shells (${tc.compilers.length} compilers, ${tc.shells.length} shells)`,
				summary:
					"Automatically discovered compilers, runtimes, and ConPTY shell profiles on this machine.",
				details: [
					...tc.compilers.map(
						(c) => `Compiler **${c.name}** [${c.source}]: \`${c.cxxPath}\` (${c.version})`,
					),
					...tc.shells.map(
						(s) => `Shell **${s.name}** [${s.source}]: \`${s.executablePath}\``,
					),
					...tc.languageToolchains.map(
						(lt) => `Runtime **${lt.languageId}** (${lt.name}): \`${lt.executablePath}\``,
					),
				],
				keywords: [
					"compiler",
					"shell",
					"toolchain",
					...tc.compilers.map((c) => c.name.toLowerCase()),
					...tc.shells.map((s) => s.name.toLowerCase()),
				],
			});
		}
		return sections;
	});

	const categories = createMemo(() => {
		const cats = new Set<string>(["All"]);
		for (const d of dynamicDocs()) cats.add(d.category);
		return [...cats];
	});

	const filteredDocs = createMemo(() => {
		const q = query().trim().toLowerCase();
		const cat = activeCat();
		return dynamicDocs().filter((d) => {
			if (cat !== "All" && d.category !== cat) return false;
			if (!q) return true;
			const haystack = [
				d.category,
				d.title,
				d.summary,
				...d.details,
				...d.keywords,
			]
				.join(" ")
				.toLowerCase();
			return q.split(/\s+/).every((tok) => haystack.includes(tok));
		});
	});

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-docs-modal-title"
			{...({ closedby: "any" } as any)}
			class="w-[860px] max-w-[95vw] h-[82vh] mx-auto mt-[7vh] overflow-hidden lw-corner-ornament"
		>
			{/* Header */}
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5">
					<div class="w-6 h-6 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-xs font-bold">
						典
					</div>
					<div>
						<h1 id="lw-docs-modal-title" class="text-sm font-semibold flex items-center gap-1.5">
							<BookOpen class="w-4 h-4 text-[var(--lw-jade)]" />
							<span>Longwang Documentation &amp; Live Reference Guide</span>
						</h1>
						<div class="text-[10.5px] text-[var(--lw-muted)]">
							Search features, C++23 IDE workflows, TUI controls, shortcuts &amp; live detected toolchains
						</div>
					</div>
				</div>
				<form method="dialog">
					<button
						type="submit"
						aria-label="Close Documentation Modal"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			{/* Search Bar */}
			<div class="px-4 py-2.5 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)] space-y-2 shrink-0">
				<div class="relative flex items-center">
					<Search class="w-4 h-4 text-[var(--lw-amber)] absolute left-2.5 pointer-events-none" />
					<input
						ref={searchInputEl}
						type="search"
						value={query()}
						onInput={(e) => setQuery(e.currentTarget.value)}
						placeholder="Search docs (e.g. 'gdb', 'ir pmon', 'rust', 'workspace', 'F5', 'license')..."
						aria-label="Search Longwang documentation"
						class="w-full pl-9 pr-3 py-1.5 text-xs rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
					/>
				</div>
				<div class="flex flex-wrap gap-1">
					<For each={categories()}>
						{(cat) => (
							<button
								type="button"
								onClick={() => setActiveCat(cat)}
								class={`px-2 py-0.5 text-[10.5px] rounded border transition-colors ${
									activeCat() === cat
										? "border-[var(--lw-jade)] bg-[color-mix(in_srgb,var(--lw-jade)_18%,transparent)] text-[var(--lw-jade)] font-semibold"
										: "border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
								}`}
							>
								{cat}
							</button>
						)}
					</For>
				</div>
			</div>

			{/* Results Body */}
			<div class="flex-1 overflow-y-auto lw-scroll p-4 space-y-3 bg-[var(--lw-bg-void)]">
				<Show
					when={filteredDocs().length > 0}
					fallback={
						<div class="p-6 text-center text-xs text-[var(--lw-muted)]">
							No documentation sections matched "{query()}".
						</div>
					}
				>
					<For each={filteredDocs()}>
						{(sec) => (
							<article class="p-3.5 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] space-y-2">
								<div class="flex items-center justify-between gap-2">
									<h2 class="text-xs font-semibold text-[var(--lw-text)]">
										{sec.title}
									</h2>
									<span class="px-1.5 py-0.5 text-[9.5px] font-mono-code rounded border border-[var(--lw-amber)]/40 text-[var(--lw-amber)] shrink-0">
										{sec.category}
									</span>
								</div>
								<p class="text-[11.5px] text-[var(--lw-jade)]">{sec.summary}</p>
								<ul class="space-y-1 text-[11px] text-[var(--lw-muted)] list-disc pl-4">
									<For each={sec.details}>
										{(line) => <li class="leading-relaxed">{line}</li>}
									</For>
								</ul>
							</article>
						)}
					</For>
				</Show>
			</div>

			{/* Footer Quick Actions */}
			<div class="px-4 py-2 border-t border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between text-[11px] shrink-0">
				<span class="text-[var(--lw-muted)] font-mono-code">
					Showing {filteredDocs().length} topic(s)
				</span>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onClick={() => {
							props.onClose();
							props.onOpenExtensionManager();
						}}
						class="px-2.5 py-1 rounded lw-btn-theme flex items-center gap-1"
					>
						<span>Open Extension Manager</span>
					</button>
					<button
						type="button"
						onClick={() => {
							props.onClose();
							props.onOpenCommandPalette();
						}}
						class="px-2.5 py-1 rounded bg-[var(--lw-amber)] text-[#140802] font-semibold flex items-center gap-1"
					>
						<Terminal class="w-3 h-3" />
						<span>Command Palette</span>
					</button>
				</div>
			</div>
		</dialog>
	);
}
