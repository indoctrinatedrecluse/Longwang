import {
	Braces,
	Command,
	FileCode2,
	Hash,
	Sparkles,
	X,
} from "lucide-solid";
import {
	For,
	Show,
	createEffect,
	createMemo,
	createSignal,
	onMount,
} from "solid-js";
import type { CppSymbolItem } from "../../shared/rpcSchema";
import { wireDialogLightDismiss } from "../lib/dialogUtils";

export type PaletteMode = "all" | "commands" | "files" | "symbols" | "line";

export interface PaletteCommand {
	id: string;
	category?: string;
	label: string;
	shortcut?: string;
	run: () => void;
}

export interface CommandPaletteProps {
	open: boolean;
	initialQuery: string;
	files: string[];
	workspaceRoot: string;
	commands: PaletteCommand[];
	symbols: CppSymbolItem[];
	activeFile: string | null;
	onOpenFile: (fullPath: string, line?: number) => void;
	onJumpLine: (line: number, col: number) => void;
	onClose: () => void;
}

interface PaletteRow {
	kind: "command" | "file" | "symbol" | "line";
	id: string;
	badge: string;
	label: string;
	detail?: string;
	shortcut?: string;
	run: () => void;
}

export default function CommandPalette(props: CommandPaletteProps) {
	let dialogEl!: HTMLDialogElement;
	let inputEl!: HTMLInputElement;
	const [query, setQuery] = createSignal("");
	const [selectedIdx, setSelectedIdx] = createSignal(0);

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	createEffect(() => {
		if (props.open) {
			setQuery(props.initialQuery);
			setSelectedIdx(0);
			if (!dialogEl.open) {
				dialogEl.showModal();
			}
			queueMicrotask(() => {
				inputEl?.focus();
				const len = inputEl?.value.length ?? 0;
				inputEl?.setSelectionRange(len, len);
			});
		} else if (dialogEl.open) {
			dialogEl.close();
		}
	});

	const detectedMode = createMemo<PaletteMode>(() => {
		const raw = query();
		if (raw.startsWith(">")) return "commands";
		if (raw.startsWith("@")) return "symbols";
		if (raw.startsWith(":")) return "line";
		if (raw.startsWith("/")) return "files";
		return "all";
	});

	const cleanFilter = createMemo(() => {
		const raw = query().trim();
		if (/^[>@:/]/.test(raw)) {
			return raw.slice(1).trim().toLowerCase();
		}
		return raw.toLowerCase();
	});

	const items = createMemo<PaletteRow[]>(() => {
		const mode = detectedMode();
		const q = cleanFilter();

		if (mode === "line") {
			const parts = q.split(":");
			const lineNum = Number(parts[0]);
			const colNum = parts[1] ? Number(parts[1]) : 1;
			if (Number.isFinite(lineNum) && lineNum >= 1) {
				return [
					{
						kind: "line",
						id: `line-${lineNum}`,
						badge: "LINE",
						label: `Jump to Line ${lineNum}, Column ${Number.isFinite(colNum) && colNum >= 1 ? colNum : 1}`,
						detail: props.activeFile?.split(/[/\\]/).pop() ?? "Active Buffer",
						shortcut: "Enter",
						run: () =>
							props.onJumpLine(
								lineNum,
								Number.isFinite(colNum) && colNum >= 1 ? colNum : 1,
							),
					},
				];
			}
			return [
				{
					kind: "line",
					id: "line-hint",
					badge: "LINE",
					label: "Type a line number (e.g. :42 or :42:10)",
					run: () => {},
				},
			];
		}

		if (mode === "symbols") {
			return props.symbols
				.filter((s) => !q || s.name.toLowerCase().includes(q))
				.slice(0, 40)
				.map((s, idx) => ({
					kind: "symbol",
					id: `sym-${idx}-${s.name}`,
					badge: s.kind.toUpperCase().slice(0, 4),
					label: s.name,
					detail: `:${s.line} · ${s.detail}`,
					run: () =>
						props.activeFile && props.onOpenFile(props.activeFile, s.line),
				}));
		}

		const cmdRows: PaletteRow[] = props.commands
			.filter((c) => !q || c.label.toLowerCase().includes(q))
			.map((c) => ({
				kind: "command",
				id: c.id,
				badge: c.category ?? "CMD",
				label: c.label,
				shortcut: c.shortcut,
				run: c.run,
			}));

		if (mode === "commands") {
			return cmdRows.slice(0, 35);
		}

		const fileRows: PaletteRow[] = props.files
			.filter((f) => !q || f.toLowerCase().includes(q))
			.slice(0, mode === "files" ? 45 : 18)
			.map((f) => ({
				kind: "file",
				id: `file-${f}`,
				badge: "FILE",
				label: f,
				run: () =>
					props.onOpenFile(`${props.workspaceRoot}/${f}`.replace(/\//g, "\\")),
			}));

		if (mode === "files") {
			return fileRows;
		}

		// Unified "all" mode: commands + files interleaved cleanly
		return [...cmdRows.slice(0, 12), ...fileRows].slice(0, 35);
	});

	function setModePrefix(prefix: string) {
		const stripped = query().replace(/^[>@:/]\s*/, "");
		setQuery(prefix ? `${prefix}${stripped}` : stripped);
		setSelectedIdx(0);
		inputEl?.focus();
	}

	function handleKeyDown(e: KeyboardEvent) {
		const list = items();
		if (e.key === "ArrowDown") {
			e.preventDefault();
			setSelectedIdx((i) => (list.length ? (i + 1) % list.length : 0));
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			setSelectedIdx((i) =>
				list.length ? (i - 1 + list.length) % list.length : 0,
			);
		} else if (e.key === "Enter" && list[selectedIdx()]) {
			e.preventDefault();
			const chosen = list[selectedIdx()];
			dialogEl.close();
			chosen.run();
		}
	}

	const modeTabs: Array<{ id: PaletteMode; label: string; prefix: string }> = [
		{ id: "all", label: "All", prefix: "" },
		{ id: "commands", label: "> Commands", prefix: ">" },
		{ id: "files", label: "/ Files", prefix: "/" },
		{ id: "symbols", label: "@ Symbols", prefix: "@" },
		{ id: "line", label: ": Line", prefix: ":" },
	];

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-palette-title"
			{...({ closedby: "any" } as any)}
			class="w-[680px] max-w-[94vw] max-h-[74vh] mx-auto mt-[10vh] overflow-hidden lw-corner-ornament"
		>
			<div class="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
				<Sparkles class="w-4 h-4 text-[var(--lw-amber)] shrink-0" />
				<h1 id="lw-palette-title" class="sr-only">
					Longwang Unified Command Palette
				</h1>
				<input
					ref={inputEl}
					type="text"
					autofocus
					value={query()}
					onInput={(e) => {
						setQuery(e.currentTarget.value);
						setSelectedIdx(0);
					}}
					onKeyDown={handleKeyDown}
					placeholder="Search files, >commands, @C++ symbols, or :line..."
					class="flex-1 bg-transparent text-sm text-[var(--lw-text)] focus:outline-none"
				/>
				<form method="dialog">
					<button
						type="submit"
						aria-label="Close palette"
						class="p-1 rounded-[var(--lw-radius)] hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			{/* Mode Quick-Switch Tabs */}
			<div class="px-3 py-1.5 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)] flex items-center gap-1.5 text-[11px]">
				<For each={modeTabs}>
					{(tab) => (
						<button
							type="button"
							onClick={() => setModePrefix(tab.prefix)}
							class={`px-2 py-0.5 rounded-[calc(var(--lw-radius)-2px)] font-mono-code transition-colors ${
								detectedMode() === tab.id
									? "bg-[var(--lw-btn-hover)] text-[var(--lw-jade)] border border-[var(--lw-jade)]/40 font-semibold"
									: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
							}`}
						>
							{tab.label}
						</button>
					)}
				</For>
			</div>

			<div class="overflow-y-auto lw-scroll p-2 max-h-[54vh] space-y-0.5">
				<For each={items()}>
					{(item, idx) => (
						<button
							type="button"
							onClick={() => {
								dialogEl.close();
								item.run();
							}}
							class={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[var(--lw-radius)] text-left text-xs transition-colors ${
								selectedIdx() === idx()
									? "bg-[var(--lw-menu-hover)] text-[var(--lw-jade)] border border-[var(--lw-jade)]/35"
									: "text-[var(--lw-text)] hover:bg-[var(--lw-bg-elevated)] border border-transparent"
							}`}
						>
							<div class="flex items-center gap-2.5 min-w-0">
								<Show when={item.kind === "file"}>
									<FileCode2 class="w-3.5 h-3.5 shrink-0 text-[var(--lw-muted)]" />
								</Show>
								<Show when={item.kind === "command"}>
									<Command class="w-3.5 h-3.5 shrink-0 text-[var(--lw-amber)]" />
								</Show>
								<Show when={item.kind === "symbol"}>
									<Braces class="w-3.5 h-3.5 shrink-0 text-[var(--lw-jade)]" />
								</Show>
								<Show when={item.kind === "line"}>
									<Hash class="w-3.5 h-3.5 shrink-0 text-[var(--lw-amber)]" />
								</Show>
								<span class="px-1.5 py-0.2 text-[9px] font-mono-code rounded border border-[var(--lw-border)] text-[var(--lw-amber)] shrink-0">
									{item.badge}
								</span>
								<div class="min-w-0">
									<div class="truncate font-mono-code">{item.label}</div>
									<Show when={item.detail}>
										<div class="truncate text-[10px] text-[var(--lw-muted)] font-mono-code">
											{item.detail}
										</div>
									</Show>
								</div>
							</div>
							<Show when={item.shortcut}>
								<kbd class="px-1.5 py-0.5 text-[10px] font-mono-code rounded border border-[var(--lw-border)] text-[var(--lw-muted)] shrink-0">
									{item.shortcut}
								</kbd>
							</Show>
						</button>
					)}
				</For>
				<Show when={items().length === 0}>
					<div class="p-6 text-center text-xs text-[var(--lw-muted)]">
						No matching entries for "{query()}".
					</div>
				</Show>
			</div>
		</dialog>
	);
}
