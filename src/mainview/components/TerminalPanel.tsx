import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import {
	AlertTriangle,
	Play,
	RotateCcw,
	Terminal as TerminalIcon,
	Trash2,
	X,
	Zap,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { PolyglotRunResult } from "../../shared/ideTypes";
import type { LspDiagnostic } from "../../shared/rpcSchema";
import type { LongwangTheme } from "../../shared/themeTypes";
import type {
	ResolvedLanguageToolchain,
	ResolvedShell,
} from "../../shared/toolchainTypes";
import { hostRpc, onPtyExit, onPtyOutput } from "../lib/rpcClient";

export interface TerminalPanelProps {
	workspaceRoot: string;
	heightPx?: number;
	diagnosticsMap: Record<string, LspDiagnostic[]>;
	shells: ResolvedShell[];
	selectedShellId: string;
	onSelectShell: (shellId: string) => void;
	activeTheme?: LongwangTheme | null;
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

export default function TerminalPanel(props: TerminalPanelProps) {
	const [internalTab, setInternalTab] = createSignal<
		"terminal" | "problems" | "runner"
	>("terminal");
	const panelTab = () => props.activeTab ?? internalTab();
	const setPanelTab = (tab: "terminal" | "problems" | "runner") => {
		setInternalTab(tab);
		props.onTabChange?.(tab);
	};

	const [ptyId, setPtyId] = createSignal<number | null>(null);
	let xtermHostEl!: HTMLDivElement;
	let term: Terminal | undefined;
	let fitAddon: FitAddon | undefined;
	let resizeObserver: ResizeObserver | undefined;

	function applyTerminalTheme(t?: LongwangTheme | null) {
		if (!term) return;
		const bg = t?.tokens.bgVoid ?? "#070b12";
		const fg = t?.tokens.text ?? "#e2e8f0";
		const amber = t?.tokens.amber ?? "#f59e0b";
		const jade = t?.tokens.jade ?? "#2dd4bf";
		const cinnabar = t?.tokens.cinnabar ?? "#f43f5e";
		term.options.theme = {
			background: bg,
			foreground: fg,
			cursor: amber,
			cursorAccent: bg,
			selectionBackground: "rgba(45, 212, 191, 0.28)",
			black: "#0f172a",
			red: cinnabar,
			green: jade,
			yellow: amber,
			blue: "#38bdf8",
			magenta: "#c084fc",
			cyan: "#22d3ee",
			white: fg,
			brightBlack: "#64748b",
			brightRed: "#fb7185",
			brightGreen: "#5eead4",
			brightYellow: "#fde047",
			brightBlue: "#7dd3fc",
			brightMagenta: "#e879f9",
			brightCyan: "#67e8f9",
			brightWhite: "#f8fafc",
		};
	}

	async function spawnPty(overrideShellId?: string) {
		const prev = ptyId();
		if (prev !== null) {
			await hostRpc.ptyClose({ ptyId: prev });
		}
		fitAddon?.fit();
		const cols = Math.max(40, term?.cols ?? 110);
		const rows = Math.max(8, term?.rows ?? 22);
		const targetShellId = overrideShellId ?? (props.selectedShellId || undefined);
		const shellInfo = props.shells.find((s) => s.id === targetShellId);
		term?.reset();
		if (shellInfo) {
			term?.writeln(
				`\x1b[36m[Four Seas ConPTY]\x1b[0m Spawning ${shellInfo.name} (${shellInfo.source}) — VT100 TUI Ready`,
			);
		}
		const res = await hostRpc.ptySpawn({
			cwd: props.workspaceRoot,
			cols,
			rows,
			shellId: targetShellId,
		});
		if (res.ok) {
			setPtyId(res.ptyId);
			term?.focus();
		} else {
			term?.writeln(
				`\x1b[31mFailed to spawn ConPTY: ${res.error ?? "unknown error"}\x1b[0m`,
			);
		}
	}

	onMount(() => {
		term = new Terminal({
			cursorBlink: true,
			scrollback: 6000,
			convertEol: false,
			macOptionIsMeta: true,
			fontFamily:
				'"JetBrains Mono", "Cascadia Code", "Fira Code", Consolas, monospace',
			fontSize: 12.5,
			lineHeight: 1.25,
			allowProposedApi: true,
		});
		fitAddon = new FitAddon();
		term.loadAddon(fitAddon);
		term.open(xtermHostEl);
		applyTerminalTheme(props.activeTheme);
		fitAddon.fit();

		const dataSub = term.onData((data) => {
			const id = ptyId();
			if (id !== null) {
				void hostRpc.ptyWrite({ ptyId: id, data });
			}
		});

		const resizeSub = term.onResize(({ cols, rows }) => {
			const id = ptyId();
			if (id !== null) {
				void hostRpc.ptyResize({ ptyId: id, cols, rows });
			}
		});

		resizeObserver = new ResizeObserver(() => {
			if (panelTab() === "terminal") {
				try {
					fitAddon?.fit();
				} catch {}
			}
		});
		resizeObserver.observe(xtermHostEl);

		const unsubOut = onPtyOutput((payload) => {
			if (payload.ptyId !== ptyId()) return;
			term?.write(payload.data);
		});

		const unsubExit = onPtyExit((payload) => {
			if (payload.ptyId === ptyId()) {
				term?.writeln("\r\n\x1b[33m[ConPTY session exited]\x1b[0m");
				setPtyId(null);
			}
		});

		void spawnPty();

		onCleanup(() => {
			dataSub.dispose();
			resizeSub.dispose();
			resizeObserver?.disconnect();
			unsubOut();
			unsubExit();
			term?.dispose();
			const id = ptyId();
			if (id !== null) {
				void hostRpc.ptyClose({ ptyId: id });
			}
		});
	});

	createEffect(() => {
		applyTerminalTheme(props.activeTheme);
	});

	createEffect(() => {
		if (panelTab() === "terminal") {
			queueMicrotask(() => {
				try {
					fitAddon?.fit();
					term?.focus();
				} catch {}
			});
		}
	});

	async function sendRawKey(seq: string) {
		const id = ptyId();
		if (id !== null) {
			await hostRpc.ptyWrite({ ptyId: id, data: seq });
			term?.focus();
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
			style={props.heightPx ? { height: `${props.heightPx}px` } : undefined}
			class={`${props.heightPx ? "" : "h-64 "}shrink-0 border-t border-[var(--lw-border)] bg-[var(--lw-bg-panel)] flex flex-col min-h-0`}
		>
			<div class="min-h-8 py-1 px-3 border-b border-[var(--lw-border)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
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
						<span>ConPTY TUI</span>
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
						{/* Helpful clickable TUI control keys alongside direct full-keyboard input */}
						<div class="hidden sm:flex items-center gap-0.5 mr-1">
							<button
								type="button"
								title="Send Interrupt (Ctrl+C)"
								onClick={() => void sendRawKey("\x03")}
								class="px-1.5 py-0.5 text-[10px] font-mono-code rounded border border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-amber)]"
							>
								^C
							</button>
							<button
								type="button"
								title="Send Escape (Esc)"
								onClick={() => void sendRawKey("\x1b")}
								class="px-1.5 py-0.5 text-[10px] font-mono-code rounded border border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
							>
								Esc
							</button>
							<button
								type="button"
								title="Send Save (Ctrl+S to TUI e.g. ir edit)"
								onClick={() => void sendRawKey("\x13")}
								class="px-1.5 py-0.5 text-[10px] font-mono-code rounded border border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
							>
								^S
							</button>
							<button
								type="button"
								title="Send Quit ('q' to TUI e.g. ir pmon/nettop)"
								onClick={() => void sendRawKey("q")}
								class="px-1.5 py-0.5 text-[10px] font-mono-code rounded border border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
							>
								q
							</button>
						</div>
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
							onClick={() => term?.clear()}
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

			{/* Kept mounted (hidden when inactive) so TUI apps like ir pmon/nettop/edit keep live buffers */}
			<div
				class={
					panelTab() === "terminal"
						? "lw-xterm-container flex-1 min-h-0 p-1.5 bg-[var(--lw-bg-void)] overflow-hidden"
						: "hidden"
				}
			>
				<div ref={xtermHostEl} class="h-full w-full" />
			</div>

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
