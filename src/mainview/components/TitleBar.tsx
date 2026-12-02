import {
	Code2,
	Command,
	Copy,
	Film,
	Flame,
	Hammer,
	Image as ImageIcon,
	Maximize2,
	Minus,
	Save,
	SlidersHorizontal,
	Terminal as TerminalIcon,
	X,
} from "lucide-solid";
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import type { LicenseMode } from "../../shared/licenseTypes";
import type { BackdropMode } from "./BackdropStage";
import LicenseBadge from "./LicenseBadge";

export interface AppMenuItem {
	id: string;
	label: string;
	shortcut?: string;
	separator?: false;
	action: () => void;
}

export interface AppMenuSeparator {
	separator: true;
}

export type AppMenuEntry = AppMenuItem | AppMenuSeparator;

export interface AppMenuGroup {
	id: string;
	label: string;
	items: AppMenuEntry[];
}

export interface TitleBarProps {
	menus: AppMenuGroup[];
	ideMode: "polyglot" | "cpp-ide";
	onSelectIdeMode: (mode: "polyglot" | "cpp-ide") => void;
	backdropMode: BackdropMode;
	showRealmBar: boolean;
	showTerminal: boolean;
	hasDirtyTab: boolean;
	cppBuilding: boolean;
	showCppBuild: boolean;
	maximized: boolean;
	licenseMode?: LicenseMode;
	trialDaysRemaining?: number;
	licenseExpired?: boolean;
	onOpenLicenseModal?: () => void;
	onStillClick: () => void;
	onVideoClick: () => void;
	onToggleRealmBar: () => void;
	onOpenPalette: () => void;
	onCppBuild: () => void;
	onSave: () => void;
	onToggleTerminal: () => void;
	onWinMinimize: () => void;
	onWinToggleMaximize: () => void;
	onWinClose: () => void;
}

