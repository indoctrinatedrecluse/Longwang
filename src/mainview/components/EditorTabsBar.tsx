import {
	ArrowLeft,
	ArrowRight,
	BookOpenText,
	Bug,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Columns2,
	Copy,
	FolderOpen,
	GitCompare,
	Layers,
	Pin,
	PinOff,
	Play,
	RotateCcw,
	Rows2,
	X,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { isCppSourceOrHeader, isMarkdownFile } from "../../shared/ideTypes";
import type { CppSymbolItem } from "../../shared/rpcSchema";

export interface EditorTabView {
	path: string;
	name: string;
	dirty: boolean;
	pinned?: boolean;
}

export interface EditorTabsBarProps {
	tabs: EditorTabView[];
	activePath: string | null;
	workspaceRoot: string;
	symbols: CppSymbolItem[];
	canGoBack: boolean;
	canGoForward: boolean;
	onSelectTab: (path: string) => void;
	onCloseTab: (path: string) => void;
	onCloseOthers: (path: string) => void;
	onCloseRight: (path: string) => void;
	onCloseSaved: () => void;
	onCloseAll: () => void;
	onTogglePin: (path: string) => void;
	onReorderTab: (fromPath: string, toPath: string) => void;
	onCopyPath: (path: string, relative: boolean) => void;
	onRevealInSidebar: (path: string) => void;
	onDiffFile: (path: string) => void;
	onGoBack: () => void;
	onGoForward: () => void;
	onJumpLine: (line: number) => void;
	splitMode?: "none" | "vertical" | "horizontal";
	onSplitEditor?: (mode: "none" | "vertical" | "horizontal") => void;
	onOpenInSplit?: (path: string) => void;
	canReopenClosed?: boolean;
	onReopenClosed?: () => void;
	onRunCppFile?: (path: string) => void;
	onDebugCppFile?: (path: string) => void;
	onOpenMarkdownPreview?: (path: string) => void;
	rightControls?: JSX.Element;
}

function getLangBadge(filePath: string): { label: string; colorClass: string } {
	const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
	switch (ext) {
		case "cpp":
		case "cc":
		case "cxx":
			return { label: "C++", colorClass: "text-amber-400" };
		case "hpp":
		case "hxx":
		case "h":
		case "hh":
			return { label: "H", colorClass: "text-orange-300" };
		case "c":
			return { label: "C", colorClass: "text-amber-300" };
		case "rs":
			return { label: "RS", colorClass: "text-orange-400" };
		case "go":
			return { label: "GO", colorClass: "text-cyan-400" };
		case "py":
			return { label: "PY", colorClass: "text-yellow-300" };
		case "ts":
		case "tsx":
			return { label: "TS", colorClass: "text-sky-400" };
		case "js":
		case "jsx":
			return { label: "JS", colorClass: "text-yellow-400" };
		case "cs":
			return { label: "C#", colorClass: "text-purple-400" };
		case "java":
			return { label: "JV", colorClass: "text-rose-400" };
		case "ex":
		case "exs":
			return { label: "EX", colorClass: "text-fuchsia-400" };
		case "lua":
			return { label: "LU", colorClass: "text-indigo-400" };
		case "md":
			return { label: "MD", colorClass: "text-teal-300" };
		case "json":
			return { label: "{}", colorClass: "text-emerald-300" };
		default:
			return { label: ext.toUpperCase().slice(0, 3) || "TXT", colorClass: "text-[var(--lw-muted)]" };
	}
}

export default function EditorTabsBar(props: EditorTabsBarProps) {
	let stripEl!: HTMLDivElement;
	const [dragSrcPath, setDragSrcPath] = createSignal<string | null>(null);
	const [dragOverPath, setDragOverPath] = createSignal<string | null>(null);
	const [contextMenu, setContextMenu] = createSignal<{
		path: string;
		x: number;
		y: number;
	} | null>(null);
	const [switcherOpen, setSwitcherOpen] = createSignal(false);
	const [switcherQuery, setSwitcherQuery] = createSignal("");

	onMount(() => {
		const closeMenus = () => {
			setContextMenu(null);
			setSwitcherOpen(false);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") closeMenus();
		};
		window.addEventListener("click", closeMenus);
		window.addEventListener("keydown", onKey);
		onCleanup(() => {
			window.removeEventListener("click", closeMenus);
			window.removeEventListener("keydown", onKey);
		});
	});

	createEffect(() => {
		const active = props.activePath;
		if (!active || !stripEl) return;
		const el = stripEl.querySelector<HTMLElement>(`[data-tab-path="${CSS.escape(active)}"]`);
		el?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
	});

	const breadcrumbs = () => {
		const active = props.activePath;
		if (!active) return [];
		const normRoot = props.workspaceRoot.replace(/\\/g, "/").replace(/\/+$/, "");
		const normFile = active.replace(/\\/g, "/");
		const rel =
			normRoot && normFile.toLowerCase().startsWith(`${normRoot.toLowerCase()}/`)
				? normFile.slice(normRoot.length + 1)
				: normFile;
		return rel.split("/").filter(Boolean);
	};

	const filteredSwitcherTabs = () => {
		const q = switcherQuery().trim().toLowerCase();
		if (!q) return props.tabs;
		return props.tabs.filter(
			(t) =>
				t.name.toLowerCase().includes(q) || t.path.toLowerCase().includes(q),
		);
	};

	const contextTab = () =>
		contextMenu() ? props.tabs.find((t) => t.path === contextMenu()!.path) ?? null : null;

	return (
		<div class="shrink-0 flex flex-col bg-[var(--lw-bg-panel)] lw-glass border-b border-[var(--lw-border)]">
			{/* Main Tab Strip (wraps controls cleanly downward when space is tight) */}
			<div class="min-h-9 flex flex-wrap items-center justify-between min-w-0">
				<div class="flex-1 min-w-[200px] h-9 flex items-center overflow-hidden">
				{/* Navigation Back / Forward */}
				<div class="flex items-center px-1 border-r border-[var(--lw-border)] shrink-0 gap-0.5">
					<button
						type="button"
						disabled={!props.canGoBack}
						onClick={props.onGoBack}
						title="Navigate Back (Alt+Left)"
						class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] disabled:opacity-30 text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					>
						<ArrowLeft class="w-3.5 h-3.5" />
					</button>
					<button
						type="button"
						disabled={!props.canGoForward}
						onClick={props.onGoForward}
						title="Navigate Forward (Alt+Right)"
						class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] disabled:opacity-30 text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					>
						<ArrowRight class="w-3.5 h-3.5" />
					</button>
				</div>

				{/* Scroll Left Arrow when many tabs */}
				<Show when={props.tabs.length > 4}>
					<button
						type="button"
						onClick={() => stripEl.scrollBy({ left: -160, behavior: "smooth" })}
						title="Scroll Tabs Left"
						class="h-full px-1 border-r border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)] hover:bg-[var(--lw-bg-elevated)] shrink-0"
					>
						<ChevronLeft class="w-3.5 h-3.5" />
					</button>
				</Show>

				{/* Scrollable Tab Buttons */}
				<div
					ref={stripEl}
					class="flex-1 flex items-center h-full overflow-x-auto lw-scroll min-w-0"
				>
					<For each={props.tabs}>
						{(tab) => {
							const isActive = () => tab.path === props.activePath;
							const badge = () => getLangBadge(tab.path);
							return (
								<div
									data-tab-path={tab.path}
									draggable={true}
									title={`${tab.path}${tab.pinned ? " (Pinned)" : ""}${tab.dirty ? " · Unsaved" : ""}`}
									onDragStart={(e) => {
										setDragSrcPath(tab.path);
										if (e.dataTransfer) {
											e.dataTransfer.effectAllowed = "move";
											e.dataTransfer.setData("text/plain", tab.path);
										}
									}}
									onDragOver={(e) => {
										e.preventDefault();
										setDragOverPath(tab.path);
									}}
									onDragLeave={() => {
										if (dragOverPath() === tab.path) setDragOverPath(null);
									}}
									onDrop={(e) => {
										e.preventDefault();
										const from = dragSrcPath();
										setDragSrcPath(null);
										setDragOverPath(null);
										if (from && from !== tab.path) {
											props.onReorderTab(from, tab.path);
										}
									}}
									onDragEnd={() => {
										setDragSrcPath(null);
										setDragOverPath(null);
									}}
									onMouseDown={(e) => {
										if (e.button === 1) {
											e.preventDefault();
											props.onCloseTab(tab.path);
										}
									}}
									onContextMenu={(e) => {
										e.preventDefault();
										e.stopPropagation();
										setSwitcherOpen(false);
										setContextMenu({
											path: tab.path,
											x: Math.min(e.clientX, window.innerWidth - 220),
											y: Math.min(e.clientY, window.innerHeight - 290),
										});
									}}
									onClick={() => props.onSelectTab(tab.path)}
									class={`group h-full flex items-center gap-1.5 px-2.5 border-r border-[var(--lw-border)] text-xs cursor-pointer select-none shrink-0 transition-colors ${
										isActive()
											? "bg-[var(--lw-bg-void)] text-[var(--lw-jade)] border-t-2 border-t-[var(--lw-amber)] shadow-[inset_0_2px_10px_var(--lw-accent-glow)]"
											: "text-[var(--lw-muted)] hover:text-[var(--lw-text)] hover:bg-[var(--lw-bg-elevated)]"
									} ${dragOverPath() === tab.path ? "ring-1 ring-inset ring-[var(--lw-amber)]" : ""}`}
								>
									<Show when={tab.pinned}>
										<Pin class="w-3 h-3 text-[var(--lw-amber)] shrink-0" />
									</Show>
									<span class={`font-mono-code text-[9px] font-bold px-1 rounded bg-black/25 ${badge().colorClass}`}>
										{badge().label}
									</span>
									<span class="font-mono-code truncate max-w-[170px]">{tab.name}</span>
									<Show when={tab.dirty}>
										<span
											class="w-2 h-2 rounded-full bg-[var(--lw-cinnabar)] shrink-0"
											title="Unsaved changes"
										/>
									</Show>
									<button
										type="button"
										aria-label={tab.pinned ? `Unpin ${tab.name}` : `Close ${tab.name}`}
										onClick={(e) => {
											e.stopPropagation();
											if (tab.pinned) {
												props.onTogglePin(tab.path);
											} else {
												props.onCloseTab(tab.path);
											}
										}}
										class="p-0.5 rounded opacity-55 group-hover:opacity-100 hover:bg-[var(--lw-bg-elevated)]"
									>
										{tab.pinned ? (
											<PinOff class="w-3 h-3 text-[var(--lw-amber)]" />
										) : (
											<X class="w-3 h-3" />
										)}
									</button>
								</div>
							);
						}}
					</For>
				</div>

				{/* Scroll Right + Open Tabs Switcher Dropdown */}
				<Show when={props.tabs.length > 0}>
					<div class="relative flex items-center h-full border-l border-[var(--lw-border)] shrink-0">
						<Show when={props.tabs.length > 4}>
							<button
								type="button"
								onClick={() => stripEl.scrollBy({ left: 160, behavior: "smooth" })}
								title="Scroll Tabs Right"
								class="h-full px-1 text-[var(--lw-muted)] hover:text-[var(--lw-text)] hover:bg-[var(--lw-bg-elevated)]"
							>
								<ChevronRight class="w-3.5 h-3.5" />
							</button>
						</Show>
						<button
							type="button"
							title={`Open Tabs (${props.tabs.length})`}
							onClick={(e) => {
								e.stopPropagation();
								setContextMenu(null);
								setSwitcherOpen((v) => !v);
								setSwitcherQuery("");
							}}
							class="h-full px-2 flex items-center gap-1 text-[11px] text-[var(--lw-muted)] hover:text-[var(--lw-jade)] hover:bg-[var(--lw-bg-elevated)]"
						>
							<Layers class="w-3 h-3" />
							<span class="font-mono-code">{props.tabs.length}</span>
							<ChevronDown class="w-3 h-3" />
						</button>

						<Show when={switcherOpen()}>
							<div
								onClick={(e) => e.stopPropagation()}
								class="fixed right-4 top-20 z-50 w-72 rounded-[var(--lw-radius)] border border-[var(--lw-menu-border)] bg-[var(--lw-menu-bg)] shadow-2xl p-2 space-y-1.5 backdrop-blur-xl"
							>
								<input
									type="text"
									value={switcherQuery()}
									onInput={(e) => setSwitcherQuery(e.currentTarget.value)}
									placeholder="Filter open tabs…"
									autofocus
									class="w-full px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] outline-none focus:border-[var(--lw-jade)]"
								/>
								<div class="max-h-60 overflow-y-auto lw-scroll space-y-0.5">
									<For each={filteredSwitcherTabs()}>
										{(t) => (
											<div
												onClick={() => {
													props.onSelectTab(t.path);
													setSwitcherOpen(false);
												}}
												class="px-2 py-1.5 rounded flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[var(--lw-menu-hover)]"
												classList={{
													"text-[var(--lw-jade)] font-semibold bg-white/5":
														t.path === props.activePath,
												}}
											>
												<div class="min-w-0 flex items-center gap-1.5">
													<Show when={t.pinned}>
														<Pin class="w-3 h-3 text-[var(--lw-amber)] shrink-0" />
													</Show>
													<span class="truncate font-mono-code">{t.name}</span>
													<Show when={t.dirty}>
														<span class="w-1.5 h-1.5 rounded-full bg-[var(--lw-cinnabar)] shrink-0" />
													</Show>
												</div>
												<button
													type="button"
													onClick={(e) => {
														e.stopPropagation();
														props.onCloseTab(t.path);
													}}
													class="p-0.5 rounded hover:text-[var(--lw-cinnabar)]"
												>
													<X class="w-3 h-3" />
												</button>
											</div>
										)}
									</For>
								</div>
							</div>
						</Show>
					</div>
				</Show>
				</div>

				{/* Right Ribbon Controls (Split View, Minimap, Diff, Polyglot, C++ Buttons) */}
				<Show when={props.onSplitEditor}>
					<div class="flex items-center gap-0.5 px-1.5 border-l border-[var(--lw-border)]/50 shrink-0">
						<button
							type="button"
							title="Split Editor Right (Side-by-Side)"
							onClick={() =>
								props.onSplitEditor?.(
									props.splitMode === "vertical" ? "none" : "vertical",
								)
							}
							class="p-1 rounded hover:bg-white/10 transition-colors"
							classList={{
								"text-[var(--lw-jade)] bg-[var(--lw-jade)]/15":
									props.splitMode === "vertical",
								"text-[var(--lw-muted)]": props.splitMode !== "vertical",
							}}
						>
							<Columns2 class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							title="Split Editor Down (Top / Bottom)"
							onClick={() =>
								props.onSplitEditor?.(
									props.splitMode === "horizontal" ? "none" : "horizontal",
								)
							}
							class="p-1 rounded hover:bg-white/10 transition-colors"
							classList={{
								"text-[var(--lw-jade)] bg-[var(--lw-jade)]/15":
									props.splitMode === "horizontal",
								"text-[var(--lw-muted)]": props.splitMode !== "horizontal",
							}}
						>
							<Rows2 class="w-3.5 h-3.5" />
						</button>
					</div>
				</Show>
				<Show when={props.rightControls}>{props.rightControls}</Show>
			</div>

			{/* Interactive File Breadcrumb & Active Symbol Navigation Bar */}
			<Show when={props.activePath}>
				<div class="min-h-6 py-0.5 px-3 border-t border-[var(--lw-border)]/50 bg-[var(--lw-bg-void)]/65 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--lw-muted)] shrink-0">
					<div class="flex items-center gap-1 min-w-0 overflow-hidden font-mono-code">
						<For each={breadcrumbs()}>
							{(segment, idx) => {
								const isLast = () => idx() === breadcrumbs().length - 1;
								return (
									<>
										<Show when={idx() > 0}>
											<ChevronRight class="w-3 h-3 opacity-50 shrink-0" />
										</Show>
										<button
											type="button"
											onClick={() =>
												isLast() && props.activePath
													? props.onRevealInSidebar(props.activePath)
													: undefined
											}
											class={`truncate hover:text-[var(--lw-jade)] ${
												isLast() ? "text-[var(--lw-text)] font-medium" : ""
											}`}
										>
											{segment}
										</button>
									</>
								);
							}}
						</For>
					</div>

					<Show when={props.symbols.length > 0}>
						<select
							aria-label="Jump to symbol in file"
							onChange={(e) => {
								const lineNum = Number(e.currentTarget.value);
								if (lineNum > 0) props.onJumpLine(lineNum);
							}}
							class="max-w-[220px] bg-transparent text-[11px] font-mono-code text-[var(--lw-amber)] outline-none cursor-pointer truncate"
						>
							<option value="0">Symbols ({props.symbols.length})</option>
							<For each={props.symbols.slice(0, 60)}>
								{(sym) => (
									<option value={sym.line} class="bg-[var(--lw-bg-panel)] text-[var(--lw-text)]">
										{sym.kind}: {sym.name} (Ln {sym.line})
									</option>
								)}
							</For>
						</select>
					</Show>
				</div>
			</Show>

			{/* Right-Click Tab Context Menu */}
			<Show when={contextMenu() && contextTab()}>
				{(ct) => (
					<div
						onClick={(e) => e.stopPropagation()}
						style={{
							left: `${contextMenu()!.x}px`,
							top: `${contextMenu()!.y}px`,
						}}
						class="fixed z-[90] w-52 rounded-[var(--lw-radius)] border border-[var(--lw-menu-border)] bg-[var(--lw-menu-bg)] py-1 shadow-2xl text-xs backdrop-blur-xl"
					>
						<button
							type="button"
							onClick={() => {
								props.onTogglePin(ct().path);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2"
						>
							{ct().pinned ? <PinOff class="w-3.5 h-3.5" /> : <Pin class="w-3.5 h-3.5" />}
							<span>{ct().pinned ? "Unpin Tab" : "Pin Tab"}</span>
						</button>
						<div class="my-1 border-t border-[var(--lw-border)]/60" />
						<button
							type="button"
							onClick={() => {
								props.onCloseTab(ct().path);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)]"
						>
							Close Tab
						</button>
						<button
							type="button"
							onClick={() => {
								props.onCloseOthers(ct().path);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)]"
						>
							Close Others
						</button>
						<button
							type="button"
							onClick={() => {
								props.onCloseRight(ct().path);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)]"
						>
							Close to the Right
						</button>
						<button
							type="button"
							onClick={() => {
								props.onCloseSaved();
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)]"
						>
							Close Saved
						</button>
						<button
							type="button"
							onClick={() => {
								props.onCloseAll();
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left text-[var(--lw-cinnabar)] hover:bg-[var(--lw-menu-hover)]"
						>
							Close All Tabs
						</button>
						<div class="my-1 border-t border-[var(--lw-border)]/60" />
						<button
							type="button"
							onClick={() => {
								props.onCopyPath(ct().path, false);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2"
						>
							<Copy class="w-3.5 h-3.5" />
							<span>Copy Full Path</span>
						</button>
						<button
							type="button"
							onClick={() => {
								props.onCopyPath(ct().path, true);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2"
						>
							<Copy class="w-3.5 h-3.5 opacity-70" />
							<span>Copy Relative Path</span>
						</button>
						<button
							type="button"
							onClick={() => {
								props.onRevealInSidebar(ct().path);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2"
						>
							<FolderOpen class="w-3.5 h-3.5" />
							<span>Reveal in Explorer</span>
						</button>
						<button
							type="button"
							onClick={() => {
								props.onDiffFile(ct().path);
								setContextMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2"
						>
							<GitCompare class="w-3.5 h-3.5" />
							<span>Compare in Diff Studio</span>
						</button>
						<Show when={props.onOpenInSplit}>
							<button
								type="button"
								onClick={() => {
									props.onOpenInSplit?.(ct().path);
									setContextMenu(null);
								}}
								class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2"
							>
								<Columns2 class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
								<span>Open to Side (Split Pane)</span>
							</button>
						</Show>
						<Show when={isCppSourceOrHeader(ct().path) && (props.onRunCppFile || props.onDebugCppFile)}>
							<div class="my-1 border-t border-[var(--lw-border)]/60" />
							<Show when={props.onRunCppFile}>
								<button
									type="button"
									onClick={() => {
										props.onRunCppFile?.(ct().path);
										setContextMenu(null);
									}}
									class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2 text-[var(--lw-amber)]"
								>
									<Play class="w-3.5 h-3.5" />
									<span>Run C/C++ File (Dragon Kiln)</span>
								</button>
							</Show>
							<Show when={props.onDebugCppFile}>
								<button
									type="button"
									onClick={() => {
										props.onDebugCppFile?.(ct().path);
										setContextMenu(null);
									}}
									class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2 text-rose-400"
								>
									<Bug class="w-3.5 h-3.5" />
									<span>Debug C/C++ File (GDB/MI)</span>
								</button>
							</Show>
						</Show>
						<Show when={isMarkdownFile(ct().path) && props.onOpenMarkdownPreview}>
							<div class="my-1 border-t border-[var(--lw-border)]/60" />
							<button
								type="button"
								onClick={() => {
									props.onOpenMarkdownPreview?.(ct().path);
									setContextMenu(null);
								}}
								class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2 text-[var(--lw-jade)]"
							>
								<BookOpenText class="w-3.5 h-3.5" />
								<span>Render Markdown Side-by-Side</span>
							</button>
						</Show>
						<Show when={props.canReopenClosed && props.onReopenClosed}>
							<button
								type="button"
								onClick={() => {
									props.onReopenClosed?.();
									setContextMenu(null);
								}}
								class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center gap-2"
							>
								<RotateCcw class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
								<span>Reopen Closed Tab (Ctrl+Shift+T)</span>
							</button>
						</Show>
					</div>
				)}
			</Show>
		</div>
	);
}
