import { Cpu, FileCode, RefreshCw } from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import type { CppAssemblyResult } from "../../shared/ideTypes";
import type { CppOutlineResult } from "../../shared/rpcSchema";

export interface CompilerExplorerPanelProps {
	activeFile: string | null;
	activeIsCpp: boolean;
	cppOutline: CppOutlineResult | null;
	onExplore: (
		mode: "assembly" | "preprocessed",
		optLevel: "-O0" | "-O1" | "-O2" | "-O3",
	) => Promise<CppAssemblyResult>;
}

export default function CompilerExplorerPanel(
	props: CompilerExplorerPanelProps,
) {
	const [mode, setMode] = createSignal<"assembly" | "preprocessed">("assembly");
	const [optLevel, setOptLevel] = createSignal<"-O0" | "-O1" | "-O2" | "-O3">("-O2");
	const [loading, setLoading] = createSignal(false);
	const [result, setResult] = createSignal<CppAssemblyResult | null>(null);

	async function runExplore() {
		if (!props.activeIsCpp) return;
		setLoading(true);
		try {
			const res = await props.onExplore(mode(), optLevel());
			setResult(res);
		} finally {
			setLoading(false);
		}
	}

	return (
		<div class="space-y-2.5 text-xs">
			<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
				<div class="flex items-center justify-between">
					<span class="text-[10px] uppercase tracking-wider font-semibold text-[var(--lw-amber)] flex items-center gap-1">
						<Cpu class="w-3.5 h-3.5" />
						ASM &amp; Preprocessor Explorer
					</span>
					<button
						type="button"
						disabled={loading() || !props.activeIsCpp}
						onClick={() => void runExplore()}
						class="px-2 py-1 rounded bg-[var(--lw-amber)] text-[#140802] font-semibold flex items-center gap-1 disabled:opacity-45"
					>
						<RefreshCw class={`w-3 h-3 ${loading() ? "animate-spin" : ""}`} />
						{loading() ? "Compiling..." : "Inspect"}
					</button>
				</div>

				<div class="grid grid-cols-2 gap-1.5">
					<select
						aria-label="Compiler explorer output mode"
						value={mode()}
						onChange={(e) =>
							setMode(e.currentTarget.value as "assembly" | "preprocessed")
						}
						class="px-1.5 py-1 text-[11px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)]"
					>
						<option value="assembly">Intel x64 Assembly (-S)</option>
						<option value="preprocessed">Preprocessed Source (-E)</option>
					</select>
					<select
						aria-label="Optimization level"
						value={optLevel()}
						onChange={(e) =>
							setOptLevel(
								e.currentTarget.value as "-O0" | "-O1" | "-O2" | "-O3",
							)
						}
						class="px-1.5 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-jade)]"
					>
						<option value="-O0">-O0 (Debug)</option>
						<option value="-O1">-O1 (Opt)</option>
						<option value="-O2">-O2 (Release)</option>
						<option value="-O3">-O3 (Max)</option>
					</select>
				</div>

				<Show when={result()}>
					{(res) => (
						<div class="space-y-1">
							<div class="flex items-center justify-between text-[10px] font-mono-code text-[var(--lw-muted)]">
								<span class={res().ok ? "text-[var(--lw-jade)]" : "text-rose-400"}>
									{res().compilerUsed} · {res().optLevel}
									{res().demangled ? " · c++filt" : ""}
								</span>
								<span>{res().elapsedMs}ms</span>
							</div>
							<pre class="max-h-60 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[10.5px] font-mono-code whitespace-pre text-[var(--lw-text)]">
								{res().output}
							</pre>
						</div>
					)}
				</Show>
			</div>

			{/* Header #include Graph */}
			<Show when={props.cppOutline && props.cppOutline.includes.length > 0}>
				<div class="space-y-1">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold flex items-center gap-1">
						<FileCode class="w-3 h-3" />
						Translation Unit #includes ({props.cppOutline!.includes.length})
					</div>
					<div class="max-h-36 overflow-y-auto lw-scroll space-y-0.5 font-mono-code text-[11px]">
						<For each={props.cppOutline!.includes}>
							{(inc) => (
								<div class="px-2 py-0.5 rounded bg-[var(--lw-bg-void)] flex items-center justify-between">
									<span class={inc.system ? "text-[var(--lw-jade)]" : "text-[var(--lw-amber)]"}>
										{inc.system ? `<${inc.header}>` : `"${inc.header}"`}
									</span>
									<span class="text-[10px] text-[var(--lw-muted)]">L{inc.line}</span>
								</div>
							)}
						</For>
					</div>
				</div>
			</Show>
		</div>
	);
}
