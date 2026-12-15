import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import {
	AlertTriangle,
	FileText,
	Play,
	Plus,
	RotateCcw,
	Terminal as TerminalIcon,
	Trash2,
	Wrench,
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
	activeTab?: "terminal" | "problems" | "runner" | "output" | "debug-console";
	onTabChange?: (tab: "terminal" | "problems" | "runner" | "output" | "debug-console") => void;
	runnerEnabled?: boolean;
	languageToolchains?: ResolvedLanguageToolchain[];
	polyglotRunResult?: PolyglotRunResult | null;
	polyglotRunning?: boolean;
	onRunPolyglot?: () => Promise<void>;
	outputLines?: string[];
	onClearOutput?: () => void;
	debugConsoleLines?: string[];
	onDebugConsoleCmd?: (cmd: string) => Promise<void>;
	onJumpToDiagnostic: (filePath: string, line: number, col: number) => void;
	onClose: () => void;
}

interface TermSessionItem {
	id: string;
	label: string;
	ptyId: number | null;
	buffer: string;
}

export default function TerminalPanel(props: TerminalPanelProps) {
	const [internalTab, setInternalTab] = createSignal<
		"terminal" | "problems" | "runner" | "output" | "debug-console"
	>("terminal");
	const panelTab = () => props.activeTab ?? internalTab();
	const setPanelTab = (tab: "terminal" | "problems" | "runner" | "output" | "debug-console") => {
		setInternalTab(tab);
		props.onTabChange?.(tab);
	};

	const [sessions, setSessions] = createSignal<TermSessionItem[]>([]);
	const [activeSessionId, setActiveSessionId] = createSignal<string>("");
	const [debugCmdInput, setDebugCmdInput] = createSignal("");
	const ptyId = () => sessions().find((s) => s.id === activeSessionId())?.ptyId ?? null;
	let sessionCounter = 0;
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

	async function spawnPty(overrideShellId?: string, createNewTab = false) {
		fitAddon?.fit();
		const cols = Math.max(40, term?.cols ?? 110);
		const rows = Math.max(8, term?.rows ?? 22);
		const targetShellId = overrideShellId ?? (props.selectedShellId || undefined);
		const shellInfo = props.shells.find((s) => s.id === targetShellId);

		let targetSid = activeSessionId();
		if (createNewTab || !targetSid || sessions().length === 0) {
			sessionCounter++;
			targetSid = `term-${sessionCounter}`;
			const label = shellInfo ? `${shellInfo.name.split(" ")[0]} #${sessionCounter}` : `Term #${sessionCounter}`;
			setSessions((prev) => [...prev, { id: targetSid, label, ptyId: null, buffer: "" }]);
			setActiveSessionId(targetSid);
		} else {
			const prevPty = sessions().find((s) => s.id === targetSid)?.ptyId ?? null;
			if (prevPty !== null) {
				await hostRpc.ptyClose({ ptyId: prevPty });
			}
			setSessions((prev) =>
				prev.map((s) => (s.id === targetSid ? { ...s, ptyId: null, buffer: "" } : s)),
			);
		}

		term?.reset();
		const banner = shellInfo
			? `\x1b[36m[Four Seas ConPTY]\x1b[0m Spawning ${shellInfo.name} (${shellInfo.source}) — VT100 TUI Ready\r\n`
			: "";
		if (banner) {
			term?.write(banner);
			setSessions((prev) =>
				prev.map((s) => (s.id === targetSid ? { ...s, buffer: banner } : s)),
			);
		}
		const res = await hostRpc.ptySpawn({
			cwd: props.workspaceRoot,
			cols,
			rows,
			shellId: targetShellId,
		});
		if (res.ok) {
			setSessions((prev) =>
				prev.map((s) => (s.id === targetSid ? { ...s, ptyId: res.ptyId } : s)),
			);
			term?.focus();
		} else {
			const errLine = `\x1b[31mFailed to spawn ConPTY: ${res.error ?? "unknown error"}\x1b[0m\r\n`;
			term?.write(errLine);
		}
	}

	function switchTerminalSession(sid: string) {
		if (sid === activeSessionId()) return;
		const next = sessions().find((s) => s.id === sid);
		if (!next) return;
		setActiveSessionId(sid);
		term?.reset();
		if (next.buffer) term?.write(next.buffer);
		term?.focus();
	}

	async function closeTerminalSession(sid: string) {
		const target = sessions().find((s) => s.id === sid);
		if (target?.ptyId !== null && target?.ptyId !== undefined) {
			await hostRpc.ptyClose({ ptyId: target.ptyId });
		}
		const remaining = sessions().filter((s) => s.id !== sid);
		setSessions(remaining);
		if (remaining.length === 0) {
			await spawnPty(undefined, true);
		} else if (activeSessionId() === sid) {
			const fallback = remaining[remaining.length - 1];
			setActiveSessionId(fallback.id);
			term?.reset();
			if (fallback.buffer) term?.write(fallback.buffer);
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

		const linkDisposable = term.registerLinkProvider({
			provideLinks(bufferLineNumber, callback) {
				const lineText = term?.buffer.active.getLine(bufferLineNumber - 1)?.translateToString(true) ?? "";
				const regex = /((?:[A-Za-z]:[\\/])?[\w./\\-]+\.(?:cpp|cc|cxx|hpp|h|c|rs|go|py|ts|tsx|js|jsx|zig|cs|java|dart|kt|ex|lua|json|yaml|yml|md)):(\d+)(?::(\d+))?/g;
				const links: Array<{
					range: { start: { x: number; y: number }; end: { x: number; y: number } };
					text: string;
					activate: () => void;
				}> = [];
				let m: RegExpExecArray | null;
				while ((m = regex.exec(lineText)) !== null) {
					const rawPath = m[1];
					const lineNum = Math.max(1, Number.parseInt(m[2], 10) || 1);
					const colNum = Math.max(1, Number.parseInt(m[3] ?? "1", 10) || 1);
					const resolved = /^[A-Za-z]:[\\/]/.test(rawPath) || rawPath.startsWith("/")
						? rawPath
						: `${props.workspaceRoot.replace(/[\\/]+$/, "")}/${rawPath.replace(/^\.[\\/]/, "")}`;
					links.push({
						range: {
							start: { x: m.index + 1, y: bufferLineNumber },
							end: { x: m.index + m[0].length, y: bufferLineNumber },
						},
						text: m[0],
						activate: () => props.onJumpToDiagnostic(resolved, lineNum, colNum),
					});
				}
				callback(links.length > 0 ? links : undefined);
			},
		});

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
			setSessions((prev) =>
				prev.map((s) => {
					if (s.ptyId !== payload.ptyId) return s;
					const nextBuf = s.buffer + payload.data;
					return {
						...s,
						buffer: nextBuf.length > 60_000 ? nextBuf.slice(-45_000) : nextBuf,
					};
				}),
			);
			if (payload.ptyId === ptyId()) {
				term?.write(payload.data);
			}
		});

		const unsubExit = onPtyExit((payload) => {
			const exitedSession = sessions().find((s) => s.ptyId === payload.ptyId);
			if (!exitedSession) return;
			const remaining = sessions().filter((s) => s.id !== exitedSession.id);
			setSessions(remaining);
			if (remaining.length === 0) {
				term?.reset();
				setActiveSessionId("");
				props.onClose();
			} else if (activeSessionId() === exitedSession.id) {
				const fallback = remaining[remaining.length - 1];
				setActiveSessionId(fallback.id);
				term?.reset();
				if (fallback.buffer) term?.write(fallback.buffer);
				term?.focus();
			}
		});

		void spawnPty(undefined, true);

		onCleanup(() => {
			linkDisposable.dispose();
			dataSub.dispose();
			resizeSub.dispose();
			resizeObserver?.disconnect();
			unsubOut();
			unsubExit();
			term?.dispose();
			for (const sess of sessions()) {
				if (sess.ptyId !== null) {
					void hostRpc.ptyClose({ ptyId: sess.ptyId });
				}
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
					<button
						type="button"
						onClick={() => setPanelTab("output")}
						class={`flex items-center gap-1.5 py-1 border-b-2 transition-colors ${
							panelTab() === "output"
								? "border-[var(--lw-jade)] text-[var(--lw-jade)] font-medium"
								: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<FileText class="w-3.5 h-3.5" />
						<span>Output ({props.outputLines?.length ?? 0})</span>
					</button>
					<button
						type="button"
						onClick={() => setPanelTab("debug-console")}
						class={`flex items-center gap-1.5 py-1 border-b-2 transition-colors ${
							panelTab() === "debug-console"
								? "border-[var(--lw-amber)] text-[var(--lw-amber)] font-medium"
								: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
						}`}
					>
						<Wrench class="w-3.5 h-3.5" />
						<span>Debug Console</span>
					</button>
				</div>

				<div class="flex items-center gap-1.5 flex-wrap">
					<Show when={panelTab() === "terminal"}>
						<div class="flex items-center gap-1 mr-1">
							<For each={sessions()}>
								{(sess) => (
									<div
										class={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono-code border cursor-pointer ${
											sess.id === activeSessionId()
												? "border-[var(--lw-jade)] bg-[var(--lw-jade)]/15 text-[var(--lw-jade)]"
												: "border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
										}`}
										onClick={() => switchTerminalSession(sess.id)}
									>
										<span>{sess.label}</span>
										<Show when={sessions().length > 1}>
											<button
												type="button"
												onClick={(e) => {
													e.stopPropagation();
													void closeTerminalSession(sess.id);
												}}
												class="hover:text-[var(--lw-cinnabar)]"
												title="Close terminal tab"
											>
												<X class="w-2.5 h-2.5" />
											</button>
										</Show>
									</div>
								)}
							</For>
							<button
								type="button"
								onClick={() => void spawnPty(undefined, true)}
								title="New ConPTY Terminal Tab"
								class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-jade)]"
							>
								<Plus class="w-3 h-3" />
							</button>
						</div>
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

			<Show when={panelTab() === "output"}>
				<div class="flex-1 min-h-0 flex flex-col bg-[var(--lw-bg-void)]/80">
					<div class="px-3 py-1 border-b border-[var(--lw-border)]/60 flex items-center justify-between text-[10px] text-[var(--lw-muted)]">
						<span>IDE & Build Output Log</span>
						<Show when={props.onClearOutput}>
							<button
								type="button"
								onClick={() => props.onClearOutput?.()}
								class="px-2 py-0.5 rounded lw-btn-theme hover:text-[var(--lw-cinnabar)]"
							>
								Clear Output
							</button>
						</Show>
					</div>
					<div class="flex-1 min-h-0 overflow-y-auto lw-scroll p-3 font-mono-code text-[11px] space-y-0.5">
						<Show
							when={(props.outputLines?.length ?? 0) > 0}
							fallback={<div class="text-[var(--lw-muted)]">No output events logged yet.</div>}
						>
							<For each={props.outputLines ?? []}>
								{(line) => <div class="whitespace-pre-wrap text-[var(--lw-text)]">{line}</div>}
							</For>
						</Show>
					</div>
				</div>
			</Show>

			<Show when={panelTab() === "debug-console"}>
				<div class="flex-1 min-h-0 flex flex-col bg-[var(--lw-bg-void)]/85">
					<div class="flex-1 min-h-0 overflow-y-auto lw-scroll p-3 font-mono-code text-[11px] space-y-1">
						<Show
							when={(props.debugConsoleLines?.length ?? 0) > 0}
							fallback={
								<div class="text-[var(--lw-muted)]">
									Start a GDB/MI debug session (`Shift+F5`) to evaluate expressions or send MI commands here.
								</div>
							}
						>
							<For each={props.debugConsoleLines ?? []}>
								{(line) => <div class="whitespace-pre-wrap text-[var(--lw-jade)]">{line}</div>}
							</For>
						</Show>
					</div>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							const cmd = debugCmdInput().trim();
							if (!cmd || !props.onDebugConsoleCmd) return;
							setDebugCmdInput("");
							void props.onDebugConsoleCmd(cmd);
						}}
						class="px-3 py-1.5 border-t border-[var(--lw-border)] flex items-center gap-2"
					>
						<span class="text-xs font-mono-code text-[var(--lw-amber)]">(gdb)</span>
						<input
							type="text"
							value={debugCmdInput()}
							onInput={(e) => setDebugCmdInput(e.currentTarget.value)}
							placeholder="Enter expression or GDB/MI command (e.g., p myVar, info locals, bt)..."
							class="flex-1 bg-transparent text-xs font-mono-code outline-none text-[var(--lw-text)]"
						/>
						<button type="submit" class="px-2 py-0.5 rounded lw-btn-theme text-[11px]">
							Eval
						</button>
					</form>
				</div>
			</Show>
		</section>
	);
}
