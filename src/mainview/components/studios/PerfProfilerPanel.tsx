import { Activity, Flame, Gauge, Hammer, Play } from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import type { ProfilerResult } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface PerfProfilerPanelProps {
	workspaceRoot: string;
	activeFile: string | null;
	activeIsCpp: boolean;
	cppStandard: "c++23" | "c++20" | "c++17";
	onToast: (msg: string) => void;
}

export default function PerfProfilerPanel(props: PerfProfilerPanelProps) {
	const [result, setResult] = createSignal<ProfilerResult | null>(null);
	const [busy, setBusy] = createSignal(false);
	const [benchCmd, setBenchCmd] = createSignal("bun --version");
	const [benchIters, setBenchIters] = createSignal(5);

	async function runClangTrace() {
		if (!props.activeFile || !props.activeIsCpp) {
			props.onToast("Open a C/C++ file for Clang -ftime-trace");
			return;
		}
		setBusy(true);
		try {
			const res = await hostRpc.studioProfClangTrace({
				filePath: props.activeFile,
				cppStandard: props.cppStandard,
			});
			setResult(res);
			props.onToast(res.ok ? res.summary : "Clang trace failed");
		} finally {
			setBusy(false);
		}
	}

	async function runNinjaAudit() {
		if (!props.workspaceRoot) return;
		setBusy(true);
		try {
			const res = await hostRpc.studioProfNinjaLog({ rootPath: props.workspaceRoot });
			setResult(res);
			props.onToast(res.summary);
		} finally {
			setBusy(false);
		}
	}

	async function runBenchmark(e: Event) {
		e.preventDefault();
		if (!benchCmd().trim() || !props.workspaceRoot) return;
		setBusy(true);
		try {
			const res = await hostRpc.studioProfMicroBench({
				cwd: props.workspaceRoot,
				command: benchCmd().trim(),
				iterations: benchIters(),
			});
			setResult(res);
			props.onToast(res.summary);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div>
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
						<Activity class="w-3.5 h-3.5" />
						Performance &amp; Flame Profiler
					</div>
					<div class="text-[11px] text-[var(--lw-muted)]">
						Clang -ftime-trace · Ninja Log · Micro-Benchmarker
					</div>
				</div>

				<div class="flex flex-wrap gap-1.5">
					<button
						type="button"
						disabled={busy() || !props.activeIsCpp}
						onClick={() => void runClangTrace()}
						class="flex-1 min-w-[115px] px-2 py-1.5 rounded bg-[var(--lw-amber)] text-[#120b02] font-semibold text-[11px] flex items-center justify-center gap-1 disabled:opacity-45"
					>
						<Flame class="w-3.5 h-3.5" />
						-ftime-trace
					</button>
					<button
						type="button"
						disabled={busy()}
						onClick={() => void runNinjaAudit()}
						class="px-2.5 py-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[11px] flex items-center gap-1"
					>
						<Hammer class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
						Ninja Log
					</button>
				</div>

				<form onSubmit={runBenchmark} class="space-y-1">
					<div class="flex gap-1">
						<input
							type="text"
							value={benchCmd()}
							onInput={(e) => setBenchCmd(e.currentTarget.value)}
							placeholder="Command to benchmark..."
							class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
						/>
						<input
							type="number"
							min={2}
							max={20}
							value={benchIters()}
							onInput={(e) => setBenchIters(Number(e.currentTarget.value) || 5)}
							class="w-12 px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							title="Iterations"
						/>
						<button
							type="submit"
							disabled={busy()}
							class="px-2 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px] flex items-center gap-1"
						>
							<Play class="w-3 h-3" />
							Bench
						</button>
					</div>
				</form>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5">
				<Show
					when={result()}
					fallback={
						<div class="p-3 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] text-[var(--lw-muted)]">
							Run Clang <code>-ftime-trace</code>, audit <code>.ninja_log</code> compilation times, or execute an iterative command micro-benchmark.
						</div>
					}
				>
					{(res) => (
						<div class="space-y-2.5">
							<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1">
								<div class="flex items-center justify-between text-[10.5px]">
									<span
										class={
											res().ok
												? "text-[var(--lw-jade)] font-semibold"
												: "text-rose-400 font-semibold"
										}
									>
										{res().mode}
									</span>
									<span class="font-mono-code text-[var(--lw-amber)]">
										{res().totalMs} ms total
									</span>
								</div>
								<div class="text-[11px] text-[var(--lw-muted)]">{res().summary}</div>
								<Show when={res().benchStats}>
									{(st) => (
										<div class="grid grid-cols-3 gap-1 pt-1 font-mono-code text-[10px]">
											<div class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)]">
												Min: <span class="text-[var(--lw-jade)]">{st().minMs}ms</span>
											</div>
											<div class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)]">
												P50: <span class="text-[var(--lw-amber)]">{st().medianMs}ms</span>
											</div>
											<div class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)]">
												P95: <span class="text-rose-400">{st().p95Ms}ms</span>
											</div>
										</div>
									)}
								</Show>
							</div>

							<div class="space-y-1.5">
								<div class="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
									<Gauge class="w-3 h-3 text-[var(--lw-amber)]" />
									<span>Flamegraph Hotspots</span>
								</div>
								<For each={res().hotspots}>
									{(h) => (
										<div class="p-1.5 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] space-y-1">
											<div class="flex items-center justify-between gap-2 text-[10.5px] font-mono-code">
												<span class="truncate" title={h.detail || h.name}>
													{h.name}
												</span>
												<span class="shrink-0 text-[var(--lw-amber)]">
													{h.totalMs}ms ({h.pct}%)
												</span>
											</div>
											<div class="h-1.5 w-full rounded-full bg-[var(--lw-bg-panel)] overflow-hidden">
												<div
													style={{ width: `${Math.max(3, Math.min(100, h.pct))}%` }}
													class="h-full rounded-full bg-gradient-to-r from-[var(--lw-jade)] to-[var(--lw-amber)]"
												/>
											</div>
										</div>
									)}
								</For>
							</div>

							<Show when={res().rawLog}>
								<pre class="max-h-36 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code whitespace-pre-wrap break-words">
									{res().rawLog}
								</pre>
							</Show>
						</div>
					)}
				</Show>
			</div>
		</div>
	);
}
