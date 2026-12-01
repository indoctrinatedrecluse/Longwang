import { Keyboard, X } from "lucide-solid";
import { For, createEffect, createMemo, createSignal, onMount } from "solid-js";
import { wireDialogLightDismiss } from "../lib/dialogUtils";

export interface ShortcutItem {
	category: string;
	keys: string;
	action: string;
}

export const LONGWANG_SHORTCUTS: ShortcutItem[] = [
	{ category: "Command & Navigation", keys: "Ctrl+K / F1", action: "Open Unified Command Palette" },
	{ category: "Command & Navigation", keys: "Ctrl+P", action: "Quick Open Workspace File" },
	{ category: "Command & Navigation", keys: "Ctrl+G", action: "Go to Line (:Column)" },
	{ category: "Command & Navigation", keys: "Ctrl+Shift+O", action: "Jump to Symbol in File (@)" },
	{ category: "Command & Navigation", keys: "Ctrl+Tab / Ctrl+Shift+Tab", action: "Cycle Next / Previous Open Tab" },
	{ category: "Files & Editor", keys: "Ctrl+N", action: "Create New File" },
	{ category: "Files & Editor", keys: "Ctrl+O", action: "Open File Dialog" },
	{ category: "Files & Editor", keys: "Ctrl+S / Ctrl+Shift+S", action: "Save Active / Save All Dirty Buffers" },
	{ category: "Files & Editor", keys: "Ctrl+W", action: "Close Active Tab" },
	{ category: "Files & Editor", keys: "Alt+Z", action: "Toggle Word Wrap" },
	{ category: "Files & Editor", keys: "Ctrl+= / Ctrl+-", action: "Increase / Decrease Editor Font Size" },
	{ category: "C/C++23 IDE (Dragon Kiln)", keys: "Ctrl+Shift+B", action: "Build CMake C/C++ Project" },
	{ category: "C/C++23 IDE (Dragon Kiln)", keys: "F5", action: "Compile & Run Active C/C++ File" },
	{ category: "C/C++23 IDE (Dragon Kiln)", keys: "F12", action: "Go to C++ Symbol Definition" },
	{ category: "C/C++23 IDE (Dragon Kiln)", keys: "Alt+O", action: "Switch C/C++ Header / Source" },
	{ category: "C/C++23 IDE (Dragon Kiln)", keys: "Shift+Alt+F", action: "Format C/C++ Buffer (clang-format)" },
	{ category: "Workbench & Studios", keys: "Ctrl+Shift+F", action: "C++23 Multi-Threaded Workspace Search" },
	{ category: "Workbench & Studios", keys: "Ctrl+`", action: "Toggle Four Seas ConPTY Terminal" },
	{ category: "Workbench & Studios", keys: "Ctrl+B", action: "Toggle Sidebar Drawer" },
	{ category: "Workbench & Studios", keys: "Ctrl+,", action: "Open Theme Studio (.lwtheme)" },
	{ category: "Workbench & Studios", keys: "Ctrl+Shift+X", action: "Open Extension Manager (.lwext / .dll)" },
];

export interface ShortcutsModalProps {
	open: boolean;
	onClose: () => void;
}

export default function ShortcutsModal(props: ShortcutsModalProps) {
	let dialogEl!: HTMLDialogElement;
	let searchEl!: HTMLInputElement;
	const [filter, setFilter] = createSignal("");

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			setFilter("");
			dialogEl.showModal();
			queueMicrotask(() => searchEl?.focus());
		} else if (!props.open && dialogEl.open) {
			dialogEl.close();
		}
	});

	const filtered = createMemo(() => {
		const q = filter().trim().toLowerCase();
		if (!q) return LONGWANG_SHORTCUTS;
		return LONGWANG_SHORTCUTS.filter(
			(s) =>
				s.action.toLowerCase().includes(q) ||
				s.keys.toLowerCase().includes(q) ||
				s.category.toLowerCase().includes(q),
		);
	});

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-shortcuts-title"
			{...({ closedby: "any" } as any)}
			class="w-[640px] max-w-[94vw] max-h-[78vh] mx-auto mt-[9vh] overflow-hidden lw-corner-ornament"
		>
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<h1 id="lw-shortcuts-title" class="text-sm font-semibold flex items-center gap-2">
					<Keyboard class="w-4 h-4 text-[var(--lw-amber)]" />
					<span>Longwang Keyboard Shortcuts</span>
				</h1>
				<form method="dialog">
					<button
						type="submit"
						aria-label="Close Keyboard Shortcuts"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			<div class="p-3 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)]">
				<input
					ref={searchEl}
					type="search"
					autofocus
					value={filter()}
					onInput={(e) => setFilter(e.currentTarget.value)}
					placeholder="Filter shortcuts..."
					aria-label="Filter keyboard shortcuts"
					class="w-full px-3 py-1.5 text-xs rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
				/>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-3 bg-[var(--lw-bg-panel)] space-y-1.5">
				<For each={filtered()}>
					{(item) => (
						<div class="flex items-center justify-between gap-3 px-3 py-2 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-xs">
							<div>
								<div class="font-medium text-[var(--lw-text)]">{item.action}</div>
								<div class="text-[10px] text-[var(--lw-muted)]">{item.category}</div>
							</div>
							<kbd class="px-2 py-0.5 text-[11px] font-mono-code rounded border border-[var(--lw-amber)]/35 bg-[var(--lw-bg-panel)] text-[var(--lw-amber)] shrink-0">
								{item.keys}
							</kbd>
						</div>
					)}
				</For>
			</div>
		</dialog>
	);
}
