import { Cpu, FileCode, Layers, RefreshCw, ShieldAlert } from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import type { CppAssemblyResult } from "../../shared/ideTypes";
import type { CppOutlineResult } from "../../shared/rpcSchema";
import type {
	CppIncludeGraphResult,
	CppStructLayout,
} from "../../shared/studioTypes";
import { hostRpc } from "../lib/rpcClient";

export interface CompilerExplorerPanelProps {
	workspaceRoot: string;
	activeFile: string | null;
	activeText: string;
	activeIsCpp: boolean;
	cppOutline: CppOutlineResult | null;
	onOpenFile: (path: string, line?: number, col?: number) => void;
	onApplyActiveText?: (newText: string) => void;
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
	const [includeGraph, setIncludeGraph] = createSignal<CppIncludeGraphResult | null>(null);
	const [structLayouts, setStructLayouts] = createSignal<CppStructLayout[]>([]);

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

	async function scanIncludesAndStructs() {
		if (!props.activeIsCpp || !props.activeFile) return;
		const [ig, sl] = await Promise.all([
			hostRpc.cppIncludeGraph({
				filePath: props.activeFile,
				rootPath: props.workspaceRoot,
			}),
			hostRpc.cppStructLayout({ source: props.activeText }),
		]);
		setIncludeGraph(ig);
		setStructLayouts(sl.layouts);
	}

	async function injectPragmaOnce(targetPath: string) {
		const res = await hostRpc.cppEnsurePragmaOnce({ filePath: targetPath });
		if (res.ok && res.updatedText && targetPath === props.activeFile) {
			props.onApplyActiveText?.(res.updatedText);
		}
		await scanIncludesAndStructs();
	}

	return (
		<div class="space-y-2.5 text-xs">
			<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
				<div class="flex flex-wrap items-center justify-between gap-1.5">
					<span class="text-[10px] uppercase tracking-wider font-semibold text-[var(--lw-amber)] flex items-center gap-1">
						<Cpu class="w-3.5 h-3.5" />
						ASM &amp; Struct Layout Explorer
					</span>
					<div class="flex gap-1">
						<button
							type="button"
							disabled={!props.activeIsCpp}
							onClick={() => void scanIncludesAndStructs()}
							class="px-2 py-1 rounded border border-[var(--lw-jade)]/50 text-[var(--lw-jade)] text-[10.5px] font-medium disabled:opacity-45"
						>
							Inc / ABI
						</button>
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

			{/* Struct / Class Memory Layout & Padding Estimator */}
			<Show when={structLayouts().length > 0}>
				<div class="space-y-1.5">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
						<Layers class="w-3 h-3" />
						Struct ABI Memory Layout ({structLayouts().length})
					</div>
					<For each={structLayouts()}>
						{(st) => (
							<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1 font-mono-code text-[10.5px]">
								<div class="flex items-center justify-between">
									<span class="text-[var(--lw-jade)] font-semibold">
										struct {st.structName}
									</span>
									<span class="text-[var(--lw-amber)]">
										sizeof={st.totalSize}B · alignof={st.alignment}
									</span>
								</div>
								<div class="space-y-0.5">
									<For each={st.fields}>
										{(f) => (
											<>
												<Show when={f.paddingBefore > 0}>
													<div class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px]">
														+{f.paddingBefore}B alignment padding
													</div>
												</Show>
												<div class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)] flex items-center justify-between gap-2">
													<span class="truncate">
														@{f.offset} <span class="text-[var(--lw-amber)]">{f.typeName}</span> {f.name}
													</span>
													<span class="text-[var(--lw-muted)] shrink-0">{f.size}B</span>
												</div>
											</>
										)}
									</For>
									<Show when={st.tailPadding > 0}>
										<div class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px]">
											+{st.tailPadding}B tail padding
										</div>
									</Show>
								</div>
							</div>
						)}
					</For>
				</div>
			</Show>

			{/* Recursive #include Dependency Tree & Header Guard Checker */}
			<Show when={includeGraph()}>
				{(ig) => (
					<div class="space-y-1.5">
						<div class="flex items-center justify-between">
							<span class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold flex items-center gap-1">
								<FileCode class="w-3 h-3" />
								Recursive #include Tree ({ig().nodes.length})
							</span>
							<Show
								when={
									!ig().rootHasPragmaOnce &&
									/\.(h|hpp|hxx)$/i.test(ig().rootFile)
								}
							>
								<button
									type="button"
									onClick={() => void injectPragmaOnce(ig().rootFile)}
									class="px-1.5 py-0.5 rounded border border-[var(--lw-amber)] text-[var(--lw-amber)] text-[10px]"
								>
									+ #pragma once
								</button>
							</Show>
						</div>
						<Show when={ig().duplicateIncludes.length > 0}>
							<div class="p-1.5 rounded border border-amber-500/40 bg-amber-500/10 text-[10.5px] text-[var(--lw-amber)] flex items-center gap-1">
								<ShieldAlert class="w-3.5 h-3.5 shrink-0" />
								<span>Duplicates: {ig().duplicateIncludes.join(", ")}</span>
							</div>
						</Show>
						<div class="max-h-40 overflow-y-auto lw-scroll space-y-0.5 font-mono-code text-[10.5px]">
							<For each={ig().nodes}>
								{(node) => (
									<button
										type="button"
										onClick={() =>
											node.resolvedPath && props.onOpenFile(node.resolvedPath, 1, 1)
										}
										style={{ "padding-left": `${node.depth * 10}px` }}
										class="w-full text-left pr-2 py-0.5 rounded bg-[var(--lw-bg-void)] hover:bg-[var(--lw-bg-elevated)] flex items-center justify-between"
									>
										<span class={node.system ? "text-[var(--lw-jade)]" : "text-[var(--lw-amber)]"}>
											{node.system ? `<${node.header}>` : `"${node.header}"`}
											{node.cycle ? " [CYCLE]" : ""}
										</span>
										<span class="text-[10px] text-[var(--lw-muted)]">
											{node.hasHeaderGuard === false ? "NO GUARD" : `L${node.line}`}
										</span>
									</button>
								)}
							</For>
						</div>
					</div>
				)}
			</Show>

			{/* Fallback flat Translation Unit #includes before button click */}
			<Show when={!includeGraph() && props.cppOutline && props.cppOutline.includes.length > 0}>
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