export default function TitleBar(props: TitleBarProps) {
	let menubarEl!: HTMLDivElement;
	const [activeTriggerIdx, setActiveTriggerIdx] = createSignal(0);
	const [openMenuId, setOpenMenuId] = createSignal<string | null>(null);

	function getTriggers(): HTMLButtonElement[] {
		if (!menubarEl) return [];
		return Array.from(
			menubarEl.querySelectorAll<HTMLButtonElement>(
				':scope > button[role="menuitem"]',
			),
		);
	}

	function getPopover(menuId: string): HTMLElement | null {
		return document.getElementById(`lw-menu-${menuId}`);
	}

	function closeAllMenus() {
		for (const m of props.menus) {
			const pop = getPopover(m.id);
			if (pop?.matches(":popover-open")) {
				pop.hidePopover();
			}
		}
		setOpenMenuId(null);
	}

	function positionMenuFallback(trigger: HTMLButtonElement, pop: HTMLElement) {
		if (CSS.supports("position-area", "block-end")) return;
		const r = trigger.getBoundingClientRect();
		pop.style.position = "fixed";
		pop.style.inset = "auto";
		pop.style.margin = "0";
		pop.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - 250))}px`;
		pop.style.top = `${r.bottom + 2}px`;
	}

	function openMenuForTrigger(idx: number, focusFirstItem = false) {
		const triggers = getTriggers();
		const menu = props.menus[idx];
		if (!menu || !triggers[idx]) return;

		for (const m of props.menus) {
			if (m.id !== menu.id) {
				const other = getPopover(m.id);
				if (other?.matches(":popover-open")) other.hidePopover();
			}
		}

		setActiveTriggerIdx(idx);
		const pop = getPopover(menu.id);
		if (!pop) return;

		if (!pop.matches(":popover-open")) {
			positionMenuFallback(triggers[idx], pop);
			try {
				(pop as any).showPopover({ source: triggers[idx] });
			} catch {
				pop.showPopover();
			}
			setOpenMenuId(menu.id);
		}

		if (focusFirstItem) {
			queueMicrotask(() => {
				const firstBtn = pop.querySelector<HTMLButtonElement>(
					'[focusgroup~="menu"] button',
				);
				firstBtn?.focus({ preventScroll: true });
			});
		}
	}

	function moveTrigger(delta: number) {
		const triggers = getTriggers();
		if (!triggers.length) return;
		const nextIdx =
			(activeTriggerIdx() + delta + triggers.length) % triggers.length;
		setActiveTriggerIdx(nextIdx);
		triggers[nextIdx]?.focus({ preventScroll: true });
		if (openMenuId() !== null) {
			openMenuForTrigger(nextIdx, false);
		}
	}

	onMount(() => {
		// Keyboard navigation fallback for engines without native focusgroup
		if (!("focusGroup" in HTMLElement.prototype) && menubarEl) {
			const groups = menubarEl.querySelectorAll<HTMLElement>('[focusgroup~="menu"]');
			groups.forEach((group) => {
				group.setAttribute("role", "menu");
				group.querySelectorAll("button:not([role])").forEach((btn) => {
					btn.setAttribute("role", "menuitem");
				});
				group.addEventListener(
					"keydown",
					(ev) => {
						if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(ev.key)) return;
						const items = Array.from(
							group.querySelectorAll<HTMLButtonElement>("button"),
						).filter((b) => !b.disabled);
						if (!items.length) return;
						const cur = items.indexOf(document.activeElement as HTMLButtonElement);
						const next =
							ev.key === "Home"
								? 0
								: ev.key === "End"
									? items.length - 1
									: cur < 0
										? 0
										: (cur + (ev.key === "ArrowUp" ? -1 : 1) + items.length) %
											items.length;
						ev.preventDefault();
						ev.stopPropagation();
						items[next]?.focus({ preventScroll: true });
					},
					true,
				);
			});
		}

		const onDocKey = (e: KeyboardEvent) => {
			if (!openMenuId()) return;
			const target = e.target as Node | null;
			if (!target || !menubarEl.contains(target)) return;
			if (e.key === "ArrowRight") {
				e.preventDefault();
				moveTrigger(1);
			} else if (e.key === "ArrowLeft") {
				e.preventDefault();
				moveTrigger(-1);
			}
		};

		const onFocusIn = (e: FocusEvent) => {
			if (openMenuId() && !menubarEl.contains(e.target as Node)) {
				closeAllMenus();
			}
		};

		document.addEventListener("keydown", onDocKey);
		document.addEventListener("focusin", onFocusIn);
		onCleanup(() => {
			document.removeEventListener("keydown", onDocKey);
			document.removeEventListener("focusin", onFocusIn);
		});
	});

	return (
		<header
			onDblClick={(e) => {
				if ((e.target as HTMLElement).closest(".electrobun-webkit-app-region-no-drag")) {
					return;
				}
				props.onWinToggleMaximize();
			}}
			class="min-h-10 py-1 pl-3 pr-1 lw-imperial-bar bg-[var(--lw-bg-panel)] lw-glass flex flex-wrap items-center justify-between gap-2 shrink-0 select-none electrobun-webkit-app-region-drag"
		>
			{/* Left: Dragon Seal + Continuous Application Menubar */}
			<div class="flex flex-wrap items-center gap-2 min-w-0">
				<div class="flex items-center gap-2 shrink-0">
					<img
						src="./longwang-crest.png"
						alt="Longwang"
						class="w-6 h-6 rounded-[var(--lw-radius)] object-contain shadow-[0_0_12px_var(--lw-accent-glow)]"
					/>
					<span class="text-sm font-bold tracking-tight">Longwang</span>
					<span class="hidden sm:inline text-[11px] text-[var(--lw-amber)] font-semibold">
						龍王
					</span>
				</div>

				{/* Continuous App Menubar (no gaps or button borders) */}
				<div
					ref={menubarEl}
					role="menubar"
					aria-label="Longwang application menu"
					class="hidden md:flex items-center ml-2 rounded-[var(--lw-radius)] bg-[var(--lw-win-btn-bg)] px-1 electrobun-webkit-app-region-no-drag"
				>
					<For each={props.menus}>
						{(menu, idx) => {
							const isOpen = () => openMenuId() === menu.id;
							return (
								<>
									<button
										id={`lw-trigger-${menu.id}`}
										type="button"
										role="menuitem"
										aria-haspopup="menu"
										aria-expanded={isOpen()}
										tabIndex={activeTriggerIdx() === idx() ? 0 : -1}
										onClick={() => {
											if (isOpen()) {
												closeAllMenus();
											} else {
												openMenuForTrigger(idx(), false);
											}
										}}
										onPointerEnter={() => {
											if (openMenuId() !== null && openMenuId() !== menu.id) {
												openMenuForTrigger(idx(), false);
											}
										}}
										onKeyDown={(e) => {
											if (e.key === "ArrowRight") {
												e.preventDefault();
												moveTrigger(1);
											} else if (e.key === "ArrowLeft") {
												e.preventDefault();
												moveTrigger(-1);
											} else if (e.key === "ArrowDown" || e.key === "Home") {
												e.preventDefault();
												openMenuForTrigger(idx(), true);
											}
										}}
										class={`px-2.5 py-1 text-xs rounded-[calc(var(--lw-radius)-2px)] transition-colors ${
											isOpen()
												? "bg-[var(--lw-menu-hover)] text-[var(--lw-jade)] font-semibold"
												: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
										}`}
									>
										{menu.label}
									</button>

									<div
										id={`lw-menu-${menu.id}`}
										popover="auto"
										onToggle={(e) => {
											const isNowOpen = (e as ToggleEvent).newState === "open";
											if (isNowOpen) {
												setOpenMenuId(menu.id);
											} else if (openMenuId() === menu.id) {
												setOpenMenuId(null);
											}
										}}
										class="lw-menu-popover min-w-56 p-1.5"
									>
										<div
											{...({ focusgroup: "menu nomemory" } as any)}
											aria-labelledby={`lw-trigger-${menu.id}`}
											class="flex flex-col gap-0.5"
										>
											<For each={menu.items}>
												{(entry) => (
													<Show
														when={!entry.separator}
														fallback={<hr class="my-1 border-[var(--lw-border)]" />}
													>
														{(() => {
															const item = entry as AppMenuItem;
															return (
																<button
																	type="button"
																	onClick={() => {
																		closeAllMenus();
																		item.action();
																	}}
																	class="lw-menu-item w-full flex items-center justify-between gap-4 px-2.5 py-1.5 text-left text-xs rounded-[calc(var(--lw-radius)-2px)]"
																>
																	<span>{item.label}</span>
																	<Show when={item.shortcut}>
																		<span class="hint text-[10px] font-mono-code text-[var(--lw-muted)]" aria-hidden="true">
																			{item.shortcut}
																		</span>
																	</Show>
																</button>
															);
														})()}
													</Show>
												)}
											</For>
										</div>
									</div>
								</>
							);
						}}
					</For>
				</div>
			</div>

			{/* Center: Unified Command Palette Launcher */}
			<button
				type="button"
				onClick={props.onOpenPalette}
				class="lw-btn-theme flex items-center gap-2 px-3 py-1 rounded-[var(--lw-radius)] text-xs w-56 sm:w-64 max-w-full min-w-[140px] justify-between electrobun-webkit-app-region-no-drag"
				title="Unified Command Palette (Ctrl+K / Ctrl+P)"
			>
				<span class="flex items-center gap-1.5 truncate">
					<Command class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
					<span class="truncate text-[var(--lw-muted)]">
						Command Palette · Files · &gt;Cmd · @Sym
					</span>
				</span>
				<kbd class="text-[10px] font-mono-code text-[var(--lw-amber)] shrink-0">
					Ctrl+K
				</kbd>
			</button>

			{/* Right: License Badge + Workbench Mode + Still/Video Switcher + Quick Actions + Custom Window Controls */}
			<div class="flex flex-wrap items-center gap-1.5 min-w-0 electrobun-webkit-app-region-no-drag">
				<Show when={props.licenseMode}>
					{(mode) => (
						<LicenseBadge
							mode={mode()}
							trialDaysRemaining={props.trialDaysRemaining}
							expired={props.licenseExpired}
							variant="compact"
							onClick={props.onOpenLicenseModal}
							title="Open License & Entitlements (Help -> License)"
						/>
					)}
				</Show>
				<div class="flex items-center rounded-[var(--lw-radius)] border border-[var(--lw-border)] overflow-hidden bg-[var(--lw-btn-bg)]">
					<button
						type="button"
						title="Polyglot Editor Studio Mode"
						onClick={() => props.onSelectIdeMode("polyglot")}
						class={`px-2 py-1 text-xs flex items-center gap-1 transition-all ${
							props.ideMode === "polyglot"
								? "bg-[var(--lw-btn-hover)] text-[var(--lw-jade)] font-semibold"
								: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<Code2 class="w-3.5 h-3.5" />
						<span class="hidden xl:inline">Polyglot</span>
					</button>
					<div class="w-px h-4 bg-[var(--lw-border)]" />
					<button
						type="button"
						title="Dragon Kiln C++23 Full IDE Mode"
						onClick={() => props.onSelectIdeMode("cpp-ide")}
						class={`px-2 py-1 text-xs flex items-center gap-1 transition-all ${
							props.ideMode === "cpp-ide"
								? "lw-mode-pill-ide font-semibold"
								: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<Flame class="w-3.5 h-3.5" />
						<span class="hidden xl:inline">C++23 IDE</span>
					</button>
				</div>

				<div class="flex items-center rounded-[var(--lw-radius)] border border-[var(--lw-border)] overflow-hidden bg-[var(--lw-btn-bg)]">
					<button
						type="button"
						title={
							props.backdropMode === "stills"
								? "Next Still Background"
								: "Switch to Still Background"
						}
						onClick={props.onStillClick}
						class={`px-2 py-1 text-xs flex items-center gap-1 transition-colors ${
							props.backdropMode === "stills"
								? "bg-[var(--lw-btn-hover)] text-[var(--lw-jade)] font-semibold"
								: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<ImageIcon class="w-3.5 h-3.5" />
						<span class="hidden lg:inline">Still</span>
					</button>
					<div class="w-px h-4 bg-[var(--lw-border)]" />
					<button
						type="button"
						title={
							props.backdropMode === "videos"
								? "Next Video Background"
								: "Switch to Moving Video Background"
						}
						onClick={props.onVideoClick}
						class={`px-2 py-1 text-xs flex items-center gap-1 transition-colors ${
							props.backdropMode === "videos"
								? "bg-[var(--lw-btn-hover)] text-[var(--lw-amber)] font-semibold"
								: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<Film class="w-3.5 h-3.5" />
						<span class="hidden lg:inline">Video</span>
					</button>
					<div class="w-px h-4 bg-[var(--lw-border)]" />
					<button
						type="button"
						title="Backdrop Opacity & Auto-Cycle"
						aria-label="Backdrop Opacity & Auto-Cycle"
						onClick={props.onToggleRealmBar}
						class={`px-1.5 py-1 text-xs ${
							props.showRealmBar
								? "text-[var(--lw-jade)]"
								: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<SlidersHorizontal class="w-3.5 h-3.5" />
					</button>
				</div>

				<Show when={props.showCppBuild}>
					<button
						type="button"
						title="Build C/C++ (Ctrl+Shift+B)"
						disabled={props.cppBuilding}
						onClick={props.onCppBuild}
						class="lw-btn-amber px-2 py-1 rounded-[var(--lw-radius)] text-xs flex items-center gap-1 disabled:opacity-50"
					>
						<Hammer class="w-3.5 h-3.5" />
						<span class="hidden xl:inline">
							{props.cppBuilding ? "Forging" : "Build"}
						</span>
					</button>
				</Show>

				<button
					type="button"
					title="Save Buffer (Ctrl+S)"
					disabled={!props.hasDirtyTab}
					onClick={props.onSave}
					class="lw-btn-theme p-1.5 rounded-[var(--lw-radius)] disabled:opacity-40"
				>
					<Save class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
				</button>

				<button
					type="button"
					title="Toggle Terminal (Ctrl+`)"
					onClick={props.onToggleTerminal}
					class={`lw-btn-theme p-1.5 rounded-[var(--lw-radius)] ${
						props.showTerminal ? "border-[var(--lw-jade)] text-[var(--lw-jade)]" : ""
					}`}
				>
					<TerminalIcon class="w-3.5 h-3.5" />
				</button>

				{/* Custom Themeable Minimize / Maximize / Close Window Controls */}
				<div class="flex items-center h-full ml-1 border-l border-[var(--lw-border)]">
					<button
						type="button"
						title="Minimize"
						aria-label="Minimize window"
						onClick={props.onWinMinimize}
						class="lw-win-btn h-full w-10 flex items-center justify-center transition-colors"
					>
						<Minus class="w-3.5 h-3.5" />
					</button>
					<button
						type="button"
						title={props.maximized ? "Restore" : "Maximize"}
						aria-label={props.maximized ? "Restore window" : "Maximize window"}
						onClick={props.onWinToggleMaximize}
						class="lw-win-btn h-full w-10 flex items-center justify-center transition-colors"
					>
						<Show
							when={props.maximized}
							fallback={<Maximize2 class="w-3 h-3" />}
						>
							<Copy class="w-3 h-3" />
						</Show>
					</button>
					<button
						type="button"
						title="Close"
						aria-label="Close window"
						onClick={props.onWinClose}
						class="lw-win-btn lw-win-close h-full w-11 flex items-center justify-center transition-colors"
					>
						<X class="w-3.5 h-3.5" />
					</button>
				</div>
			</div>
		</header>
	);
}
