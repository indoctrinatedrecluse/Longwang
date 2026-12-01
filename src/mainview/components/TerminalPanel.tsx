import { AlertTriangle, Play, RotateCcw, Terminal as TerminalIcon, Trash2, X, Zap } from "lucide-solid";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { PolyglotRunResult } from "../../shared/ideTypes";
import type { LspDiagnostic } from "../../shared/rpcSchema";
import type {
	ResolvedLanguageToolchain,
	ResolvedShell,
} from "../../shared/toolchainTypes";
import { hostRpc, onPtyExit, onPtyOutput } from "../lib/rpcClient";

export interface TerminalPanelProps {
	workspaceRoot: string;
	diagnosticsMap: Record<string, LspDiagnostic[]>;
	shells: ResolvedShell[];
	selectedShellId: string;
	onSelectShell: (shellId: string) => void;
	activeTab?: "terminal" | "problems" | "runner";
	onTabChange?: (tab: "terminal" | "problems" | "runner") => void;
	runnerEnabled?: boolean;
	languageToolchains?: ResolvedLanguageToolchain[];
	polyglotRunResult?: PolyglotRunResult | null;
	polyglotRunning?: boolean;
	onRunPolyglot?: () => Promise<void>;
	onJumpToDiagnostic: (filePath: string, line: number, col: number) => void;
	onClose: () => void;
}

// Strips ANSI CSI/OSC sequences cleanly so ConPTY output renders crisply in DOM
function stripAnsi(input: string): string {
	return input
		.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
		.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
		.replace(/\x1b[@-Z\\-_]/g, "")
		.replace(/\r/g, "");
}

