import { Check, Regex } from "lucide-solid";
import { For, Show, createMemo, createSignal } from "solid-js";

export interface RegexSandboxPanelProps {
	activeFile: string | null;
	activeText: string;
	onApplyText: (newText: string) => void;
	onToast: (msg: string) => void;
}

const PRESETS: Array<{ label: string; pattern: string; flags: string }> = [
	{ label: "#include", pattern: `#include\\s+[<"]([^>"]+)[>"]`, flags: "g" },
	{ label: "TODO/FIXME", pattern: `(TODO|FIXME|HACK):?\\s*(.*)`, flags: "gi" },
	{ label: "IPv4", pattern: `\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b`, flags: "g" },
	{ label: "URL", pattern: `https?:\\/\\/[^\\s"')]+`, flags: "g" },
	{ label: "C++ fn", pattern: `([A-Za-z_][\\w:<>]+)\\s+([A-Za-z_][\\w]+)\\s*\\(([^)]*)\\)`, flags: "g" },
];

export default function RegexSandboxPanel(props: RegexSandboxPanelProps) {
	const [pattern, setPattern] = createSignal(`#include\\s+[<"]([^>"]+)[>"]`);
	const [flags, setFlags] = createSignal("g");
	const [replaceWith, setReplaceWith] = createSignal("$1");
	const [sourceMode, setSourceMode] = createSignal<"buffer" | "custom">("buffer");
	const [customSample, setCustomSample] = createSignal(
		`#include <iostream>\n#include "longwang.hpp"\n// TODO: verify C++23 ranges\n`,
	);

	const targetText = () =>
		sourceMode() === "buffer" && props.activeFile ? props.activeText : customSample();

	const evalResult = createMemo(() => {
		const pat = pattern();
		if (!pat) return { ok: true, matches: [], replaced: targetText(), error: "" };
		try {
			const cleanFlags = [...new Set(flags().replace(/[^gimsuvy]/g, ""))].join("");
			const re = new RegExp(pat, cleanFlags);
			const text = targetText();
			const matches: Array<{ index: number; full: string; groups: string[] }> = [];
			if (re.global) {
				let m: RegExpExecArray | null;
				let guard = 0;
				while ((m = re.exec(text)) !== null && guard++ < 250) {
					matches.push({
						index: m.index,
						full: m[0],
						groups: m.slice(1).map((g) => g ?? ""),
					});
					if (m[0] === "") re.lastIndex++;
				}
			} else {
				const m = re.exec(text);
				if (m) {
					matches.push({
						index: m.index,
						full: m[0],
						groups: m.slice(1).map((g) => g ?? ""),
					});
				}
			}
			const replaced = text.replace(new RegExp(pat, cleanFlags), replaceWith());
			return { ok: true, matches, replaced, error: "" };
		} catch (err) {
			return {
				ok: false,
				matches: [],
				replaced: "",
				error: err instanceof Error ? err.message : String(err),
			};
		}
	});

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Regex class="w-3.5 h-3.5" />
							Regex Sandbox &amp; Replace
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Capture Groups · Presets · Live Replace
						</div>
					</div>
					<div class="flex rounded border border-[var(--lw-border)] overflow-hidden text-[10px]">
						<button
							type="button"
							onClick={() => setSourceMode("buffer")}
							class={`px-2 py-0.5 ${sourceMode() === "buffer" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)] font-semibold" : "text-[var(--lw-muted)]"}`}
						>
							Buffer
						</button>
						<button
							type="button"
							onClick={() => setSourceMode("custom")}
							class={`px-2 py-0.5 ${sourceMode() === "custom" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)] font-semibold" : "text-[var(--lw-muted)]"}`}
						>
							Sample
						</button>
					</div>
				</div>

				<div class="flex gap-1">
					<input
						type="text"
						value={pattern()}
						onInput={(e) => setPattern(e.currentTarget.value)}
						placeholder="Regex pattern..."
						class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
					/>
					<input
						type="text"
						value={flags()}
						onInput={(e) => setFlags(e.currentTarget.value)}
						placeholder="gims"
						class="w-12 px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px] text-[var(--lw-amber)]"
						title="Regex Flags"
					/>
				</div>

				<div class="flex flex-wrap gap-1">
					<For each={PRESETS}>
						{(p) => (
							<button
								type="button"
								onClick={() => {
									setPattern(p.pattern);
									setFlags(p.flags);
								}}
								class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[10px] font-mono-code"
							>
								{p.label}
							</button>
						)}
					</For>
				</div>

				<div class="flex gap-1">
					<input
						type="text"
						value={replaceWith()}
						onInput={(e) => setReplaceWith(e.currentTarget.value)}
						placeholder="Replace template ($1, $2...)"
						class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
					/>
					<Show when={props.activeFile && sourceMode() === "buffer"}>
						<button
							type="button"
							disabled={!evalResult().ok || evalResult().matches.length === 0}
							onClick={() => {
								props.onApplyText(evalResult().replaced);
								props.onToast(`Applied regex replace (${evalResult().matches.length} matches)`);
							}}
							class="px-2 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[10.5px] flex items-center gap-1 disabled:opacity-45"
						>
							<Check class="w-3 h-3" />
							Apply
						</button>
					</Show>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5">
				<Show when={sourceMode() === "custom"}>
					<textarea
						rows={4}
						value={customSample()}
						onInput={(e) => setCustomSample(e.currentTarget.value)}
						class="w-full p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
					/>
				</Show>

				<Show when={!evalResult().ok}>
					<div class="p-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 font-mono-code text-[11px]">
						{evalResult().error}
					</div>
				</Show>

				<Show when={evalResult().ok}>
					<div class="text-[10.5px] font-mono-code text-[var(--lw-jade)]">
						{evalResult().matches.length} match(es)
					</div>
					<div class="space-y-1 max-h-60 overflow-y-auto lw-scroll">
						<For each={evalResult().matches}>
							{(m, idx) => (
								<div class="p-1.5 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] font-mono-code text-[10.5px] space-y-0.5">
									<div class="flex items-center justify-between text-[10px] text-[var(--lw-muted)]">
										<span>Match #{idx() + 1}</span>
										<span>@{m.index}</span>
									</div>
									<div class="text-[var(--lw-amber)] break-all">{m.full}</div>
									<Show when={m.groups.length > 0}>
										<div class="text-[10px] text-[var(--lw-jade)]">
											Groups: {m.groups.map((g, gi) => `$${gi + 1}=${JSON.stringify(g)}`).join(" · ")}
										</div>
									</Show>
								</div>
							)}
						</For>
					</div>
				</Show>
			</div>
		</div>
	);
}
