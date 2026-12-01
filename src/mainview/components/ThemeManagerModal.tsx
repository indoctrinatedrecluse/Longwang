import { Download, Palette, Save, X } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type { LongwangTheme } from "../../shared/themeTypes";
import { wireDialogLightDismiss } from "../lib/dialogUtils";

export interface ThemeManagerModalProps {
	open: boolean;
	themes: LongwangTheme[];
	activeThemeId: string;
	themesDir: string;
	onSelectTheme: (theme: LongwangTheme) => void;
	onPreviewTheme: (theme: LongwangTheme) => void;
	onSaveCustomTheme: (theme: LongwangTheme) => Promise<void>;
	onImportTheme: () => Promise<void>;
	onClose: () => void;
}

export default function ThemeManagerModal(props: ThemeManagerModalProps) {
	let dialogEl!: HTMLDialogElement;
	const [draft, setDraft] = createSignal<LongwangTheme | null>(null);
	const [customName, setCustomName] = createSignal("");

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			const active =
				props.themes.find((t) => t.id === props.activeThemeId) ?? props.themes[0];
			if (active) {
				setDraft(structuredClone(active));
				setCustomName(`${active.name} Remix`);
			}
			dialogEl.showModal();
		} else if (!props.open && dialogEl.open) {
			dialogEl.close();
		}
	});

	function updateToken(key: keyof LongwangTheme["tokens"], val: string) {
		const curr = draft();
		if (!curr) return;
		const next: LongwangTheme = {
			...curr,
			tokens: { ...curr.tokens, [key]: val },
		};
		setDraft(next);
		props.onPreviewTheme(next);
	}

	function updateSyntax(key: keyof LongwangTheme["syntax"], val: string) {
		const curr = draft();
		if (!curr) return;
		const next: LongwangTheme = {
			...curr,
			syntax: { ...curr.syntax, [key]: val },
		};
		setDraft(next);
		props.onPreviewTheme(next);
	}

	function updateRadius(radiusStyle: "sharp" | "imperial" | "pill") {
		const curr = draft();
		if (!curr) return;
		const next: LongwangTheme = { ...curr, radiusStyle };
		setDraft(next);
		props.onPreviewTheme(next);
	}

	async function handleSaveCustom(e: Event) {
		e.preventDefault();
		const curr = draft();
		if (!curr) return;
		const name = customName().trim() || "Custom Dragon Theme";
		const id =
			name
				.toLowerCase()
				.replace(/[^a-z0-9-]+/g, "-")
				.replace(/^-|-$/g, "") || `dragon-theme-${Date.now()}`;
		await props.onSaveCustomTheme({
			...curr,
			id,
			name,
			hanzi: curr.hanzi || "自訂龍紋",
			author: "User",
			builtin: false,
		});
	}

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-theme-modal-title"
			{...({ closedby: "any" } as any)}
			class="w-[820px] max-w-[95vw] h-[80vh] mx-auto mt-[8vh] overflow-hidden lw-corner-ornament"
		>
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5">
					<div class="w-6 h-6 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-xs font-bold">
						印
					</div>
					<h1 id="lw-theme-modal-title" class="text-sm font-semibold flex items-center gap-1.5">
						<Palette class="w-4 h-4 text-[var(--lw-amber)]" />
						<span>Imperial Theme Studio · .lwtheme Customizer</span>
					</h1>
				</div>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onClick={() => void props.onImportTheme()}
						class="px-2.5 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
					>
						<Download class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
						<span>Import .lwtheme</span>
					</button>
					<form method="dialog">
						<button
							type="submit"
							autofocus
							aria-label="Close Theme Studio"
							class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
						>
							<X class="w-4 h-4" />
						</button>
					</form>
				</div>
			</div>

			<div class="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 bg-[var(--lw-bg-panel)] overflow-hidden">
				{/* Left: Preset & Saved .lwtheme Gallery */}
				<div class="border-r border-[var(--lw-border)] p-3 overflow-y-auto lw-scroll space-y-2">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
						Installed .lwtheme Palettes
					</div>
					<Show when={props.themesDir}>
						<div class="text-[10px] font-mono-code text-[var(--lw-muted)] truncate">
							{props.themesDir}
						</div>
					</Show>
					<For each={props.themes}>
						{(theme) => {
							const active = () => theme.id === props.activeThemeId;
							return (
								<button
									type="button"
									onClick={() => {
										setDraft(structuredClone(theme));
										setCustomName(`${theme.name} Remix`);
										props.onSelectTheme(theme);
									}}
									class={`w-full p-2.5 rounded-[var(--lw-radius)] border text-left transition-all ${
										active()
											? "border-[var(--lw-jade)] bg-[var(--lw-btn-hover)] shadow-[0_0_16px_var(--lw-accent-glow)]"
											: "border-[var(--lw-border)] bg-[var(--lw-bg-void)] hover:border-[var(--lw-amber)]/60"
									}`}
								>
									<div class="flex items-center justify-between gap-2">
										<div class="min-w-0">
											<div class="text-xs font-semibold truncate">
												{theme.name}{" "}
												<span class="text-[11px] text-[var(--lw-amber)] font-normal">
													{theme.hanzi}
												</span>
											</div>
											<div class="text-[10px] font-mono-code text-[var(--lw-muted)]">
												{theme.mode} · {theme.radiusStyle ?? "imperial"} ·{" "}
												{theme.builtin ? "built-in" : ".lwtheme"}
											</div>
										</div>
										<div class="flex items-center gap-1 shrink-0">
											<span class="w-3.5 h-3.5 rounded-full border border-white/25" style={{ background: theme.tokens.jade }} />
											<span class="w-3.5 h-3.5 rounded-full border border-white/25" style={{ background: theme.tokens.amber }} />
											<span class="w-3.5 h-3.5 rounded-full border border-white/25" style={{ background: theme.tokens.cinnabar }} />
										</div>
									</div>
								</button>
							);
						}}
					</For>
				</div>

				{/* Right: Live Theme Forge (All UI + Window Controls + Menus + Syntax) */}
				<div class="p-3 overflow-y-auto lw-scroll">
					<Show when={draft()}>
						{(d) => (
							<form onSubmit={handleSaveCustom} class="space-y-3">
								<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
									Live UI, Window Chrome &amp; Syntax Forge
								</div>

								<div class="grid grid-cols-2 gap-2 text-xs">
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Jade Accent</span>
										<input type="color" value={d().tokens.jade} onInput={(e) => updateToken("jade", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Imperial Gold</span>
										<input type="color" value={d().tokens.amber} onInput={(e) => updateToken("amber", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Cinnabar Seal</span>
										<input type="color" value={d().tokens.cinnabar} onInput={(e) => updateToken("cinnabar", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Primary Text</span>
										<input type="color" value={d().tokens.text} onInput={(e) => updateToken("text", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Syntax Keyword</span>
										<input type="color" value={d().syntax.keyword} onInput={(e) => updateSyntax("keyword", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Syntax Function</span>
										<input type="color" value={d().syntax.fn} onInput={(e) => updateSyntax("fn", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Syntax Type</span>
										<input type="color" value={d().syntax.type} onInput={(e) => updateSyntax("type", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
									<label class="flex items-center justify-between p-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<span>Syntax String</span>
										<input type="color" value={d().syntax.string} onInput={(e) => updateSyntax("string", e.currentTarget.value)} class="w-7 h-5 bg-transparent border-0 cursor-pointer" />
									</label>
								</div>

								<div class="space-y-1">
									<div class="text-[11px] text-[var(--lw-muted)]">UI Corner Style</div>
									<div class="grid grid-cols-3 gap-1.5">
										{(["sharp", "imperial", "pill"] as const).map((r) => (
											<button
												type="button"
												onClick={() => updateRadius(r)}
												class={`py-1 text-xs rounded-[var(--lw-radius)] border capitalize ${
													(d().radiusStyle ?? "imperial") === r
														? "border-[var(--lw-jade)] bg-[var(--lw-btn-hover)] text-[var(--lw-jade)] font-semibold"
														: "border-[var(--lw-border)] text-[var(--lw-muted)]"
												}`}
											>
												{r}
											</button>
										))}
									</div>
								</div>

								<div class="flex gap-2 pt-2 border-t border-[var(--lw-border)]">
									<input
										type="text"
										value={customName()}
										onInput={(e) => setCustomName(e.currentTarget.value)}
										placeholder="Custom theme name..."
										aria-label="Custom theme name"
										class="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
									/>
									<button
										type="submit"
										class="px-3 py-1.5 text-xs rounded-[var(--lw-radius)] bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-1.5 shrink-0"
									>
										<Save class="w-3.5 h-3.5" />
										Save .lwtheme
									</button>
								</div>
							</form>
						)}
					</Show>
				</div>
			</div>
		</dialog>
	);
}
