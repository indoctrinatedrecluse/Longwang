import {
	CheckCircle2,
	Circle,
	FlaskConical,
	Play,
	RefreshCw,
	XCircle,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type {
	DiscoveredTestCase,
	TestFrameworkId,
} from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface TestExplorerPanelProps {
	workspaceRoot: string;
	onOpenFile: (path: string, line?: number, col?: number) => void;
	onToast: (msg: string) => void;
}

export default function TestExplorerPanel(props: TestExplorerPanelProps) {
	const [frameworks, setFrameworks] = createSignal<TestFrameworkId[]>([]);
	const [tests, setTests] = createSignal<DiscoveredTestCase[]>([]);
	const [filter, setFilter] = createSignal("");
	const [running, setRunning] = createSignal(false);
	const [lastOutput, setLastOutput] = createSignal("");

	async function discover() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioTestsDiscover({ rootPath: props.workspaceRoot });
		setFrameworks(res.frameworksDetected);
		setTests(res.tests);
	}

	onMount(() => void discover());
	createEffect(() => {
		void props.workspaceRoot;
		void discover();
	});

	const filtered = () => {
		const q = filter().trim().toLowerCase();
		if (!q) return tests();
		return tests().filter(
			(t) =>
				t.name.toLowerCase().includes(q) ||
				t.suite.toLowerCase().includes(q) ||
				t.framework.toLowerCase().includes(q),
		);
	};

	async function runSingle(tc: DiscoveredTestCase) {
		setRunning(true);
		setTests((prev) =>
			prev.map((x) => (x.id === tc.id ? { ...x, status: "running" } : x)),
		);
		try {
			const res = await hostRpc.studioTestsRun({
				rootPath: props.workspaceRoot,
				framework: tc.framework,
				testName: tc.name,
				filePath: tc.filePath,
				testId: tc.id,
			});
			setLastOutput(res.output);
			setTests((prev) =>
				prev.map((x) =>
					x.id === tc.id
						? {
								...x,
								status: res.ok ? "passed" : "failed",
								durationMs: res.elapsedMs,
							}
						: x,
				),
			);
			props.onToast(res.ok ? `Passed: ${tc.name}` : `Failed: ${tc.name}`);
		} finally {
			setRunning(false);
		}
	}

	async function runAllInFramework(fw: TestFrameworkId) {
		setRunning(true);
		setTests((prev) =>
			prev.map((x) => (x.framework === fw ? { ...x, status: "running" } : x)),
		);
		try {
			const res = await hostRpc.studioTestsRun({
				rootPath: props.workspaceRoot,
				framework: fw,
			});
			setLastOutput(res.output);
			setTests((prev) =>
				prev.map((x) =>
					x.framework === fw
						? { ...x, status: res.ok ? "passed" : "failed", durationMs: res.elapsedMs }
						: x,
				),
			);
			props.onToast(
				res.ok
					? `${fw.toUpperCase()} suite passed (${res.elapsedMs}ms)`
					: `${fw.toUpperCase()} suite failed`,
			);
		} finally {
			setRunning(false);
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<FlaskConical class="w-3.5 h-3.5" />
							Test Explorer ({tests().length})
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							CTest · Bun · Cargo · Go · Pytest
						</div>
					</div>
					<button
						type="button"
						onClick={() => void discover()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Re-discover Tests"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>

				<input
					type="search"
					value={filter()}
					onInput={(e) => setFilter(e.currentTarget.value)}
					placeholder="Filter test cases..."
					class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
				/>

				<Show when={frameworks().length > 0}>
					<div class="flex flex-wrap gap-1">
						<For each={frameworks()}>
							{(fw) => (
								<button
									type="button"
									disabled={running()}
									onClick={() => void runAllInFramework(fw)}
									class="px-2 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[10.5px] flex items-center gap-1 disabled:opacity-50"
								>
									<Play class="w-3 h-3" />
									Run All {fw.toUpperCase()}
								</button>
							)}
						</For>
					</div>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-1.5">
				<Show
					when={filtered().length > 0}
					fallback={
						<div class="p-3 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] text-[var(--lw-muted)]">
							No matching test cases discovered in this workspace.
						</div>
					}
				>
					<For each={filtered()}>
						{(tc) => (
							<div class="px-2 py-1.5 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] flex items-center justify-between gap-2">
								<button
									type="button"
									onClick={() =>
										tc.filePath && props.onOpenFile(tc.filePath, tc.line ?? 1, 1)
									}
									class="min-w-0 flex-1 text-left flex items-center gap-1.5"
								>
									<Show when={tc.status === "passed"}>
										<CheckCircle2 class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
									</Show>
									<Show when={tc.status === "failed"}>
										<XCircle class="w-3.5 h-3.5 text-rose-400 shrink-0" />
									</Show>
									<Show when={tc.status === "idle" || tc.status === "running" || tc.status === "skipped"}>
										<Circle
											class={`w-3.5 h-3.5 shrink-0 ${
												tc.status === "running" ? "text-[var(--lw-amber)] animate-pulse" : "text-[var(--lw-muted)]"
											}`}
										/>
									</Show>
									<div class="min-w-0">
										<div class="truncate font-mono-code text-[11px]">{tc.name}</div>
										<div class="text-[10px] text-[var(--lw-muted)] truncate">
											{tc.framework} · {tc.suite}
											{tc.durationMs !== undefined ? ` · ${tc.durationMs}ms` : ""}
										</div>
									</div>
								</button>
								<button
									type="button"
									disabled={running()}
									onClick={() => void runSingle(tc)}
									class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-jade)] shrink-0"
									title={`Run ${tc.name}`}
								>
									<Play class="w-3 h-3" />
								</button>
							</div>
						)}
					</For>
				</Show>

				<Show when={lastOutput()}>
					<div class="space-y-1 pt-2">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Last Test Output
						</div>
						<pre class="max-h-48 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code whitespace-pre-wrap break-words">
							{lastOutput()}
						</pre>
					</div>
				</Show>
			</div>
		</div>
	);
}
