import {
	ArrowDownToLine,
	ArrowRight,
	ArrowUpFromLine,
	Bug,
	Play,
	Square,
	Trash2,
} from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import type { DebugSessionState } from "../../shared/ideTypes";

export interface DebuggerPanelProps {
	state: DebugSessionState;
	activeFile: string | null;
	breakpoints: Array<{ filePath: string; line: number }>;
	gdbAvailable: string | null;
	onStart: () => Promise<void>;
	onAction: (action: "continue" | "stepOver" | "stepInto" | "stepOut" | "stop") => Promise<void>;
	onEval: (expr: string) => Promise<string>;
	onJump: (filePath: string, line: number) => void;
	onRemoveBreakpoint: (filePath: string, line: number) => void;
}

export default function DebuggerPanel(props: DebuggerPanelProps) {
	const [watchExpr, setWatchExpr] = createSignal("");
	const [watchHistory, setWatchHistory] = createSignal<Array<{ expr: string; value: string }>>([]);

	async function handleEval(e: Event) {
		e.preventDefault();
		const q = watchExpr().trim();
		if (!q) return;
		const val = await props.onEval(q);
		setWatchHistory((prev) => [{ expr: q, value: val }, ...prev.slice(0, 12)]);
		setWatchExpr("");
	}

	return (
		<div class="space-y-2.5 text-xs">
			{/* Transport Controls */}
			<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
				<div class="flex items-center justify-between">
					<span class="text-[10px] uppercase tracking-wider font-semibold text-[var(--lw-amber)] flex items-center gap-1">
						<Bug class="w-3.5 h-3.5" />
						GDB/MI Step Debugger
					</span>
					<span
						class={`text-[10px] font-mono-code ${
							props.state.active ? "text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"
						}`}
					>
						{props.state.active
							? props.state.paused
								? `PAUSED L${props.state.currentLine ?? "?"}`
								: "RUNNING"
							: props.gdbAvailable
								? "GDB READY"
								: "NO GDB"}
					</span>
				</div>

				<div class="flex flex-wrap gap-1">
					<Show
						when={props.state.active}
						fallback={
							<button
								type="button"
								disabled={!props.gdbAvailable || !props.activeFile}
								onClick={() => void props.onStart()}
								class="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold disabled:opacity-45"
							>
								<Play class="w-3.5 h-3.5" />
								Compile (-g) & Debug (Shift+F5)
							</button>
						}
					>
						<button
							type="button"
							title="Continue (F5)"
							onClick={() => void props.onAction("continue")}
							class="px-2 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-1"
						>
							<Play class="w-3 h-3" />
							Cont
						</button>
						<button
							type="button"
							title="Step Over (F10)"
							onClick={() => void props.onAction("stepOver")}
							class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] flex items-center gap-1"
						>
							<ArrowRight class="w-3 h-3" />
							Over
						</button>
						<button
							type="button"
							title="Step Into (F11)"
							onClick={() => void props.onAction("stepInto")}
							class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] flex items-center gap-1"
						>
							<ArrowDownToLine class="w-3 h-3" />
							In
						</button>
						<button
							type="button"
							title="Step Out (Shift+F11)"
							onClick={() => void props.onAction("stepOut")}
							class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] flex items-center gap-1"
						>
							<ArrowUpFromLine class="w-3 h-3" />
							Out
						</button>
						<button
							type="button"
							title="Stop Debugger"
							onClick={() => void props.onAction("stop")}
							class="px-2 py-1 rounded border border-rose-500/40 text-rose-400 hover:bg-rose-500/15"
						>
							<Square class="w-3 h-3" />
						</button>
					</Show>
				</div>
			</div>

			{/* Breakpoints */}
			<div class="space-y-1">
				<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
					Breakpoints ({props.breakpoints.length}) — click gutter to toggle
				</div>
				<Show
					when={props.breakpoints.length > 0}
					fallback={
						<div class="text-[10.5px] text-[var(--lw-muted)] px-1">
							None set (auto-breaks at <code>main</code>).
						</div>
					}
				>
					<For each={props.breakpoints}>
						{(bp) => (
							<div class="flex items-center justify-between px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]/60 font-mono-code text-[11px]">
								<button
									type="button"
									onClick={() => props.onJump(bp.filePath, bp.line)}
									class="truncate text-left hover:text-[var(--lw-jade)]"
								>
									<span class="text-rose-400 mr-1.5">●</span>
									{bp.filePath.split(/[/\\]/).pop()}:{bp.line}
								</button>
								<button
									type="button"
									onClick={() => props.onRemoveBreakpoint(bp.filePath, bp.line)}
									class="text-[var(--lw-muted)] hover:text-rose-400 p-0.5"
								>
									<Trash2 class="w-3 h-3" />
								</button>
							</div>
						)}
					</For>
				</Show>
			</div>

			{/* Watch Expression Evaluator */}
			<Show when={props.state.active}>
				<form onSubmit={handleEval} class="flex gap-1">
					<input
						type="text"
						value={watchExpr()}
						onInput={(e) => setWatchExpr(e.currentTarget.value)}
						placeholder="Evaluate C++ expr (e.g. *ptr, vec.size())..."
						aria-label="GDB watch expression"
						class="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
					/>
					<button
						type="submit"
						class="px-2 py-1 rounded border border-[var(--lw-jade)]/50 text-[var(--lw-jade)] text-[11px]"
					>
						Eval
					</button>
				</form>
				<Show when={watchHistory().length > 0}>
					<div class="space-y-0.5 max-h-24 overflow-y-auto lw-scroll font-mono-code text-[10.5px]">
						<For each={watchHistory()}>
							{(item) => (
								<div class="px-2 py-0.5 rounded bg-[var(--lw-bg-void)] truncate">
									<span class="text-[var(--lw-amber)]">{item.expr}</span> ={" "}
									<span class="text-[var(--lw-jade)]">{item.value}</span>
								</div>
							)}
						</For>
					</div>
				</Show>
			</Show>

			{/* Locals */}
			<Show when={props.state.locals.length > 0}>
				<div class="space-y-1">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						Locals & Args ({props.state.locals.length})
					</div>
					<div class="max-h-32 overflow-y-auto lw-scroll space-y-0.5 font-mono-code text-[10.5px]">
						<For each={props.state.locals}>
							{(v) => (
								<div class="px-2 py-0.5 rounded bg-[var(--lw-bg-void)] flex items-center justify-between gap-2">
									<span class="text-[var(--lw-amber)] shrink-0">{v.name}</span>
									<span class="text-[var(--lw-text)] truncate">{v.value}</span>
								</div>
							)}
						</For>
					</div>
				</div>
			</Show>

			{/* Call Stack */}
			<Show when={props.state.frames.length > 0}>
				<div class="space-y-1">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						Call Stack ({props.state.frames.length})
					</div>
					<div class="max-h-28 overflow-y-auto lw-scroll space-y-0.5 font-mono-code text-[10.5px]">
						<For each={props.state.frames}>
							{(fr) => (
								<button
									type="button"
									onClick={() =>
										fr.fullname && fr.line > 0 && props.onJump(fr.fullname, fr.line)
									}
									class="w-full text-left px-2 py-0.5 rounded bg-[var(--lw-bg-void)] hover:bg-[var(--lw-bg-elevated)] flex items-center justify-between gap-1"
								>
									<span class="truncate text-[var(--lw-jade)]">
										#{fr.level} {fr.func}
									</span>
									<span class="text-[var(--lw-muted)] shrink-0">
										{fr.file}:{fr.line}
									</span>
								</button>
							)}
						</For>
					</div>
				</div>
			</Show>

			{/* Console Output */}
			<Show when={props.state.consoleOutput}>
				<div class="space-y-1">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						GDB MI Console
					</div>
					<pre class="max-h-28 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code whitespace-pre-wrap text-[var(--lw-text)]">
						{props.state.consoleOutput}
					</pre>
				</div>
			</Show>
		</div>
	);
}
