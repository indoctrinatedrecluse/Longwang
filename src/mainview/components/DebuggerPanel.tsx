import {
	ArrowDownToLine,
	ArrowRight,
	ArrowUpFromLine,
	Bug,
	Eye,
	Pin,
	Play,
	Square,
	Terminal,
	Trash2,
	X,
} from "lucide-solid";
import { For, Show, createEffect, createSignal } from "solid-js";
import type { CppRunConfig, DebugSessionState } from "../../shared/ideTypes";

export interface DebuggerPanelProps {
	state: DebugSessionState;
	activeFile: string | null;
	activeRunConfig?: CppRunConfig | null;
	breakpoints: Array<{ filePath: string; line: number }>;
	gdbAvailable: string | null;
	onStart: () => Promise<void>;
	onStartConfig?: () => Promise<void>;
	onAction: (
		action: "continue" | "stepOver" | "stepInto" | "stepOut" | "stop",
	) => Promise<void>;
	onEval: (expr: string) => Promise<string>;
	onConsoleCmd?: (cmd: string) => Promise<void>;
	onJump: (filePath: string, line: number) => void;
	onRemoveBreakpoint: (filePath: string, line: number) => void;
	onClearBreakpoints?: () => void;
}

export default function DebuggerPanel(props: DebuggerPanelProps) {
	const [watchExpr, setWatchExpr] = createSignal("");
	const [watchHistory, setWatchHistory] = createSignal<
		Array<{ expr: string; value: string }>
	>([]);
	const [pinnedWatches, setPinnedWatches] = createSignal<
		Array<{ expr: string; value: string }>
	>([]);
	const [consoleInput, setConsoleInput] = createSignal("");

	// Auto-evaluate pinned watches whenever GDB pauses on a new location
	createEffect(() => {
		const active = props.state.active;
		const paused = props.state.paused;
		const line = props.state.currentLine;
		const framesCount = props.state.frames.length;
		void framesCount;
		if (!active || !paused) return;
		const currentPins = pinnedWatches();
		if (currentPins.length === 0) return;
		void Promise.all(
			currentPins.map(async (item) => ({
				expr: item.expr,
				value: await props.onEval(item.expr),
			})),
		).then((updated) => {
			setPinnedWatches(updated);
		});
		void line;
	});

	async function handleEval(e: Event) {
		e.preventDefault();
		const q = watchExpr().trim();
		if (!q) return;
		const val = await props.onEval(q);
		setWatchHistory((prev) => [{ expr: q, value: val }, ...prev.slice(0, 12)]);
		setWatchExpr("");
	}

	async function handlePinCurrent() {
		const q = watchExpr().trim();
		if (!q) return;
		if (pinnedWatches().some((p) => p.expr === q)) {
			setWatchExpr("");
			return;
		}
		const val = props.state.active ? await props.onEval(q) : "<pending pause>";
		setPinnedWatches((prev) => [...prev, { expr: q, value: val }]);
		setWatchExpr("");
	}

	async function handleSendConsole(e: Event) {
		e.preventDefault();
		const cmd = consoleInput().trim();
		if (!cmd || !props.onConsoleCmd) return;
		await props.onConsoleCmd(cmd);
		setConsoleInput("");
	}

	return (
		<div class="space-y-2.5 text-xs">
			{/* Transport Controls */}
			<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
				<div class="flex items-center justify-between gap-2">
					<span class="text-[10px] uppercase tracking-wider font-semibold text-[var(--lw-amber)] flex items-center gap-1 min-w-0 truncate">
						<Bug class="w-3.5 h-3.5 shrink-0" />
						<span class="truncate">GDB/MI Step Debugger</span>
					</span>
					<span
						class={`text-[10px] font-mono-code shrink-0 ${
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
							<>
								<button
									type="button"
									disabled={!props.gdbAvailable || !props.activeFile}
									onClick={() => void props.onStart()}
									class="flex-1 min-w-[130px] flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold disabled:opacity-45"
								>
									<Play class="w-3.5 h-3.5 shrink-0" />
									<span class="truncate">Debug File (Shift+F5)</span>
								</button>
								<Show
									when={
										props.activeRunConfig &&
										props.activeRunConfig.mode !== "active-file" &&
										props.onStartConfig
									}
								>
									<button
										type="button"
										disabled={!props.gdbAvailable}
										onClick={() => void props.onStartConfig?.()}
										class="flex-1 min-w-[130px] flex items-center justify-center gap-1 px-2.5 py-1.5 rounded border border-[var(--lw-amber)]/60 bg-[color-mix(in_srgb,var(--lw-amber)_15%,transparent)] text-[var(--lw-amber)] font-semibold disabled:opacity-45"
									>
										<Bug class="w-3.5 h-3.5 shrink-0" />
										<span class="truncate">
											Debug {props.activeRunConfig?.name}
										</span>
									</button>
								</Show>
							</>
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
				<div class="flex items-center justify-between gap-2">
					<span class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						Breakpoints ({props.breakpoints.length})
					</span>
					<Show when={props.breakpoints.length > 0 && props.onClearBreakpoints}>
						<button
							type="button"
							onClick={() => props.onClearBreakpoints?.()}
							class="text-[10px] text-[var(--lw-muted)] hover:text-rose-400"
						>
							Clear All
						</button>
					</Show>
				</div>
				<Show
					when={props.breakpoints.length > 0}
					fallback={
						<div class="text-[10.5px] text-[var(--lw-muted)] px-1">
							Click editor gutter to toggle (defaults to <code>main</code>).
						</div>
					}
				>
					<div class="space-y-1 max-h-32 overflow-y-auto lw-scroll">
						<For each={props.breakpoints}>
							{(bp) => (
								<div class="flex items-center justify-between px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]/60 font-mono-code text-[11px]">
									<button
										type="button"
										onClick={() => props.onJump(bp.filePath, bp.line)}
										class="truncate text-left hover:text-[var(--lw-jade)] min-w-0 flex-1"
									>
										<span class="text-rose-400 mr-1.5">●</span>
										{bp.filePath.split(/[/\\]/).pop()}:{bp.line}
									</button>
									<button
										type="button"
										onClick={() => props.onRemoveBreakpoint(bp.filePath, bp.line)}
										class="text-[var(--lw-muted)] hover:text-rose-400 p-0.5 shrink-0"
										title="Remove Breakpoint"
									>
										<Trash2 class="w-3 h-3" />
									</button>
								</div>
							)}
						</For>
					</div>
				</Show>
			</div>

			{/* Pinned Watch Expressions & Watch Evaluator */}
			<div class="space-y-1.5">
				<div class="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
					<Eye class="w-3 h-3 text-[var(--lw-jade)]" />
					<span>Watch &amp; Evaluate ({pinnedWatches().length} pinned)</span>
				</div>
				<form onSubmit={handleEval} class="flex flex-wrap gap-1">
					<input
						type="text"
						value={watchExpr()}
						onInput={(e) => setWatchExpr(e.currentTarget.value)}
						placeholder="Expr (e.g. *ptr, vec.size())..."
						aria-label="GDB watch expression"
						class="flex-1 min-w-[120px] px-2 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
					/>
					<button
						type="button"
						onClick={() => void handlePinCurrent()}
						title="Pin expression to auto-refresh on each stop"
						class="px-2 py-1 rounded border border-[var(--lw-amber)]/50 text-[var(--lw-amber)] text-[11px] flex items-center gap-1"
					>
						<Pin class="w-3 h-3" />
						Watch
					</button>
					<Show when={props.state.active}>
						<button
							type="submit"
							class="px-2 py-1 rounded border border-[var(--lw-jade)]/50 text-[var(--lw-jade)] text-[11px]"
						>
							Eval
						</button>
					</Show>
				</form>

				<Show when={pinnedWatches().length > 0}>
					<div class="space-y-0.5 max-h-28 overflow-y-auto lw-scroll font-mono-code text-[10.5px]">
						<For each={pinnedWatches()}>
							{(item) => (
								<div class="px-2 py-0.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]/50 flex items-center justify-between gap-1.5">
									<div class="truncate min-w-0">
										<span class="text-[var(--lw-amber)]">{item.expr}</span>{" "}
										={" "}
										<span class="text-[var(--lw-jade)]">{item.value}</span>
									</div>
									<button
										type="button"
										onClick={() =>
											setPinnedWatches((prev) =>
												prev.filter((w) => w.expr !== item.expr),
											)
										}
										class="text-[var(--lw-muted)] hover:text-rose-400 shrink-0"
										title="Unpin Watch"
									>
										<X class="w-3 h-3" />
									</button>
								</div>
							)}
						</For>
					</div>
				</Show>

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
			</div>

			{/* Locals */}
			<Show when={props.state.locals.length > 0}>
				<div class="space-y-1">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						Locals &amp; Args ({props.state.locals.length})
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
										fr.fullname &&
										fr.line > 0 &&
										props.onJump(fr.fullname, fr.line)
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

			{/* Console Output + Raw GDB/MI Command Bar */}
			<Show when={props.state.consoleOutput || props.state.active}>
				<div class="space-y-1">
					<div class="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						<Terminal class="w-3 h-3" />
						<span>GDB/MI Console</span>
					</div>
					<Show when={props.state.consoleOutput}>
						<pre class="max-h-28 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code whitespace-pre-wrap break-words text-[var(--lw-text)]">
							{props.state.consoleOutput}
						</pre>
					</Show>
					<Show when={props.state.active && props.onConsoleCmd}>
						<form onSubmit={handleSendConsole} class="flex gap-1">
							<input
								type="text"
								value={consoleInput()}
								onInput={(e) => setConsoleInput(e.currentTarget.value)}
								placeholder="GDB command (e.g. bt, info locals)..."
								class="flex-1 min-w-0 px-2 py-1 text-[10.5px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
							/>
							<button
								type="submit"
								class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[10.5px]"
							>
								Send
							</button>
						</form>
					</Show>
				</div>
			</Show>
		</div>
	);
}
