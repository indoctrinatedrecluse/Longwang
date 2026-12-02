import {
	ListChecks,
	Play,
	Plus,
	RefreshCw,
	Terminal,
	Trash2,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type { WorkspaceTaskItem } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface TaskRunnerPanelProps {
	workspaceRoot: string;
	onRunInTerminal: (command: string, cwd: string) => Promise<void>;
	onToast: (msg: string) => void;
}

export default function TaskRunnerPanel(props: TaskRunnerPanelProps) {
	const [tasks, setTasks] = createSignal<WorkspaceTaskItem[]>([]);
	const [adding, setAdding] = createSignal(false);
	const [name, setName] = createSignal("");
	const [cmd, setCmd] = createSignal("");
	const [capturedOut, setCapturedOut] = createSignal("");
	const [runningId, setRunningId] = createSignal<string | null>(null);

	async function loadTasks() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioTasksList({ rootPath: props.workspaceRoot });
		setTasks(res.tasks);
	}

	onMount(() => void loadTasks());
	createEffect(() => {
		void props.workspaceRoot;
		void loadTasks();
	});

	async function runCaptured(t: WorkspaceTaskItem) {
		setRunningId(t.id);
		try {
			const res = await hostRpc.studioTaskRunCaptured({
				command: t.command,
				cwd: t.cwd || props.workspaceRoot,
			});
			setCapturedOut(
				`[${t.name}] exit ${res.exitCode} (${res.elapsedMs}ms)\n\n${res.output}`,
			);
			props.onToast(res.ok ? `Task passed: ${t.name}` : `Task failed (exit ${res.exitCode})`);
		} finally {
			setRunningId(null);
		}
	}

	async function handleAddCustom(e: Event) {
		e.preventDefault();
		if (!name().trim() || !cmd().trim() || !props.workspaceRoot) return;
		await hostRpc.studioTaskSave({
			rootPath: props.workspaceRoot,
			task: {
				id: `custom:${crypto.randomUUID()}`,
				name: name().trim(),
				command: cmd().trim(),
				cwd: props.workspaceRoot,
				source: "custom",
			},
		});
		setName("");
		setCmd("");
		setAdding(false);
		await loadTasks();
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<ListChecks class="w-3.5 h-3.5" />
							Task Runner Matrix ({tasks().length})
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							package.json · CMake · .ps1 · .vscode · Custom
						</div>
					</div>
					<div class="flex gap-1">
						<button
							type="button"
							onClick={() => setAdding((v) => !v)}
							class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)]"
							title="Add Custom Task"
						>
							<Plus class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							onClick={() => void loadTasks()}
							class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
							title="Rescan Workspace Tasks"
						>
							<RefreshCw class="w-3.5 h-3.5" />
						</button>
					</div>
				</div>

				<Show when={adding()}>
					<form
						onSubmit={handleAddCustom}
						class="p-2 rounded border border-[var(--lw-border-accent)] bg-[var(--lw-bg-void)] space-y-1.5"
					>
						<input
							type="text"
							value={name()}
							onInput={(e) => setName(e.currentTarget.value)}
							placeholder="Task name..."
							class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[11px]"
						/>
						<input
							type="text"
							value={cmd()}
							onInput={(e) => setCmd(e.currentTarget.value)}
							placeholder="Command (e.g. bun run test)..."
							class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] font-mono-code text-[11px]"
						/>
						<button
							type="submit"
							class="w-full py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px]"
						>
							Save Task
						</button>
					</form>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-1.5">
				<For each={tasks()}>
					{(t) => (
						<div class="p-2 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] space-y-1">
							<div class="flex items-start justify-between gap-2">
								<div class="min-w-0">
									<div class="font-medium truncate">{t.name}</div>
									<div class="text-[10px] font-mono-code text-[var(--lw-muted)] truncate">
										[{t.source}] {t.command}
									</div>
								</div>
								<div class="flex items-center gap-1 shrink-0">
									<button
										type="button"
										title="Run in ConPTY Terminal"
										onClick={() =>
											void props.onRunInTerminal(t.command, t.cwd || props.workspaceRoot)
										}
										class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)]"
									>
										<Terminal class="w-3 h-3" />
									</button>
									<button
										type="button"
										disabled={runningId() !== null}
										title="Run & Capture Output"
										onClick={() => void runCaptured(t)}
										class="p-1 rounded border border-[var(--lw-jade)]/60 text-[var(--lw-jade)]"
									>
										<Play class="w-3 h-3" />
									</button>
									<Show when={t.source === "custom"}>
										<button
											type="button"
											onClick={() =>
												void hostRpc
													.studioTaskDelete({ rootPath: props.workspaceRoot, id: t.id })
													.then(() => loadTasks())
											}
											class="p-1 rounded text-[var(--lw-muted)] hover:text-rose-400"
										>
											<Trash2 class="w-3 h-3" />
										</button>
									</Show>
								</div>
							</div>
						</div>
					)}
				</For>

				<Show when={capturedOut()}>
					<pre class="max-h-48 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code whitespace-pre-wrap break-words mt-2">
						{capturedOut()}
					</pre>
				</Show>
			</div>
		</div>
	);
}
