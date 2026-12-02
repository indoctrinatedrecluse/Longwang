import {
	Binary,
	Bug,
	Cpu,
	Layers,
	RefreshCw,
} from "lucide-solid";
import { For, Show, createEffect, createSignal } from "solid-js";
import type { CppRunConfig, DebugSessionState } from "../../../shared/ideTypes";
import type {
	GdbDisasmLine,
	GdbRegisterEntry,
	GdbThreadInfo,
} from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";
import DebuggerPanel from "../DebuggerPanel";

export interface DebugWatchStudioPanelProps {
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
	onConsoleCmd: (cmd: string) => Promise<void>;
	onJump: (filePath: string, line: number) => void;
	onRemoveBreakpoint: (filePath: string, line: number) => void;
	onClearBreakpoints: () => void;
	onToast: (msg: string) => void;
}

export default function DebugWatchStudioPanel(props: DebugWatchStudioPanelProps) {
	const [subTab, setSubTab] = createSignal<"watch" | "memory" | "cpu">("watch");
	const [threads, setThreads] = createSignal<GdbThreadInfo[]>([]);
	const [registers, setRegisters] = createSignal<GdbRegisterEntry[]>([]);
	const [disasm, setDisasm] = createSignal<GdbDisasmLine[]>([]);
	const [memAddr, setMemAddr] = createSignal("$rsp");
	const [memCount, setMemCount] = createSignal(128);
	const [memLines, setMemLines] = createSignal<string[]>([]);
	const [memBegin, setMemBegin] = createSignal("");
	const [condFile, setCondFile] = createSignal("");
	const [condLine, setCondLine] = createSignal(0);
	const [condExpr, setCondExpr] = createSignal("");

	async function refreshHardwareState() {
		if (!props.state.active || !props.state.paused) return;
		const [tRes, rRes, dRes] = await Promise.all([
			hostRpc.dbgGetThreads(),
			hostRpc.dbgGetRegisters(),
			hostRpc.dbgDisassemble(),
		]);
		setThreads(tRes.threads);
		setRegisters(rRes.registers);
		setDisasm(dRes.lines);
	}

	createEffect(() => {
		const active = props.state.active;
		const paused = props.state.paused;
		const line = props.state.currentLine;
		void line;
		if (active && paused) {
			void refreshHardwareState();
		}
	});

	async function handleReadMem(e?: Event) {
		e?.preventDefault();
		if (!props.state.active) {
			props.onToast("Start a debug session first");
			return;
		}
		const res = await hostRpc.dbgReadMemory({
			addressExpr: memAddr().trim() || "$rsp",
			count: memCount(),
		});
		if (res.ok) {
			setMemBegin(res.begin);
			setMemLines(res.hexLines);
		} else {
			props.onToast(res.error ?? "Failed to read memory");
		}
	}

	async function handleApplyCondition(e: Event) {
		e.preventDefault();
		if (!condFile() || condLine() <= 0) return;
		const res = await hostRpc.dbgSetCondition({
			filePath: condFile(),
			line: condLine(),
			condition: condExpr(),
		});
		props.onToast(res.ok ? "Updated breakpoint condition" : (res.error ?? "Failed"));
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Bug class="w-3.5 h-3.5" />
							Debug &amp; Watch Studio Pro
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Threads · Conditions · Memory Hex · Disasm · Registers
						</div>
					</div>
					<Show when={props.state.active && props.state.paused}>
						<button
							type="button"
							onClick={() => void refreshHardwareState()}
							class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
							title="Refresh Threads, Registers & Disasm"
						>
							<RefreshCw class="w-3.5 h-3.5" />
						</button>
					</Show>
				</div>

				<div class="grid grid-cols-3 gap-1 bg-[var(--lw-bg-void)] p-0.5 rounded border border-[var(--lw-border)] text-[10.5px]">
					<button
						type="button"
						onClick={() => setSubTab("watch")}
						class={`py-1 rounded font-medium ${subTab() === "watch" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						Watch &amp; BPs
					</button>
					<button
						type="button"
						onClick={() => setSubTab("memory")}
						class={`py-1 rounded font-medium ${subTab() === "memory" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						Memory Hex
					</button>
					<button
						type="button"
						onClick={() => setSubTab("cpu")}
						class={`py-1 rounded font-medium ${subTab() === "cpu" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						CPU &amp; Asm
					</button>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-3">
				<Show when={subTab() === "watch"}>
					{/* Active Threads Selector */}
					<Show when={threads().length > 0}>
						<div class="space-y-1">
							<div class="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
								<Layers class="w-3 h-3 text-[var(--lw-jade)]" />
								<span>Threads ({threads().length})</span>
							</div>
							<select
								value={threads().find((t) => t.current)?.id ?? ""}
								onChange={(e) => void hostRpc.dbgSelectThread({ threadId: e.currentTarget.value })}
								class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							>
								<For each={threads()}>
									{(t) => (
										<option value={t.id}>
											#{t.id} {t.frameFunc ?? t.targetId} ({t.state})
										</option>
									)}
								</For>
							</select>
						</div>
					</Show>

					{/* Conditional Breakpoint Setter */}
					<Show when={props.state.active && props.breakpoints.length > 0}>
						<form
							onSubmit={handleApplyCondition}
							class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1.5"
						>
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
								Conditional Breakpoint
							</div>
							<div class="flex gap-1">
								<select
									value={`${condFile()}|${condLine()}`}
									onChange={(e) => {
										const [f, l] = e.currentTarget.value.split("|");
										setCondFile(f || "");
										setCondLine(Number(l) || 0);
									}}
									class="flex-1 min-w-0 px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] font-mono-code text-[10.5px]"
								>
									<option value="|0">Select breakpoint…</option>
									<For each={props.breakpoints}>
										{(bp) => (
											<option value={`${bp.filePath}|${bp.line}`}>
												{bp.filePath.split(/[/\\]/).pop()}:{bp.line}
											</option>
										)}
									</For>
								</select>
							</div>
							<div class="flex gap-1">
								<input
									type="text"
									value={condExpr()}
									onInput={(e) => setCondExpr(e.currentTarget.value)}
									placeholder="Condition (e.g. i == 42, blank clears)"
									class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] font-mono-code text-[10.5px]"
								/>
								<button
									type="submit"
									class="px-2 py-1 rounded border border-[var(--lw-amber)] text-[var(--lw-amber)] text-[10.5px] font-semibold"
								>
									Set
								</button>
							</div>
						</form>
					</Show>

					<DebuggerPanel
						state={props.state}
						activeFile={props.activeFile}
						activeRunConfig={props.activeRunConfig}
						breakpoints={props.breakpoints}
						gdbAvailable={props.gdbAvailable}
						onStart={props.onStart}
						onStartConfig={props.onStartConfig}
						onAction={props.onAction}
						onEval={props.onEval}
						onConsoleCmd={props.onConsoleCmd}
						onJump={props.onJump}
						onRemoveBreakpoint={props.onRemoveBreakpoint}
						onClearBreakpoints={props.onClearBreakpoints}
					/>
				</Show>

				<Show when={subTab() === "memory"}>
					<form onSubmit={handleReadMem} class="space-y-2">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold flex items-center gap-1">
							<Binary class="w-3 h-3 text-[var(--lw-amber)]" />
							<span>Live Process Memory Hex Dump</span>
						</div>
						<div class="flex gap-1">
							<input
								type="text"
								value={memAddr()}
								onInput={(e) => setMemAddr(e.currentTarget.value)}
								placeholder="Addr or expr (e.g. $rsp, &buf)"
								class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							/>
							<select
								value={memCount()}
								onChange={(e) => setMemCount(Number(e.currentTarget.value))}
								class="px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							>
								<option value={64}>64 B</option>
								<option value={128}>128 B</option>
								<option value={256}>256 B</option>
							</select>
							<button
								type="submit"
								class="px-2.5 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px]"
							>
								Read
							</button>
						</div>
						<Show when={memLines().length > 0}>
							<div class="text-[10px] font-mono-code text-[var(--lw-jade)]">
								Region Start: {memBegin()}
							</div>
							<pre class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code overflow-x-auto lw-scroll text-[var(--lw-text)]">
								{memLines().join("\n")}
							</pre>
						</Show>
					</form>
				</Show>

				<Show when={subTab() === "cpu"}>
					<div class="space-y-3">
						<div class="space-y-1">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold flex items-center gap-1">
								<Cpu class="w-3 h-3 text-[var(--lw-jade)]" />
								<span>CPU Registers ({registers().length})</span>
							</div>
							<div class="grid grid-cols-1 gap-0.5 max-h-48 overflow-y-auto lw-scroll font-mono-code text-[10.5px]">
								<For each={registers()}>
									{(r) => (
										<div class="px-2 py-0.5 rounded bg-[var(--lw-bg-void)] flex items-center justify-between gap-2">
											<span class="text-[var(--lw-amber)] uppercase">{r.name}</span>
											<span class="text-[var(--lw-text)] truncate">{r.value}</span>
										</div>
									)}
								</For>
							</div>
						</div>

						<div class="space-y-1">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
								Disassembly around $pc ({disasm().length})
							</div>
							<div class="max-h-56 overflow-y-auto lw-scroll font-mono-code text-[10px] space-y-0.5 p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
								<For each={disasm()}>
									{(d) => (
										<div class="flex items-start gap-2">
											<span class="text-[var(--lw-jade)] shrink-0">{d.address}</span>
											<span class="text-[var(--lw-text)] break-all">{d.inst}</span>
										</div>
									)}
								</For>
							</div>
						</div>
					</div>
				</Show>
			</div>
		</div>
	);
}
