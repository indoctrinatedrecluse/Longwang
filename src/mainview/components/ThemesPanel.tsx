import { Download, Palette, Save } from "lucide-solid";
import { For, Show, createEffect, createSignal } from "solid-js";
import type { LongwangTheme } from "../../shared/themeTypes";

export interface ThemesPanelProps {
	themes: LongwangTheme[];
	activeThemeId: string;
	themesDir: string;
	onSelectTheme: (theme: LongwangTheme) => void;
	onPreviewTheme: (theme: LongwangTheme) => void;
	onSaveCustomTheme: (theme: LongwangTheme) => Promise<void>;
	onImportTheme: () => Promise<void>;
}

export default function ThemesPanel(props: ThemesPanelProps) {
	const [draft, setDraft] = createSignal<LongwangTheme | null>(null);
	const [customName, setCustomName] = createSignal("");

	createEffect(() => {
		const active =
			props.themes.find((t) => t.id === props.activeThemeId) ?? props.themes[0];
		if (active) {
			setDraft(structuredClone(active));
			setCustomName(`${active.name} Remix`);
		}
	});

	function updateToken(
		key: keyof LongwangTheme["tokens"],
		val: string,
	) {
		const curr = draft();
		if (!curr) return;
		const next: LongwangTheme = {
			...curr,
			tokens: { ...curr.tokens, [key]: val },
		};
		setDraft(next);
		props.onPreviewTheme(next);
	}

	function updateSyntax(
		key: keyof LongwangTheme["syntax"],
		val: string,
	) {
		const curr = draft();
		if (!curr) return;
		const next: LongwangTheme = {
			...curr,
			syntax: { ...curr.syntax, [key]: val },
		};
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
		<div class="flex flex-col h-full min-h-0">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2">
				<div class="flex items-center justify-between">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
							Theme Studio · .lwtheme
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Switch & Forge Custom Palettes
						</div>
					</div>
					<button
						type="button"
						title="Import .lwtheme file"
						onClick={() => void props.onImportTheme()}
						class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[11px] flex items-center gap-1"
					>
						<Download class="w-3 h-3" />
						Import
					</button>
				</div>
				<Show when={props.themesDir}>
					<div
						class="text-[10px] font-mono-code text-[var(--lw-muted)] truncate"
						title={props.themesDir}
					>
						Dir: {props.themesDir}
					</div>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-3">
				{/* Preset & Saved .lwtheme List */}
				<div class="space-y-1.5">
					<For each={props.themes}>
						{(theme) => {
							const active = () => theme.id === props.activeThemeId;
							return (
								<button
									type="button"
									onClick={() => props.onSelectTheme(theme)}
									class={`w-full p-2 rounded-lg border text-left transition-colors ${
										active()
											? "border-[var(--lw-jade)] bg-[color-mix(in_srgb,var(--lw-jade)_12%,transparent)]"
											: "border-[var(--lw-border)] bg-[var(--lw-bg-void)] hover:border-[var(--lw-amber)]/50"
									}`}
								>
									<div class="flex items-center justify-between gap-2">
										<div class="min-w-0">
											<div class="text-xs font-semibold truncate">
												{theme.name}{" "}
												<span class="text-[10px] text-[var(--lw-amber)] font-normal">
													{theme.hanzi}
												</span>
											</div>
											<div class="text-[10px] font-mono-code text-[var(--lw-muted)]">
												{theme.mode} · {theme.builtin ? "built-in" : ".lwtheme"}
											</div>
										</div>
										<div class="flex items-center gap-1 shrink-0">
											<span
												class="w-3 h-3 rounded-full border border-white/20"
												style={{ background: theme.tokens.jade }}
											/>
											<span
												class="w-3 h-3 rounded-full border border-white/20"
												style={{ background: theme.tokens.amber }}
											/>
											<span
												class="w-3 h-3 rounded-full border border-white/20"
												style={{ background: theme.tokens.cinnabar }}
											/>
										</div>
									</div>
								</button>
							);
						}}
					</For>
				</div>

				{/* Live Theme Forge */}
				<Show when={draft()}>
					{(d) => (
						<form
							onSubmit={handleSaveCustom}
							class="p-2.5 rounded-lg border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2.5"
						>
							<div class="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
								<Palette class="w-3 h-3" />
								<span>Live .lwtheme Forge</span>
							</div>

							<div class="grid grid-cols-2 gap-2 text-[11px]">
								<label class="flex items-center justify-between gap-1">
									<span class="text-[var(--lw-muted)]">Jade</span>
									<input
										type="color"
										value={d().tokens.jade}
										onInput={(e) => updateToken("jade", e.currentTarget.value)}
										class="w-7 h-5 bg-transparent border-0 cursor-pointer"
									/>
								</label>
								<label class="flex items-center justify-between gap-1">
									<span class="text-[var(--lw-muted)]">Gold</span>
									<input
										type="color"
										value={d().tokens.amber}
										onInput={(e) => updateToken("amber", e.currentTarget.value)}
										class="w-7 h-5 bg-transparent border-0 cursor-pointer"
									/>
								</label>
								<label class="flex items-center justify-between gap-1">
									<span class="text-[var(--lw-muted)]">Cinnabar</span>
									<input
										type="color"
										value={d().tokens.cinnabar}
										onInput={(e) =>
											updateToken("cinnabar", e.currentTarget.value)
										}
										class="w-7 h-5 bg-transparent border-0 cursor-pointer"
									/>
								</label>
								<label class="flex items-center justify-between gap-1">
									<span class="text-[var(--lw-muted)]">Keyword</span>
									<input
										type="color"
										value={d().syntax.keyword}
										onInput={(e) =>
											updateSyntax("keyword", e.currentTarget.value)
										}
										class="w-7 h-5 bg-transparent border-0 cursor-pointer"
									/>
								</label>
								<label class="flex items-center justify-between gap-1">
									<span class="text-[var(--lw-muted)]">Function</span>
									<input
										type="color"
										value={d().syntax.fn}
										onInput={(e) => updateSyntax("fn", e.currentTarget.value)}
										class="w-7 h-5 bg-transparent border-0 cursor-pointer"
									/>
								</label>
								<label class="flex items-center justify-between gap-1">
									<span class="text-[var(--lw-muted)]">String</span>
									<input
										type="color"
										value={d().syntax.string}
										onInput={(e) =>
											updateSyntax("string", e.currentTarget.value)
										}
										class="w-7 h-5 bg-transparent border-0 cursor-pointer"
									/>
								</label>
							</div>

							<div class="flex gap-1.5 pt-1">
								<input
									type="text"
									value={customName()}
									onInput={(e) => setCustomName(e.currentTarget.value)}
									placeholder="Custom theme name..."
									aria-label="Custom theme name"
									class="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)]"
								/>
								<button
									type="submit"
									class="px-2 py-1 text-xs rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-1 shrink-0"
								>
									<Save class="w-3 h-3" />
									Save
								</button>
							</div>
						</form>
					)}
				</Show>
			</div>
		</div>
	);
}