export default function TerminalPanel(props: TerminalPanelProps) {
	const [internalTab, setInternalTab] = createSignal<"terminal" | "problems" | "runner">("terminal");
	const panelTab = () => props.activeTab ?? internalTab();
	const setPanelTab = (tab: "terminal" | "problems" | "runner") => {
		setInternalTab(tab);
		props.onTabChange?.(tab);
	};
	const [ptyId, setPtyId] = createSignal<number | null>(null);
	const [outputText, setOutputText] = createSignal<string>(
		"Spawning Windows ConPTY (C++23)...\n",
	);
	const [cmdInput, setCmdInput] = createSignal("");
	const [history, setHistory] = createSignal<string[]>([]);
	const [histIdx, setHistIdx] = createSignal(-1);
	let scrollEl!: HTMLPreElement;

	async function spawnPty(overrideShellId?: string) {
		const prev = ptyId();
		if (prev !== null) {
			await hostRpc.ptyClose({ ptyId: prev });
		}
		const targetShellId = overrideShellId ?? (props.selectedShellId || undefined);
		const shellInfo = props.shells.find((s) => s.id === targetShellId);
		setOutputText(
			shellInfo
				? `[ConPTY] Spawning ${shellInfo.name} (${shellInfo.source})...\n`
				: "",
		);
		const res = await hostRpc.ptySpawn({
			cwd: props.workspaceRoot,
			cols: 110,
			rows: 24,
			shellId: targetShellId,
		});
		if (res.ok) {
			setPtyId(res.ptyId);
		} else {
			setOutputText(`Failed to spawn ConPTY: ${res.error ?? "unknown error"}\n`);
		}
	}

	onMount(() => {
		const unsubOut = onPtyOutput((payload) => {
			if (payload.ptyId !== ptyId()) return;
			const clean = stripAnsi(payload.data);
			if (!clean) return;
			setOutputText((prev) => {
				const next = prev + clean;
				return next.length > 120_000 ? next.slice(next.length - 80_000) : next;
			});
		});
		const unsubExit = onPtyExit((payload) => {
			if (payload.ptyId === ptyId()) {
				setOutputText((prev) => prev + "\n[ConPTY session exited]\n");
				setPtyId(null);
			}
		});
		void spawnPty();
		onCleanup(() => {
			unsubOut();
			unsubExit();
			const id = ptyId();
			if (id !== null) {
				void hostRpc.ptyClose({ ptyId: id });
			}
		});
	});

	createEffect(() => {
		outputText();
		if (scrollEl) {
			scrollEl.scrollTop = scrollEl.scrollHeight;
		}
	});

	async function sendCommand(e: Event) {
		e.preventDefault();
		const id = ptyId();
		if (id === null) return;
		const cmd = cmdInput();
		if (cmd.trim().length > 0) {
			setHistory((h) => [cmd, ...h.slice(0, 49)]);
			setHistIdx(-1);
		}
		setCmdInput("");
		await hostRpc.ptyWrite({ ptyId: id, data: `${cmd}\r` });
	}

	async function handleInputKeyDown(e: KeyboardEvent) {
		if (e.ctrlKey && e.key.toLowerCase() === "c" && !window.getSelection()?.toString()) {
			const id = ptyId();
			if (id !== null) {
				e.preventDefault();
				await hostRpc.ptyWrite({ ptyId: id, data: "\x03" });
			}
			return;
		}
		if (e.key === "ArrowUp") {
			const h = history();
			const next = Math.min(histIdx() + 1, h.length - 1);
			if (next >= 0 && h[next] !== undefined) {
				e.preventDefault();
				setHistIdx(next);
				setCmdInput(h[next]);
			}
		} else if (e.key === "ArrowDown") {
			const next = histIdx() - 1;
			if (next >= 0) {
				e.preventDefault();
				setHistIdx(next);
				setCmdInput(history()[next] ?? "");
			} else if (histIdx() >= 0) {
				e.preventDefault();
				setHistIdx(-1);
				setCmdInput("");
			}
		}
	}

	const allDiagnostics = () => {
		const list: Array<{ filePath: string; diag: LspDiagnostic }> = [];
		for (const [filePath, diags] of Object.entries(props.diagnosticsMap)) {
			for (const diag of diags) {
				list.push({ filePath, diag });
			}
		}
		return list;
	};

	return (
		<section
			aria-label="Bottom workbench panel"
			class="h-56 shrink-0 border-t border-[var(--lw-border)] bg-[var(--lw-bg-panel)] flex flex-col"
		>
			<div class="h-8 px-3 border-b border-[var(--lw-border)] flex items-center justify-between text-xs">
				<div class="flex items-center gap-3">
					<button
						type="button"
						onClick={() => setPanelTab("terminal")}
						class={`flex items-center gap-1.5 py-1 border-b-2 transition-colors ${
							panelTab() === "terminal"
								? "border-[var(--lw-jade)] text-[var(--lw-jade)] font-medium"
								: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<TerminalIcon class="w-3.5 h-3.5" />
						<span>ConPTY Terminal</span>
					</button>
					<button
						type="button"
						onClick={() => setPanelTab("problems")}
						class={`flex items-center gap-1.5 py-1 border-b-2 transition-colors ${
							panelTab() === "problems"
								? "border-[var(--lw-jade)] text-[var(--lw-jade)] font-medium"
								: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<AlertTriangle class="w-3.5 h-3.5" />
						<span>Problems ({allDiagnostics().length})</span>
					</button>
					<Show when={props.runnerEnabled !== false}>
						<button
							type="button"
							onClick={() => setPanelTab("runner")}
							class={`flex items-center gap-1.5 py-1 border-b-2 transition-colors ${
								panelTab() === "runner"
									? "border-[var(--lw-amber)] text-[var(--lw-amber)] font-medium"
									: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
							}`}
						>
							<Zap class="w-3.5 h-3.5" />
							<span>Polyglot Runner</span>
						</button>
					</Show>
				</div>

				<div class="flex items-center gap-1.5">
					<Show when={panelTab() === "terminal"}>
						<select
							aria-label="ConPTY Shell Profile"
							value={props.selectedShellId}
							onChange={(e) => {
								const sid = e.currentTarget.value;
								props.onSelectShell(sid);
								void spawnPty(sid);
							}}
							class="px-1.5 py-0.5 text-[11px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
						>
							<Show
								when={props.shells.length > 0}
								fallback={
									<option value="powershell">Windows PowerShell (fallback)</option>
								}
							>
								<For each={props.shells}>
									{(sh) => (
										<option value={sh.id}>
											{sh.name} ({sh.source})
										</option>
									)}
								</For>
							</Show>
						</select>
						<button
							type="button"
							title="Clear Terminal"
							aria-label="Clear Terminal"
							onClick={() => setOutputText("")}
							class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						>
							<Trash2 class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							title="Restart ConPTY Shell"
							aria-label="Restart ConPTY Shell"
							onClick={() => void spawnPty()}
							class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						>
							<RotateCcw class="w-3.5 h-3.5" />
						</button>
					</Show>
					<button
						type="button"
						title="Hide Panel"
						aria-label="Hide Panel"
						onClick={props.onClose}
						class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					>
						<X class="w-3.5 h-3.5" />
					</button>
				</div>
			</div>

			<Show when={panelTab() === "terminal"}>
				<pre
					ref={scrollEl}
					class="flex-1 overflow-y-auto lw-scroll p-2.5 m-0 text-xs font-mono-code bg-[var(--lw-bg-void)] text-[var(--lw-text)] whitespace-pre-wrap break-words select-text"
				>
					{outputText()}
				</pre>
				<form
					onSubmit={sendCommand}
					class="flex items-center gap-2 px-3 py-1.5 border-t border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
				>
					<span class="text-xs font-mono-code text-[var(--lw-jade)] font-semibold">
						PS&gt;
					</span>
					<input
						type="text"
						value={cmdInput()}
						onInput={(e) => setCmdInput(e.currentTarget.value)}
						onKeyDown={(e) => void handleInputKeyDown(e)}
						placeholder={
							ptyId() !== null
								? "Type command and press Enter (Ctrl+C to interrupt)..."
								: "Shell exited — click Restart"
						}
						aria-label="ConPTY terminal input"
						class="flex-1 bg-transparent text-xs font-mono-code text-[var(--lw-text)] focus:outline-none"
					/>
				</form>
			</Show>

			<Show when={panelTab() === "problems"}>
				<div class="flex-1 overflow-y-auto lw-scroll p-2 space-y-1 bg-[var(--lw-bg-void)]">
					<Show
						when={allDiagnostics().length > 0}
						fallback={
							<div class="text-xs text-[var(--lw-muted)] p-2">
								No LSP diagnostics reported.
							</div>
						}
					>
						<For each={allDiagnostics()}>
							{(item) => (
								<button
									type="button"
									onClick={() =>
										props.onJumpToDiagnostic(
											item.filePath,
											item.diag.line + 1,
											item.diag.col + 1,
										)
									}
									class="w-full text-left px-2.5 py-1.5 rounded hover:bg-[var(--lw-bg-elevated)] flex items-start gap-2 text-xs"
								>
									<span
										class={`uppercase text-[10px] font-mono-code px-1.5 py-0.5 rounded ${
											item.diag.severity === "error"
												? "bg-rose-500/20 text-rose-400"
												: "bg-amber-500/20 text-amber-400"
										}`}
									>
										{item.diag.severity}
									</span>
									<span class="flex-1 font-mono-code text-[var(--lw-text)]">
										{item.diag.message}
									</span>
									<span class="text-[var(--lw-muted)] text-[11px] shrink-0">
										{item.filePath.split(/[/\\]/).pop()}:{item.diag.line + 1}:
										{item.diag.col + 1}
									</span>
								</button>
							)}
						</For>
					</Show>
				</div>
			</Show>

			<Show when={panelTab() === "runner"}>
				<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5 bg-[var(--lw-bg-void)] text-xs">
					<div class="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--lw-border)]">
						<div class="text-[11px] text-[var(--lw-muted)]">
							Executes active file via winning language extension &amp; detected compiler/runtime
						</div>
						<Show when={props.onRunPolyglot}>
							<button
								type="button"
								disabled={props.polyglotRunning}
								onClick={() => void props.onRunPolyglot?.()}
								class="px-2.5 py-1 rounded bg-[var(--lw-amber)] text-[#140802] font-semibold flex items-center gap-1 text-[11px] disabled:opacity-45 shrink-0"
							>
								<Play class="w-3 h-3" />
								{props.polyglotRunning ? "Running..." : "Run Active File (Ctrl+F5)"}
							</button>
						</Show>
					</div>

					<Show when={props.polyglotRunResult}>
						{(res) => (
							<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] space-y-1.5">
								<div class="flex items-center justify-between text-[11px] font-mono-code">
									<span class={res().ok ? "text-[var(--lw-jade)] font-semibold" : "text-rose-400 font-semibold"}>
										{res().ok ? "EXIT 0" : `EXIT ${res().exitCode}`} · {res().languageId.toUpperCase()} · {res().toolUsed}
									</span>
									<span class="text-[var(--lw-muted)]">{res().elapsedMs}ms</span>
								</div>
								<Show when={res().commandLine}>
									<div class="text-[10px] font-mono-code text-[var(--lw-muted)] truncate" title={res().commandLine}>
										$ {res().commandLine}
									</div>
								</Show>
								<Show when={res().error}>
									<pre class="text-[11px] font-mono-code text-rose-400 whitespace-pre-wrap m-0">
										{res().error}
									</pre>
								</Show>
								<Show when={res().stdout}>
									<pre class="max-h-28 overflow-y-auto lw-scroll text-[11px] font-mono-code text-[var(--lw-text)] whitespace-pre-wrap m-0">
										{res().stdout}
									</pre>
								</Show>
								<Show when={res().stderr}>
									<pre class="max-h-24 overflow-y-auto lw-scroll text-[11px] font-mono-code text-rose-300 whitespace-pre-wrap m-0">
										{res().stderr}
									</pre>
								</Show>
							</div>
						)}
					</Show>

					<Show when={(props.languageToolchains?.length ?? 0) > 0}>
						<div class="space-y-1">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
								Auto-Detected Language Toolchains ({props.languageToolchains?.length ?? 0})
							</div>
							<div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
								<For each={props.languageToolchains ?? []}>
									{(tc) => (
										<div
											title={`${tc.executablePath}\n${tc.version}`}
											class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[10.5px] font-mono-code truncate"
										>
											<span class="text-[var(--lw-jade)] font-semibold">{tc.languageId}</span>:{" "}
											<span class="text-[var(--lw-text)]">{tc.name}</span>{" "}
											<span class="text-[var(--lw-muted)]">({tc.source})</span>
										</div>
									)}
								</For>
							</div>
						</div>
					</Show>
				</div>
			</Show>
		</section>
	);
}
