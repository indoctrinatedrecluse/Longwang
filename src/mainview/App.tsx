import {
	ArrowLeftRight,
	Blocks,
	Bug,
	ChevronRight,
	FileCode2,
	Flame,
	FlaskConical,
	FolderOpen,
	GitBranch,
	GitCompare,
	Keyboard,
	Layers,
	Palette,
	Pause,
	Play,
	Search,
	Wand2,
	WrapText,
	X,
	Zap,
} from "lucide-solid";
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import type {
	ExtensionLogEntry,
	ExtensionResolutionSummary,
	LongwangExtensionRecord,
} from "../shared/extensionTypes";
import type {
	CppAssemblyResult,
	DebugSessionState,
	GitRepoSummary,
	PolyglotRunResult,
} from "../shared/ideTypes";
import type {
	CppBuildResult,
	CppOutlineResult,
	CppProjectInfo,
	CrdtSnapshotRecord,
	LspDiagnostic,
	PieceTableStats,
	WrenPreset,
} from "../shared/rpcSchema";
import type { LongwangTheme } from "../shared/themeTypes";
import type { ToolchainResolutionReport } from "../shared/toolchainTypes";
import type {
	AgyBinaryStatus,
	AiChatMessage,
	AiCredentialView,
	AiPendingApproval,
	AiProviderMeta,
	AiThreadSummary,
	AiToolCallRecord,
} from "../shared/aiTypes";
import AboutModal from "./components/AboutModal";
import AiCredentialsModal from "./components/AiCredentialsModal";
import BackdropStage, { type BackdropMode } from "./components/BackdropStage";
import CodeMirrorPane, {
	type IncrementalChange,
} from "./components/CodeMirrorPane";
import CommandPalette, { type PaletteCommand } from "./components/CommandPalette";
import DiffMergeModal from "./components/DiffMergeModal";
import DocsModal from "./components/DocsModal";
import ExtensionManagerModal from "./components/ExtensionManagerModal";
import ShortcutsModal from "./components/ShortcutsModal";
import Sidebar, { type SidebarTab } from "./components/Sidebar";
import TerminalPanel from "./components/TerminalPanel";
import ThemeManagerModal from "./components/ThemeManagerModal";
import TitleBar, { type AppMenuGroup } from "./components/TitleBar";
import UpdaterModal from "./components/UpdaterModal";
import { resolveLanguage } from "./lib/cmLanguage";
import { wireDialogLightDismiss } from "./lib/dialogUtils";
import { LoroBufferManager } from "./lib/loroBuffer";
import {
	hostRpc,
	onAiStream,
	onDbgState,
	onExternalFileUpdated,
	onLspDiagnostics,
	onUpdateAvailable,
} from "./lib/rpcClient";
import { applyThemeToDocument } from "./lib/themeEngine";
import type { UpdateCheckResult } from "../shared/updaterTypes";

interface TabDocument {
	path: string;
	name: string;
	text: string;
	savedText: string;
	dirty: boolean;
	externalVersion: number;
	docVersion: number;
	stats: PieceTableStats;
}

function isCppFile(path: string | null): boolean {
	if (!path) return false;
	return /\.(c|cc|cpp|cxx|h|hh|hpp|hxx)$/i.test(path);
}

export default function App() {
	const loro = new LoroBufferManager();

	const [coreVersion, setCoreVersion] = createSignal("longwang_core");
	const [workspaceRoot, setWorkspaceRoot] = createSignal("");
	const [recentWorkspaces, setRecentWorkspaces] = createSignal<string[]>([]);
	const [workspaceFiles, setWorkspaceFiles] = createSignal<string[]>([]);
	const [wrenPresets, setWrenPresets] = createSignal<WrenPreset[]>([]);

	const [tabs, setTabs] = createSignal<TabDocument[]>([]);
	const [activePath, setActivePath] = createSignal<string | null>(null);
	const [sidebarTab, setSidebarTab] = createSignal<SidebarTab>("explorer");
	const [showSidebar, setShowSidebar] = createSignal(true);
	const [showTerminal, setShowTerminal] = createSignal(true);
	const [maximized, setMaximized] = createSignal(false);

	// Editor ergonomics
	const [wordWrap, setWordWrap] = createSignal(false);
	const [fontSize, setFontSize] = createSignal(13.5);

	// Backdrop cycler state: Still by default
	const [backdropMode, setBackdropMode] = createSignal<BackdropMode>("stills");
	const [backdropOpacity, setBackdropOpacity] = createSignal(0.38);
	const [backdropPaused, setBackdropPaused] = createSignal(false);
	const [stillIndex, setStillIndex] = createSignal(0);
	const [videoIndex, setVideoIndex] = createSignal(0);
	const [cycleIndex, setCycleIndex] = createSignal(0);
	const [backdropStatus, setBackdropStatus] = createSignal({
		stillsCount: 4,
		videosCount: 4,
		totalCount: 8,
		currentTitle: "Sunken Jade Courtyard (沉玉龍庭)",
	});
	const [showRealmBar, setShowRealmBar] = createSignal(false);

	// C/C++ IDE & Toolchain state
	const [cppInfo, setCppInfo] = createSignal<CppProjectInfo | null>(null);
	const [toolchainReport, setToolchainReport] =
		createSignal<ToolchainResolutionReport | null>(null);
	const [preferredCompilerId, setPreferredCompilerId] = createSignal("");
	const [cppStandard, setCppStandard] = createSignal<"c++23" | "c++20" | "c++17">("c++23");
	const [selectedShellId, setSelectedShellId] = createSignal("");
	const [cppOutline, setCppOutline] = createSignal<CppOutlineResult | null>(null);
	const [cppBuildResult, setCppBuildResult] = createSignal<CppBuildResult | null>(null);
	const [cppBuilding, setCppBuilding] = createSignal(false);

	// Workbench mode & UI Extension states
	const [ideMode, setIdeMode] = createSignal<"polyglot" | "cpp-ide">("polyglot");
	const [minimapPref, setMinimapPref] = createSignal(true);
	const [diffModalOpen, setDiffModalOpen] = createSignal(false);
	const [gitSummary, setGitSummary] = createSignal<GitRepoSummary | null>(null);
	const [bottomTab, setBottomTab] = createSignal<"terminal" | "problems" | "runner">("terminal");
	const [polyglotRunResult, setPolyglotRunResult] = createSignal<PolyglotRunResult | null>(null);
	const [polyglotRunning, setPolyglotRunning] = createSignal(false);
	const [breakpointsByFile, setBreakpointsByFile] = createSignal<Record<string, number[]>>({});
	const [debugState, setDebugState] = createSignal<DebugSessionState>({
		active: false,
		paused: false,
		gdbPath: null,
		binaryPath: null,
		currentFile: null,
		currentLine: null,
		frames: [],
		locals: [],
		consoleOutput: "",
	});

	// Extensions & Themes state
	const [extensions, setExtensions] = createSignal<LongwangExtensionRecord[]>([]);
	const [extensionLogs, setExtensionLogs] = createSignal<ExtensionLogEntry[]>([]);
	const [userExtDir, setUserExtDir] = createSignal("");
	const [extensionResolution, setExtensionResolution] =
		createSignal<ExtensionResolutionSummary>({
			strategy: "user-first",
			conflicts: [],
			resolvedCapabilities: {},
			resolvedCommands: [],
			resolvedSnippets: [],
			resolvedLanguages: [],
			resolvedUiSlots: [],
			resolvedGrammars: {},
		});
	const [themes, setThemes] = createSignal<LongwangTheme[]>([]);
	const [activeThemeId, setActiveThemeId] = createSignal("east-sea-abyss");
	const [previewTheme, setPreviewTheme] = createSignal<LongwangTheme | null>(null);
	const [themesDir, setThemesDir] = createSignal("");

	const [cursorPos, setCursorPos] = createSignal({ line: 1, col: 1, sel: 0 });
	const [jumpTarget, setJumpTarget] = createSignal<{
		line: number;
		col: number;
		nonce: number;
	} | null>(null);

	const [lspStatus, setLspStatus] = createSignal<string>("Lezer");
	const [diagnosticsMap, setDiagnosticsMap] = createSignal<
		Record<string, LspDiagnostic[]>
	>({});
	const [snapshots, setSnapshots] = createSignal<CrdtSnapshotRecord[]>([]);
	const [loroTick, setLoroTick] = createSignal(0);
	const [toastMsg, setToastMsg] = createSignal<string | null>(null);

	// Modals
	const [paletteOpen, setPaletteOpen] = createSignal(false);
	const [paletteInitialQuery, setPaletteInitialQuery] = createSignal("");
	const [extModalOpen, setExtModalOpen] = createSignal(false);
	const [themeModalOpen, setThemeModalOpen] = createSignal(false);
	const [shortcutsModalOpen, setShortcutsModalOpen] = createSignal(false);
	const [updaterModalOpen, setUpdaterModalOpen] = createSignal(false);
	const [aboutModalOpen, setAboutModalOpen] = createSignal(false);
	const [docsModalOpen, setDocsModalOpen] = createSignal(false);
	const [aiVaultModalOpen, setAiVaultModalOpen] = createSignal(false);
	const [updateResult, setUpdateResult] = createSignal<UpdateCheckResult | null>(
		null,
	);

	// AI Oracle & Antigravity ACP State
	const [aiCatalog, setAiCatalog] = createSignal<AiProviderMeta[]>([]);
	const [aiCredentials, setAiCredentials] = createSignal<AiCredentialView[]>([]);
	const [aiThreads, setAiThreads] = createSignal<AiThreadSummary[]>([]);
	const [activeAiThreadId, setActiveAiThreadId] = createSignal<string>(crypto.randomUUID());
	const [activeAcpThreadId, setActiveAcpThreadId] = createSignal<string>(crypto.randomUUID());
	const [aiMessages, setAiMessages] = createSignal<AiChatMessage[]>([]);
	const [acpMessages, setAcpMessages] = createSignal<AiChatMessage[]>([]);
	const [aiStreaming, setAiStreaming] = createSignal(false);
	const [acpStreaming, setAcpStreaming] = createSignal(false);
	const [aiStreamingText, setAiStreamingText] = createSignal("");
	const [acpStreamingText, setAcpStreamingText] = createSignal("");
	const [aiStreamingReasoning, setAiStreamingReasoning] = createSignal("");
	const [acpStreamingReasoning, setAcpStreamingReasoning] = createSignal("");
	const [aiLiveToolCalls, setAiLiveToolCalls] = createSignal<AiToolCallRecord[]>([]);
	const [acpLiveToolCalls, setAcpLiveToolCalls] = createSignal<AiToolCallRecord[]>([]);
	const [aiPendingApprovals, setAiPendingApprovals] = createSignal<AiPendingApproval[]>([]);
	const [acpBinaryStatus, setAcpBinaryStatus] = createSignal<AgyBinaryStatus | null>(null);

	const [newEntryState, setNewEntryState] = createSignal<{
		parentDir: string;
		isDir: boolean;
	} | null>(null);
	const [newEntryName, setNewEntryName] = createSignal("");
	const [goToLineText, setGoToLineText] = createSignal("");
	let newEntryDialogEl!: HTMLDialogElement;
	let newEntryInputEl!: HTMLInputElement;
	let goToLineDialogEl!: HTMLDialogElement;
	let goToLineInputEl!: HTMLInputElement;

	const activeTab = createMemo(
		() => tabs().find((t) => t.path === activePath()) ?? null,
	);
	const activeIsCpp = createMemo(() => isCppFile(activePath()));
	const activeLang = createMemo(() => {
		const p = activePath();
		return p ? resolveLanguage(p, extensionResolution().resolvedGrammars) : null;
	});
	const cppLangEnabled = createMemo(() =>
		extensionResolution().resolvedLanguages.some((l) => l.id === "cpp"),
	);
	const hasSlot = (slotId: string) =>
		extensionResolution().resolvedUiSlots.some((s) => s.id === slotId);
	const minimapExtEnabled = createMemo(() => hasSlot("editor-minimap"));
	const gitExtEnabled = createMemo(() => hasSlot("git-scm"));
	const diffExtEnabled = createMemo(() => hasSlot("merge-diff"));
	const runnerExtEnabled = createMemo(() => hasSlot("polyglot-runner"));
	const gdbExtEnabled = createMemo(() => hasSlot("cpp-debugger"));
	const asmExtEnabled = createMemo(() => hasSlot("cpp-explorer"));
	const aiExtEnabled = createMemo(() => hasSlot("sidebar-ai"));
	const acpExtEnabled = createMemo(() => hasSlot("sidebar-antigravity"));

	const activeDebugLineForCurrentTab = createMemo(() => {
		const st = debugState();
		const cur = activePath();
		if (!st.active || !st.paused || !st.currentFile || !st.currentLine || !cur) {
			return null;
		}
		const normCur = cur.replace(/\\/g, "/").toLowerCase();
		const normDbg = st.currentFile.replace(/\\/g, "/").toLowerCase();
		if (
			normCur === normDbg ||
			normCur.endsWith(`/${normDbg.split("/").pop() ?? ""}`)
		) {
			return st.currentLine;
		}
		return null;
	});

	const allBreakpointsList = createMemo(() => {
		const out: Array<{ filePath: string; line: number }> = [];
		for (const [filePath, lines] of Object.entries(breakpointsByFile())) {
			for (const line of lines) out.push({ filePath, line });
		}
		return out;
	});

	const activeStickyScope = createMemo(() => {
		const outline = cppOutline();
		const line = cursorPos().line;
		if (!outline || !outline.symbols.length) return null;
		let hit: { kind: string; name: string; line: number } | null = null;
		for (const s of outline.symbols) {
			if (s.line <= line) hit = s;
		}
		return hit;
	});
	const activeTheme = createMemo(
		() =>
			previewTheme() ??
			themes().find((t) => t.id === activeThemeId()) ??
			themes()[0] ??
			null,
	);

	const activeBreadcrumbs = createMemo(() => {
		const p = activePath();
		const root = workspaceRoot();
		if (!p) return [];
		const normalizedP = p.replace(/\\/g, "/");
		const normalizedR = root.replace(/\\/g, "/");
		const rel = normalizedP.startsWith(normalizedR)
			? normalizedP.slice(normalizedR.length).replace(/^\/+/, "")
			: normalizedP;
		return rel.split("/").filter(Boolean);
	});

	const activeLoroMeta = createMemo(() => {
		loroTick();
		const path = activePath();
		return path
			? loro.getMeta(path)
			: { opCount: 0, frontiersCount: 0, peerId: "-" };
	});

	function showToast(msg: string) {
		setToastMsg(msg);
		setTimeout(() => {
			if (toastMsg() === msg) setToastMsg(null);
		}, 2800);
	}

	function selectTheme(theme: LongwangTheme) {
		setPreviewTheme(null);
		setActiveThemeId(theme.id);
		applyThemeToDocument(theme);
		if (theme.backdropOpacity !== undefined) {
			setBackdropOpacity(theme.backdropOpacity);
		}
		void hostRpc.themeSetActive({ themeId: theme.id });
		showToast(`Theme: ${theme.name} (${theme.hanzi})`);
	}

	function handlePreviewTheme(theme: LongwangTheme) {
		setPreviewTheme(theme);
		applyThemeToDocument(theme);
	}

	function handleStillButtonClick() {
		if (backdropMode() !== "stills") {
			setBackdropMode("stills");
			showToast("Backdrop: Still Realm");
		} else {
			const count = Math.max(1, backdropStatus().stillsCount);
			setStillIndex((i) => (i + 1) % count);
		}
	}

	function handleVideoButtonClick() {
		if (backdropMode() !== "videos") {
			setBackdropMode("videos");
			showToast("Backdrop: Moving Video Realm");
		} else {
			const count = Math.max(1, backdropStatus().videosCount);
			setVideoIndex((i) => (i + 1) % count);
		}
	}

	function handleBackdropAutoAdvance() {
		const mode = backdropMode();
		if (mode === "stills") {
			const c = Math.max(1, backdropStatus().stillsCount);
			setStillIndex((i) => (i + 1) % c);
		} else if (mode === "videos") {
			const c = Math.max(1, backdropStatus().videosCount);
			setVideoIndex((i) => (i + 1) % c);
		} else if (mode === "cycle") {
			const c = Math.max(1, backdropStatus().totalCount);
			setCycleIndex((i) => (i + 1) % c);
		}
	}

	function applyExtPayload(res: {
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
		resolution: ExtensionResolutionSummary;
		userExtDir?: string;
	}) {
		setExtensions(res.extensions);
		setExtensionLogs(res.logs);
		setExtensionResolution(res.resolution);
		if (res.userExtDir !== undefined) setUserExtDir(res.userExtDir);
	}

	async function refreshCppInfo(root = workspaceRoot()) {
		if (!root) return;
		const info = await hostRpc.cppInspect({
			rootPath: root,
			preferredCompilerId: preferredCompilerId() || undefined,
			preferredShellId: selectedShellId() || undefined,
		});
		setCppInfo(info);
		setToolchainReport(info.toolchain);
		if (!preferredCompilerId() && info.toolchain.activeCompilerId) {
			setPreferredCompilerId(info.toolchain.activeCompilerId);
		}
		if (!selectedShellId() && info.toolchain.activeShellId) {
			setSelectedShellId(info.toolchain.activeShellId);
		}
	}

	let outlineTimer: ReturnType<typeof setTimeout> | undefined;
	function refreshCppOutline(text: string, path: string | null) {
		if (!isCppFile(path)) {
			setCppOutline(null);
			return;
		}
		clearTimeout(outlineTimer);
		outlineTimer = setTimeout(async () => {
			const res = await hostRpc.cppOutline({ source: text });
			setCppOutline(res);
		}, 120);
	}

	createEffect(() => {
		const tab = activeTab();
		if (tab && isCppFile(tab.path)) {
			refreshCppOutline(tab.text, tab.path);
		} else {
			setCppOutline(null);
		}
	});

	async function persistTabs(
		nextTabs: TabDocument[],
		nextActive: string | null,
		root = workspaceRoot(),
	) {
		await hostRpc.saveSessionTabs({
			openFiles: nextTabs.map((t) => t.path),
			activeFile: nextActive,
			workspaceRoot: root || undefined,
		});
	}

	async function refreshSnapshots(filePath: string) {
		const res = await hostRpc.listCrdtSnapshots({ filePath });
		setSnapshots(res.snapshots);
	}

	async function ensureLspForFile(filePath: string, text: string, version: number) {
		const lang = resolveLanguage(filePath, extensionResolution().resolvedGrammars);
		if (lang.gatedOff) {
			setLspStatus(lang.label);
			return;
		}
		if (lang.languageId === "plaintext" || lang.languageId === "wren") {
			setLspStatus(`${lang.label} · Lezer`);
			return;
		}
		const root = workspaceRoot();
		if (!root) return;
		const langExt = extensionResolution().resolvedLanguages.find(
			(l) => l.id === lang.languageId,
		);
		const started = await hostRpc.lspStart({
			languageId: lang.languageId,
			rootPath: root,
			serverCommand: langExt?.lspServerCommand,
			serverArgs: langExt?.lspServerArgs,
		});
		if (started.available) {
			setLspStatus(`LSP: ${started.serverName}`);
			await hostRpc.lspSyncDocument({
				languageId: lang.languageId,
				filePath,
				text,
				version,
				isOpen: true,
			});
		} else if (isCppFile(filePath)) {
			setLspStatus(`${lang.label} · Dragon Kiln IDE`);
		} else {
			setLspStatus(`${lang.label} · Lezer`);
		}
	}

	async function refreshGitSummary(root = workspaceRoot()) {
		if (!root) return;
		const summary = await hostRpc.gitSummary({ rootPath: root });
		setGitSummary(summary);
	}

	async function handleRunPolyglot() {
		const tab = activeTab();
		if (!tab) {
			showToast("Open a file first to run it");
			return;
		}
		if (tab.dirty) await saveActiveFile();
		const lang = resolveLanguage(tab.path, extensionResolution().resolvedGrammars);
		setPolyglotRunning(true);
		setShowTerminal(true);
		setBottomTab("runner");
		try {
			const res = await hostRpc.polyglotRun({
				filePath: tab.path,
				languageId: lang.languageId,
				rootPath: workspaceRoot(),
				preferredCompilerId: preferredCompilerId() || undefined,
				cppStandard: cppStandard(),
			});
			setPolyglotRunResult(res);
			showToast(
				res.ok
					? `${lang.label} finished (${res.elapsedMs}ms)`
					: res.error ?? `Run failed (exit ${res.exitCode})`,
			);
		} finally {
			setPolyglotRunning(false);
		}
	}

	function toggleBreakpoint(filePath: string, line: number) {
		const current = breakpointsByFile()[filePath] ?? [];
		const exists = current.includes(line);
		const next = exists
			? current.filter((l) => l !== line)
			: [...current, line].sort((a, b) => a - b);
		setBreakpointsByFile((prev) => ({ ...prev, [filePath]: next }));
		if (!exists && debugState().active) {
			void hostRpc.dbgAddBreakpoint({ filePath, line });
		}
	}

	async function handleStartDebug() {
		const tab = activeTab();
		if (!tab || !isCppFile(tab.path)) {
			showToast("Open a C/C++ file to launch GDB/MI debugger");
			return;
		}
		if (!gdbExtEnabled()) {
			showToast("Enable GDB/MI Debugger UI extension first");
			return;
		}
		if (tab.dirty) await saveActiveFile();
		setIdeMode("cpp-ide");
		setShowSidebar(true);
		setSidebarTab("cpp");
		const st = await hostRpc.dbgStart({
			targetPath: tab.path,
			breakpoints: allBreakpointsList(),
		});
		setDebugState(st);
		showToast(st.active ? "GDB/MI debug session started" : "GDB launch failed");
	}

	async function handleDebugAction(
		action: "continue" | "stepOver" | "stepInto" | "stepOut" | "stop",
	) {
		const st = await hostRpc.dbgAction({ action });
		setDebugState(st);
	}

	async function handleExploreCpp(
		mode: "assembly" | "preprocessed",
		optLevel: "-O0" | "-O1" | "-O2" | "-O3",
	): Promise<CppAssemblyResult> {
		const tab = activeTab();
		if (!tab || !isCppFile(tab.path)) {
			return {
				ok: false,
				compilerUsed: "none",
				optLevel,
				mode,
				output: "Open a C/C++ buffer first.",
				elapsedMs: 0,
				demangled: false,
			};
		}
		return hostRpc.cppExplorer({
			filePath: tab.path,
			source: tab.text,
			mode,
			optLevel,
			preferredCompilerId: preferredCompilerId() || undefined,
		});
	}

	async function openFile(path: string, line?: number, col?: number) {
		const existing = tabs().find((t) => t.path === path);
		if (existing) {
			setActivePath(path);
			await persistTabs(tabs(), path);
			await refreshSnapshots(path);
			void ensureLspForFile(path, existing.text, existing.docVersion);
			if (line !== undefined) {
				setJumpTarget({ line, col: col ?? 1, nonce: Date.now() });
			}
			return;
		}

		const res = await hostRpc.openFile({ path });
		if (!res.ok) {
			showToast(`Open failed: ${res.error ?? path}`);
			return;
		}

		loro.initDocument(path, res.text);
		setLoroTick((n) => n + 1);

		const name = path.split(/[/\\]/).pop() ?? path;
		const doc: TabDocument = {
			path,
			name,
			text: res.text,
			savedText: res.text,
			dirty: false,
			externalVersion: 0,
			docVersion: 1,
			stats: res.stats,
		};

		const nextTabs = [...tabs(), doc];
		setTabs(nextTabs);
		setActivePath(path);
		await persistTabs(nextTabs, path);
		await refreshSnapshots(path);
		void ensureLspForFile(path, res.text, 1);

		if (line !== undefined) {
			setJumpTarget({ line, col: col ?? 1, nonce: Date.now() });
		}
	}

	async function pickAndOpenFiles() {
		const res = await hostRpc.pickOpenFile();
		for (const p of res.paths) {
			await openFile(p);
		}
	}

	async function closeTab(path: string) {
		const current = tabs();
		const idx = current.findIndex((t) => t.path === path);
		if (idx === -1) return;
		const nextTabs = current.filter((t) => t.path !== path);
		loro.remove(path);

		let nextActive = activePath();
		if (nextActive === path) {
			const fallback = nextTabs[Math.min(idx, nextTabs.length - 1)] ?? null;
			nextActive = fallback ? fallback.path : null;
		}
		setTabs(nextTabs);
		setActivePath(nextActive);
		await persistTabs(nextTabs, nextActive);
		if (nextActive) {
			await refreshSnapshots(nextActive);
		} else {
			setSnapshots([]);
		}
	}

	function cycleTab(delta: number) {
		const current = tabs();
		if (current.length <= 1) return;
		const idx = current.findIndex((t) => t.path === activePath());
		const next =
			current[((idx < 0 ? 0 : idx) + delta + current.length) % current.length];
		if (next) void openFile(next.path);
	}

	async function saveActiveFile() {
		const tab = activeTab();
		if (!tab) return;
		const res = await hostRpc.saveFile({ path: tab.path, fullText: tab.text });
		if (!res.ok) {
			showToast(`Save failed: ${res.error ?? "unknown error"}`);
			return;
		}
		setTabs((prev) =>
			prev.map((t) =>
				t.path === tab.path
					? { ...t, savedText: t.text, dirty: false, stats: res.stats }
					: t,
			),
		);
		showToast(`Saved ${tab.name}`);
	}

	async function saveAllDirty() {
		const dirtyTabs = tabs().filter((t) => t.dirty);
		for (const tab of dirtyTabs) {
			const res = await hostRpc.saveFile({ path: tab.path, fullText: tab.text });
			if (res.ok) {
				setTabs((prev) =>
					prev.map((t) =>
						t.path === tab.path
							? { ...t, savedText: t.text, dirty: false, stats: res.stats }
							: t,
					),
				);
			}
		}
		if (dirtyTabs.length > 0) {
			showToast(`Saved ${dirtyTabs.length} file(s)`);
		}
	}

	let lspSyncTimer: ReturnType<typeof setTimeout> | undefined;

	function handleBufferChange(
		filePath: string,
		fullText: string,
		changes: IncrementalChange[],
	) {
		for (const ch of changes) {
			loro.applyChange(filePath, ch.charPos, ch.charDeleteLen, ch.insertText);
		}
		setLoroTick((n) => n + 1);

		let nextVersion = 1;
		setTabs((prev) =>
			prev.map((t) => {
				if (t.path !== filePath) return t;
				nextVersion = t.docVersion + 1;
				return {
					...t,
					text: fullText,
					dirty: fullText !== t.savedText,
					docVersion: nextVersion,
				};
			}),
		);

		void (async () => {
			for (let i = 0; i < changes.length; i++) {
				const ch = changes[i];
				const res = await hostRpc.applyBufferEdit({
					path: filePath,
					pos: ch.bytePos,
					deleteLen: ch.byteDeleteLen,
					insertText: ch.insertText,
					fullText: i === changes.length - 1 ? fullText : undefined,
				});
				if (res.ok) {
					setTabs((prev) =>
						prev.map((t) =>
							t.path === filePath ? { ...t, stats: res.stats } : t,
						),
					);
				}
			}
		})();

		clearTimeout(lspSyncTimer);
		lspSyncTimer = setTimeout(() => {
			const lang = resolveLanguage(filePath).languageId;
			void hostRpc.lspSyncDocument({
				languageId: lang,
				filePath,
				text: fullText,
				version: nextVersion,
				isOpen: false,
			});
		}, 180);
	}

	function applyExternalTextToActive(newText: string) {
		const tab = activeTab();
		if (!tab) return;
		const prevLen = tab.text.length;
		loro.applyChange(tab.path, 0, prevLen, newText);
		setLoroTick((n) => n + 1);

		setTabs((prev) =>
			prev.map((t) =>
				t.path === tab.path
					? {
							...t,
							text: newText,
							dirty: newText !== t.savedText,
							externalVersion: t.externalVersion + 1,
							docVersion: t.docVersion + 1,
						}
					: t,
			),
		);

		void hostRpc
			.applyBufferEdit({
				path: tab.path,
				pos: 0,
				deleteLen: new TextEncoder().encode(tab.text).byteLength,
				insertText: newText,
				fullText: newText,
			})
			.then((res) => {
				if (res.ok) {
					setTabs((prev) =>
						prev.map((t) =>
							t.path === tab.path ? { ...t, stats: res.stats } : t,
						),
					);
				}
			});
	}

	async function handleCppBuild(
		config: "Debug" | "Release" | "RelWithDebInfo",
		target?: string,
	) {
		if (!workspaceRoot()) return;
		await saveAllDirty();
		setCppBuilding(true);
		setShowSidebar(true);
		setSidebarTab("cpp");
		try {
			const res = await hostRpc.cppBuild({
				rootPath: workspaceRoot(),
				config,
				target,
				preferredCompilerId: preferredCompilerId() || undefined,
			});
			setCppBuildResult(res);
			await refreshCppInfo();
			showToast(
				res.ok
					? `C++23 Build Succeeded (${res.elapsedMs}ms)`
					: `Build Failed (${res.diagnostics.length} diagnostics)`,
			);
		} finally {
			setCppBuilding(false);
		}
	}

	async function handleCppClean() {
		if (!workspaceRoot()) return;
		setCppBuilding(true);
		try {
			const res = await hostRpc.cppClean({ rootPath: workspaceRoot() });
			setCppBuildResult(res);
			await refreshCppInfo();
			showToast(res.ok ? "Cleaned build artifacts" : "Clean failed");
		} finally {
			setCppBuilding(false);
		}
	}

	async function handleCppTest() {
		if (!workspaceRoot()) return;
		setCppBuilding(true);
		setShowSidebar(true);
		setSidebarTab("cpp");
		try {
			const res = await hostRpc.cppTest({ rootPath: workspaceRoot() });
			setCppBuildResult(res);
			showToast(res.ok ? `CTest Passed (${res.elapsedMs}ms)` : "CTest Failed");
		} finally {
			setCppBuilding(false);
		}
	}

	async function handleCppRunSingle() {
		const tab = activeTab();
		if (!tab || !isCppFile(tab.path)) return;
		if (tab.dirty) await saveActiveFile();
		setCppBuilding(true);
		setShowSidebar(true);
		setSidebarTab("cpp");
		try {
			const res = await hostRpc.cppRunSingle({
				filePath: tab.path,
				preferredCompilerId: preferredCompilerId() || undefined,
				cppStandard: cppStandard(),
			});
			setCppBuildResult(res);
			showToast(
				res.ok
					? `Compiled & Ran ${tab.name} (${res.elapsedMs}ms)`
					: `Compile/Run Failed (exit ${res.exitCode})`,
			);
		} finally {
			setCppBuilding(false);
		}
	}

	async function handleCppFormat() {
		const tab = activeTab();
		if (!tab || !isCppFile(tab.path)) return;
		const res = await hostRpc.cppFormat({
			filePath: tab.path,
			source: tab.text,
			rootPath: workspaceRoot(),
		});
		if (res.ok) {
			applyExternalTextToActive(res.formatted);
			showToast(`Formatted ${tab.name} (clang-format)`);
		} else {
			showToast(res.error ?? "clang-format failed");
		}
	}

	async function handleCppSwitchCompanion() {
		const tab = activeTab();
		if (!tab || !isCppFile(tab.path)) return;
		const res = await hostRpc.cppSwitchCompanion({
			filePath: tab.path,
			rootPath: workspaceRoot(),
		});
		if (res.companionPath) {
			await openFile(res.companionPath);
		} else {
			showToast("No companion header/source found — use Create Companion");
		}
	}

	async function handleCppCreateCompanion() {
		const tab = activeTab();
		if (!tab || !isCppFile(tab.path)) {
			showToast("Open a C/C++ file first");
			return;
		}
		const res = await hostRpc.cppCreateCompanion({
			filePath: tab.path,
			rootPath: workspaceRoot(),
		});
		if (res.ok) {
			await openFile(res.path);
			const fname = res.path.split(/[/\\]/).pop() ?? res.path;
			showToast(
				res.created ? `Created companion ${fname}` : `Opened companion ${fname}`,
			);
		} else {
			showToast("Could not create companion file for this extension");
		}
	}

	async function handleCppScaffold(projectName: string) {
		if (!workspaceRoot()) return;
		const res = await hostRpc.cppScaffold({
			rootPath: workspaceRoot(),
			projectName,
		});
		if (res.ok) {
			await refreshCppInfo();
			const root = workspaceRoot();
			setWorkspaceRoot("");
			setWorkspaceRoot(root);
			await openFile(res.entryFile);
			showToast(`Scaffolded C++23 project "${projectName}"`);
		} else {
			showToast(res.error ?? "Scaffold failed");
		}
	}

	async function handleGoToDefinition(symbol: string) {
		if (!workspaceRoot() || !activeIsCpp()) return;
		const res = await hostRpc.cppFindSymbol({
			rootPath: workspaceRoot(),
			symbolName: symbol,
		});
		if (res.locations.length > 0) {
			const hit = res.locations[0];
			await openFile(hit.filePath, hit.line, 1);
			showToast(`F12 -> ${hit.name} (${hit.relPath}:${hit.line})`);
		} else {
			showToast(`Symbol "${symbol}" not found in workspace`);
		}
	}

	async function handleRunExeInPty(exePath: string, args: string) {
		setShowTerminal(true);
		const spawned = await hostRpc.ptySpawn({
			cwd: workspaceRoot(),
			cols: 110,
			rows: 24,
			shellId: selectedShellId() || undefined,
		});
		if (spawned.ok) {
			const argPart = args.trim() ? ` ${args.trim()}` : "";
			await hostRpc.ptyWrite({
				ptyId: spawned.ptyId,
				data: `& "${exePath}"${argPart}\r`,
			});
		}
	}

	function isPathInsideWorkspace(filePath: string, root: string): boolean {
		const normFile = filePath.replace(/\\/g, "/").toLowerCase();
		const normRoot = root.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
		return normRoot.length > 0 && (normFile === normRoot || normFile.startsWith(`${normRoot}/`));
	}

	async function closeWorkspaceFolder() {
		const prevRoot = workspaceRoot();
		if (!prevRoot) return;
		await saveAllDirty();
		await persistTabs(tabs(), activePath(), prevRoot);
		for (const t of tabs()) {
			loro.remove(t.path);
		}
		setTabs([]);
		setActivePath(null);
		setSnapshots([]);
		setDiagnosticsMap({});
		setCppInfo(null);
		setCppOutline(null);
		setGitSummary(null);
		setWorkspaceFiles([]);
		setWorkspaceRoot("");
		await hostRpc.closeWorkspaceFolder({ root: prevRoot });
		showToast(`Saved & closed workspace: ${prevRoot.split(/[/\\]/).pop()}`);
	}

	async function switchWorkspace(root: string) {
		const prevRoot = workspaceRoot();
		const sameRoot =
			prevRoot.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() ===
			root.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

		if (!sameRoot && tabs().length > 0) {
			await saveAllDirty();
			if (prevRoot) {
				await persistTabs(tabs(), activePath(), prevRoot);
			}
			// Auto-close any open files that belong to a different workspace
			const foreign = tabs().filter((t) => !isPathInsideWorkspace(t.path, root));
			if (foreign.length > 0) {
				for (const t of foreign) {
					loro.remove(t.path);
				}
				const kept = tabs().filter((t) => isPathInsideWorkspace(t.path, root));
				setTabs(kept);
				if (!kept.some((t) => t.path === activePath())) {
					setActivePath(kept[0]?.path ?? null);
				}
				setDiagnosticsMap({});
			}
		}

		const res = await hostRpc.setWorkspaceRoot({ root });
		setWorkspaceRoot(res.workspaceRoot);
		setRecentWorkspaces(res.recentWorkspaces);
		const listed = await hostRpc.listWorkspaceFiles({ root: res.workspaceRoot });
		setWorkspaceFiles(listed.files);
		await refreshCppInfo(res.workspaceRoot);
		const extRes = await hostRpc.extList({ rootPath: res.workspaceRoot });
		applyExtPayload(extRes);
		void refreshGitSummary(res.workspaceRoot);

		// Restore remembered files for this workspace
		for (const f of res.openFiles.slice(0, 8)) {
			if (!tabs().some((t) => t.path === f)) {
				await openFile(f);
			}
		}
		if (res.activeFile && tabs().some((t) => t.path === res.activeFile)) {
			setActivePath(res.activeFile);
		}
		showToast(`Workspace: ${res.workspaceRoot}`);
	}

	async function pickWorkspaceFolder() {
		const res = await hostRpc.pickWorkspaceFolder();
		if (res.workspaceRoot) {
			await switchWorkspace(res.workspaceRoot);
		}
	}

	async function openUnifiedPalette(initialPrefix = "") {
		if (workspaceRoot()) {
			const listed = await hostRpc.listWorkspaceFiles({ root: workspaceRoot() });
			setWorkspaceFiles(listed.files);
		}
		setPaletteInitialQuery(initialPrefix);
		setPaletteOpen(true);
	}

	function openNewEntryDialog(parentDir: string, isDir: boolean) {
		setNewEntryState({ parentDir, isDir });
		setNewEntryName("");
		if (!newEntryDialogEl.open) {
			newEntryDialogEl.showModal();
		}
		queueMicrotask(() => newEntryInputEl?.focus());
	}

	async function confirmNewEntry(e: Event) {
		e.preventDefault();
		const st = newEntryState();
		if (!st || !newEntryName().trim()) return;
		const res = await hostRpc.createEntry({
			parentDir: st.parentDir,
			name: newEntryName().trim(),
			isDir: st.isDir,
		});
		newEntryDialogEl.close();
		if (res.ok) {
			const root = workspaceRoot();
			setWorkspaceRoot("");
			setWorkspaceRoot(root);
			if (!st.isDir) {
				await openFile(res.path);
			}
		} else {
			showToast(res.error ?? "Failed to create entry");
		}
	}

	function openGoToLineModal() {
		if (!activeTab()) return;
		setGoToLineText(String(cursorPos().line));
		if (!goToLineDialogEl.open) {
			goToLineDialogEl.showModal();
		}
		queueMicrotask(() => {
			goToLineInputEl?.focus();
			goToLineInputEl?.select();
		});
	}

	function confirmGoToLine(e: Event) {
		e.preventDefault();
		const parts = goToLineText().trim().split(":");
		const line = Number(parts[0]);
		const col = parts[1] ? Number(parts[1]) : 1;
		goToLineDialogEl.close();
		if (Number.isFinite(line) && line >= 1) {
			setJumpTarget({
				line,
				col: Number.isFinite(col) && col >= 1 ? col : 1,
				nonce: Date.now(),
			});
		}
	}

	const paletteCommands = createMemo<PaletteCommand[]>(() => [
		{ id: "file-new", category: "FILE", label: "File: New File in Workspace", shortcut: "Ctrl+N", run: () => openNewEntryDialog(workspaceRoot(), false) },
		{ id: "file-open", category: "FILE", label: "File: Open File...", shortcut: "Ctrl+O", run: () => void pickAndOpenFiles() },
		{ id: "file-folder", category: "FILE", label: "Workspace: Open Folder...", run: () => void pickWorkspaceFolder() },
		{ id: "save", category: "FILE", label: "File: Save Active Buffer", shortcut: "Ctrl+S", run: () => void saveActiveFile() },
		{ id: "save-all", category: "FILE", label: "File: Save All Dirty Buffers", shortcut: "Ctrl+Shift+S", run: () => void saveAllDirty() },
		{ id: "close-tab", category: "FILE", label: "File: Close Active Tab", shortcut: "Ctrl+W", run: () => activePath() && void closeTab(activePath()!) },
		{ id: "goto-line", category: "NAV", label: "Navigate: Go to Line...", shortcut: "Ctrl+G", run: openGoToLineModal },
		{ id: "word-wrap", category: "EDIT", label: `Editor: ${wordWrap() ? "Disable" : "Enable"} Word Wrap`, shortcut: "Alt+Z", run: () => setWordWrap((w) => !w) },
		{ id: "zoom-in", category: "EDIT", label: "Editor: Increase Font Size", shortcut: "Ctrl+=", run: () => setFontSize((s) => Math.min(22, s + 1)) },
		{ id: "zoom-out", category: "EDIT", label: "Editor: Decrease Font Size", shortcut: "Ctrl+-", run: () => setFontSize((s) => Math.max(10, s - 1)) },
		{ id: "cpp-build", category: "C++", label: "Dragon Kiln: Build CMake Project (Release)", shortcut: "Ctrl+Shift+B", run: () => void handleCppBuild("Release") },
		{ id: "cpp-clean", category: "C++", label: "Dragon Kiln: Clean CMake Build Artifacts", run: () => void handleCppClean() },
		{ id: "cpp-test", category: "C++", label: "Dragon Kiln: Run CTest Suite", run: () => void handleCppTest() },
		{ id: "cpp-run", category: "C++", label: "Dragon Kiln: Compile & Run Active C/C++ File", shortcut: "F5", run: () => void handleCppRunSingle() },
		{ id: "cpp-format", category: "C++", label: "Dragon Kiln: Format Buffer with clang-format", shortcut: "Shift+Alt+F", run: () => void handleCppFormat() },
		{ id: "cpp-companion", category: "C++", label: "Dragon Kiln: Switch Header / Source", shortcut: "Alt+O", run: () => void handleCppSwitchCompanion() },
		{ id: "cpp-create-companion", category: "C++", label: "Dragon Kiln: Create Companion Header / Source (.hpp/.cpp)", run: () => void handleCppCreateCompanion() },
		{ id: "cpp-scaffold", category: "C++", label: "Dragon Kiln: Scaffold C++23 CMake Project", run: () => void handleCppScaffold("dragon_app") },
		{ id: "cpp-std-23", category: "C++", label: "Dragon Kiln: Set Single-File Standard -> C++23", run: () => { setCppStandard("c++23"); showToast("C++ Standard set to C++23"); } },
		{ id: "cpp-std-20", category: "C++", label: "Dragon Kiln: Set Single-File Standard -> C++20", run: () => { setCppStandard("c++20"); showToast("C++ Standard set to C++20"); } },
		...(toolchainReport()?.compilers.map((comp) => ({
			id: `toolchain-comp:${comp.id}`,
			category: "C++",
			label: `Toolchain: Select Compiler -> ${comp.name} (${comp.source}${comp.version ? ` · ${comp.version}` : ""})`,
			run: () => {
				setPreferredCompilerId(comp.id);
				void refreshCppInfo();
				showToast(`C++ Compiler: ${comp.name}`);
			},
		})) ?? []),
		...(toolchainReport()?.shells.map((sh) => ({
			id: `toolchain-shell:${sh.id}`,
			category: "VIEW",
			label: `Terminal: Switch ConPTY Shell -> ${sh.name} (${sh.source})`,
			run: () => {
				setSelectedShellId(sh.id);
				setShowTerminal(true);
				showToast(`ConPTY Shell Profile: ${sh.name}`);
			},
		})) ?? []),
		...extensionResolution().resolvedCommands.map((cmd) => ({
			id: `extcmd:${cmd.extensionId}:${cmd.id}`,
			category: "EXT",
			label: `${cmd.extensionId}: ${cmd.title}`,
			shortcut: cmd.shortcut,
			run: async () => {
				if (cmd.id === "cpp-build-release") return void handleCppBuild("Release");
				if (cmd.id === "cpp-run-file") return void handleCppRunSingle();
				if (cmd.id === "toggle-minimap") return setMinimapPref((v) => !v);
				if (cmd.id === "open-git-scm") {
					setShowSidebar(true);
					setSidebarTab("git");
					return;
				}
				if (cmd.id === "open-diff-view") return setDiffModalOpen(true);
				if (cmd.id === "run-active-polyglot") return void handleRunPolyglot();
				if (cmd.id === "cpp-debug-start") return void handleStartDebug();
				const res = await hostRpc.extRun({
					id: cmd.extensionId,
					commandId: cmd.id,
					bufferText: activeTab()?.text ?? "",
				});
				if (res.ok && res.transformedText) {
					applyExternalTextToActive(res.transformedText);
				}
				const refreshed = await hostRpc.extList({});
				applyExtPayload(refreshed);
				showToast(res.output ? res.output.split("\n")[0] : `Ran ${cmd.title}`);
			},
		})),
		...(toolchainReport()?.languageToolchains.map((lt) => ({
			id: `langtool:${lt.languageId}:${lt.toolId}`,
			category: "TOOLCHAIN",
			label: `Toolchain: Run Active File via ${lt.name} (${lt.source})`,
			run: () => void handleRunPolyglot(),
		})) ?? []),
		{ id: "mode-toggle", category: "VIEW", label: `Workbench: Switch to ${ideMode() === "cpp-ide" ? "Polyglot Studio" : "Dragon Kiln C++23 IDE"} Mode`, run: () => { const next = ideMode() === "cpp-ide" ? "polyglot" : "cpp-ide"; setIdeMode(next); if (next === "cpp-ide") { setShowSidebar(true); setSidebarTab("cpp"); } } },
		{ id: "git-scm", category: "GIT", label: "Git: Open East Sea Git SCM Workbench", shortcut: "Ctrl+Shift+G", run: () => { setShowSidebar(true); setSidebarTab("git"); void refreshGitSummary(); } },
		{ id: "diff-merge", category: "EDIT", label: "Diff: Open Mirror Tide Side-by-Side Diff Studio", shortcut: "Alt+D", run: () => setDiffModalOpen(true) },
		{ id: "polyglot-run", category: "RUN", label: "Run: Execute Active File (Polyglot Engine)", shortcut: "Ctrl+F5", run: () => void handleRunPolyglot() },
		{ id: "gdb-start", category: "C++", label: "Debug: Compile (-g) & Start GDB/MI Step Debugger", shortcut: "Shift+F5", run: () => void handleStartDebug() },
		{ id: "minimap-toggle", category: "VIEW", label: `Editor: ${minimapPref() ? "Hide" : "Show"} Jade Scroll Minimap`, shortcut: "Alt+M", run: () => setMinimapPref((v) => !v) },
		{ id: "search", category: "SEARCH", label: "Search: C++23 Multi-Threaded Find in Files", shortcut: "Ctrl+Shift+F", run: () => { setShowSidebar(true); setSidebarTab("search"); } },
		{ id: "wren", category: "WREN", label: "Wren: Open Wren Oracles Studio", run: () => { setShowSidebar(true); setSidebarTab("wren"); } },
		{ id: "crdt", category: "CRDT", label: "Loro: Open Night-Pearl CRDT & Piece Table Inspector", run: () => { setShowSidebar(true); setSidebarTab("crdt"); } },
		{ id: "ai-chat", category: "AI", label: "AI Oracle: Open BYOK Agentic AI Chat", shortcut: "Ctrl+Shift+I", run: () => { setShowSidebar(true); setSidebarTab("ai"); } },
		{ id: "ai-vault", category: "AI", label: "AI Vault: Configure Encrypted BYOK Credentials", run: () => setAiVaultModalOpen(true) },
		{ id: "acp-chat", category: "AI", label: "Antigravity: Open Native ACP Agent Panel", shortcut: "Ctrl+Shift+A", run: () => { setShowSidebar(true); setSidebarTab("antigravity"); } },
		{ id: "ext-modal", category: "EXT", label: "Extensions: Open Extension Manager (.lwext / .dll)", shortcut: "Ctrl+Shift+X", run: () => setExtModalOpen(true) },
		{ id: "theme-modal", category: "THEME", label: "Themes: Open Imperial Theme Studio (.lwtheme)", shortcut: "Ctrl+,", run: () => setThemeModalOpen(true) },
		{ id: "shortcuts-modal", category: "HELP", label: "Help: View Keyboard Shortcuts", run: () => setShortcutsModalOpen(true) },
		{ id: "docs-modal", category: "HELP", label: "Help: Search Documentation & Guide...", run: () => setDocsModalOpen(true) },
		{ id: "about-modal", category: "HELP", label: "Help: About Longwang (龍王) & Author", run: () => setAboutModalOpen(true) },
		{ id: "close-workspace", category: "FILE", label: "Workspace: Close Folder (Auto-Save & Remember Tabs)", run: () => void closeWorkspaceFolder() },
		{ id: "updater-modal", category: "HELP", label: "Updates: Check for Longwang Updates...", run: () => setUpdaterModalOpen(true) },
		{ id: "backdrop-still", category: "PALACE", label: "Backdrop: Still Mode / Next Still", run: handleStillButtonClick },
		{ id: "backdrop-video", category: "PALACE", label: "Backdrop: Video Mode / Next Video", run: handleVideoButtonClick },
		{ id: "terminal", category: "VIEW", label: "View: Toggle Four Seas ConPTY Terminal", shortcut: "Ctrl+`", run: () => setShowTerminal((v) => !v) },
		{ id: "sidebar", category: "VIEW", label: "View: Toggle Sidebar Drawer", shortcut: "Ctrl+B", run: () => setShowSidebar((v) => !v) },
	]);

	const appMenus = createMemo<AppMenuGroup[]>(() => [
		{
			id: "file",
			label: "File",
			items: [
				{ id: "m-new", label: "New File...", shortcut: "Ctrl+N", action: () => openNewEntryDialog(workspaceRoot(), false) },
				{ id: "m-open", label: "Open File...", shortcut: "Ctrl+O", action: () => void pickAndOpenFiles() },
				{ id: "m-folder", label: "Open Workspace Folder...", action: () => void pickWorkspaceFolder() },
				{ id: "m-close-folder", label: "Close Workspace Folder", action: () => void closeWorkspaceFolder() },
				{ separator: true },
				{ id: "m-save", label: "Save", shortcut: "Ctrl+S", action: () => void saveActiveFile() },
				{ id: "m-save-all", label: "Save All", shortcut: "Ctrl+Shift+S", action: () => void saveAllDirty() },
				{ id: "m-close", label: "Close Tab", shortcut: "Ctrl+W", action: () => activePath() && void closeTab(activePath()!) },
				{ separator: true },
				{ id: "m-exit", label: "Exit Longwang", action: () => void hostRpc.windowClose() },
			],
		},
		{
			id: "edit",
			label: "Edit",
			items: [
				{ id: "m-palette", label: "Unified Command Palette", shortcut: "Ctrl+K", action: () => void openUnifiedPalette(">") },
				{ id: "m-quick-open", label: "Quick Open File", shortcut: "Ctrl+P", action: () => void openUnifiedPalette("") },
				{ id: "m-goto", label: "Go to Line...", shortcut: "Ctrl+G", action: openGoToLineModal },
				{ id: "m-search", label: "C++23 Search in Files", shortcut: "Ctrl+Shift+F", action: () => { setShowSidebar(true); setSidebarTab("search"); } },
				{ separator: true },
				{ id: "m-wrap", label: `${wordWrap() ? "Disable" : "Enable"} Word Wrap`, shortcut: "Alt+Z", action: () => setWordWrap((w) => !w) },
				{ id: "m-zoom-in", label: "Zoom In", shortcut: "Ctrl+=", action: () => setFontSize((s) => Math.min(22, s + 1)) },
				{ id: "m-zoom-out", label: "Zoom Out", shortcut: "Ctrl+-", action: () => setFontSize((s) => Math.max(10, s - 1)) },
			],
		},
		{
			id: "forge",
			label: "Forge (C++)",
			items: [
				{ id: "m-build", label: "Build CMake Project", shortcut: "Ctrl+Shift+B", action: () => void handleCppBuild("Release") },
				{ id: "m-clean", label: "Clean Build", action: () => void handleCppClean() },
				{ id: "m-ctest", label: "Run CTest Suite", action: () => void handleCppTest() },
				{ id: "m-run", label: "Compile & Run Active File", shortcut: "F5", action: () => void handleCppRunSingle() },
				{ separator: true },
				{ id: "m-fmt", label: "Format with clang-format", shortcut: "Shift+Alt+F", action: () => void handleCppFormat() },
				{ id: "m-companion", label: "Switch Header / Source", shortcut: "Alt+O", action: () => void handleCppSwitchCompanion() },
				{ id: "m-create-companion", label: "Create Companion Header / Source", action: () => void handleCppCreateCompanion() },
				{ id: "m-symbols", label: "File Symbol Outline (@)", shortcut: "Ctrl+Shift+O", action: () => void openUnifiedPalette("@") },
				{ id: "m-scaffold", label: "Init C++23 CMake Project", action: () => void handleCppScaffold("dragon_app") },
			],
		},
		{
			id: "palace",
			label: "Palace",
			items: [
				{ id: "m-themes", label: "Theme Studio (.lwtheme)...", shortcut: "Ctrl+,", action: () => setThemeModalOpen(true) },
				{ id: "m-still", label: "Still Backdrop / Next Still", action: handleStillButtonClick },
				{ id: "m-video", label: "Video Backdrop / Next Video", action: handleVideoButtonClick },
				{ id: "m-realm-bar", label: "Toggle Backdrop Controls", action: () => setShowRealmBar((v) => !v) },
				{ separator: true },
				{ id: "m-sidebar", label: "Toggle Sidebar", shortcut: "Ctrl+B", action: () => setShowSidebar((v) => !v) },
				{ id: "m-term", label: "Toggle ConPTY Terminal", shortcut: "Ctrl+`", action: () => setShowTerminal((v) => !v) },
			],
		},
		{
			id: "tools",
			label: "Tools",
			items: [
				{ id: "m-ai-chat", label: "Oracle BYOK AI Chat", shortcut: "Ctrl+Shift+I", action: () => { setShowSidebar(true); setSidebarTab("ai"); } },
				{ id: "m-acp-chat", label: "Antigravity ACP Agent", shortcut: "Ctrl+Shift+A", action: () => { setShowSidebar(true); setSidebarTab("antigravity"); } },
				{ id: "m-ai-vault", label: "AI Vault Credentials...", action: () => setAiVaultModalOpen(true) },
				{ separator: true },
				{ id: "m-ext", label: "Extension Manager (.lwext / .dll)...", shortcut: "Ctrl+Shift+X", action: () => setExtModalOpen(true) },
				{ id: "m-wren", label: "Wren Oracles Studio", action: () => { setShowSidebar(true); setSidebarTab("wren"); } },
				{ id: "m-crdt", label: "Night-Pearl CRDT Inspector", action: () => { setShowSidebar(true); setSidebarTab("crdt"); } },
			],
		},
		{
			id: "help",
			label: "Help",
			items: [
				{ id: "m-docs", label: "Documentation & Search Guide...", action: () => setDocsModalOpen(true) },
				{ id: "m-keys", label: "Keyboard Shortcuts...", action: () => setShortcutsModalOpen(true) },
				{ separator: true },
				{ id: "m-updates", label: "Check for Updates...", action: () => setUpdaterModalOpen(true) },
				{ id: "m-about", label: "About Longwang (龍王)...", action: () => setAboutModalOpen(true) },
			],
		},
	]);

	onMount(async () => {
		wireDialogLightDismiss(newEntryDialogEl, () => {});
		wireDialogLightDismiss(goToLineDialogEl, () => {});

		const unsubDiag = onLspDiagnostics((payload) => {
			setDiagnosticsMap((prev) => ({
				...prev,
				[payload.filePath]: payload.diagnostics,
			}));
		});
		const unsubUpdate = onUpdateAvailable((res) => {
			setUpdateResult(res);
			if (res.updateAvailable) {
				setUpdaterModalOpen(true);
				showToast(`Update available: ${res.latestTag}`);
			}
		});

		const unsubDbg = onDbgState((st) => {
			setDebugState(st);
			if (st.paused && st.currentFile && st.currentLine) {
				setJumpTarget({ line: st.currentLine, col: 1, nonce: Date.now() });
			}
		});

		const unsubExternal = onExternalFileUpdated(({ filePath, content }) => {
			const normTarget = filePath.replace(/\\/g, "/").toLowerCase();
			setTabs((prev) =>
				prev.map((tab) => {
					if (tab.path.replace(/\\/g, "/").toLowerCase() !== normTarget) return tab;
					loro.initDocument(tab.path, content);
					return {
						...tab,
						text: content,
						savedText: content,
						dirty: false,
						externalVersion: tab.externalVersion + 1,
					};
				}),
			);
			const listedRoot = workspaceRoot();
			if (listedRoot) {
				void hostRpc.listWorkspaceFiles({ root: listedRoot }).then((res) => {
					setWorkspaceFiles(res.files);
				});
			}
		});

		const unsubAi = onAiStream((ev) => {
			const isAcp = ev.source === "acp";
			if (ev.type === "text-delta") {
				if (isAcp) setAcpStreamingText((s) => s + ev.text);
				else setAiStreamingText((s) => s + ev.text);
			} else if (ev.type === "reasoning-delta") {
				if (isAcp) setAcpStreamingReasoning((s) => s + ev.text);
				else setAiStreamingReasoning((s) => s + ev.text);
			} else if (ev.type === "tool-update") {
				const setter = isAcp ? setAcpLiveToolCalls : setAiLiveToolCalls;
				setter((prev) => {
					const idx = prev.findIndex((t) => t.id === ev.toolCall.id);
					if (idx === -1) return [...prev, ev.toolCall];
					const next = prev.slice();
					next[idx] = ev.toolCall;
					return next;
				});
			} else if (ev.type === "approval-request") {
				setAiPendingApprovals((prev) => [...prev, ev.approval]);
			} else if (ev.type === "done") {
				setAiPendingApprovals((prev) =>
					prev.filter((a) => !(a.source === ev.source && a.threadId === ev.threadId)),
				);
				if (isAcp) {
					setAcpStreaming(false);
					setAcpStreamingText("");
					setAcpStreamingReasoning("");
					setAcpLiveToolCalls([]);
					if (ev.threadId === activeAcpThreadId()) {
						setAcpMessages((prev) => [...prev, ev.message]);
					}
				} else {
					setAiStreaming(false);
					setAiStreamingText("");
					setAiStreamingReasoning("");
					setAiLiveToolCalls([]);
					if (ev.threadId === activeAiThreadId()) {
						setAiMessages((prev) => [...prev, ev.message]);
					}
				}
				void hostRpc.aiListThreads({ workspaceRoot: workspaceRoot() }).then((r) => {
					setAiThreads(r.threads);
				});
			}
		});

		const onGlobalKey = (e: KeyboardEvent) => {
			// When focused inside @xterm/xterm ConPTY TUI (ir pmon, ir nettop, ir edit, vim, etc.),
			// let the TUI receive all keys (Ctrl+S, Ctrl+Q, Esc, arrows, F1-F12) except Ctrl+` hide toggle.
			const inTerminal = !!(e.target as HTMLElement | null)?.closest(".lw-xterm-container");
			if (inTerminal) {
				if (e.ctrlKey && e.key === "`") {
					e.preventDefault();
					setShowTerminal((v) => !v);
				}
				return;
			}
			const key = e.key.toLowerCase();
			if (e.key === "F1") {
				e.preventDefault();
				void openUnifiedPalette(">");
			} else if (e.shiftKey && e.key === "F5") {
				e.preventDefault();
				void handleStartDebug();
			} else if (e.ctrlKey && e.key === "F5") {
				e.preventDefault();
				void handleRunPolyglot();
			} else if (e.key === "F5") {
				e.preventDefault();
				void handleCppRunSingle();
			} else if (e.ctrlKey && e.shiftKey && key === "g") {
				e.preventDefault();
				setShowSidebar(true);
				setSidebarTab("git");
				void refreshGitSummary();
			} else if (e.altKey && key === "m") {
				e.preventDefault();
				setMinimapPref((v) => !v);
			} else if (e.altKey && key === "d") {
				e.preventDefault();
				setDiffModalOpen(true);
			} else if (e.ctrlKey && e.key === "Tab") {
				e.preventDefault();
				cycleTab(e.shiftKey ? -1 : 1);
			} else if (e.ctrlKey && e.shiftKey && key === "s") {
				e.preventDefault();
				void saveAllDirty();
			} else if (e.ctrlKey && key === "s") {
				e.preventDefault();
				void saveActiveFile();
			} else if (e.ctrlKey && e.shiftKey && key === "p") {
				e.preventDefault();
				void openUnifiedPalette(">");
			} else if (e.ctrlKey && e.shiftKey && key === "o") {
				e.preventDefault();
				void openUnifiedPalette("@");
			} else if (e.ctrlKey && e.shiftKey && key === "x") {
				e.preventDefault();
				setExtModalOpen(true);
			} else if (e.ctrlKey && e.shiftKey && key === "i") {
				e.preventDefault();
				setShowSidebar(true);
				setSidebarTab("ai");
			} else if (e.ctrlKey && e.shiftKey && key === "a") {
				e.preventDefault();
				setShowSidebar(true);
				setSidebarTab("antigravity");
			} else if (e.ctrlKey && e.shiftKey && key === "f") {
				e.preventDefault();
				setShowSidebar(true);
				setSidebarTab("search");
			} else if (e.ctrlKey && e.shiftKey && key === "b") {
				e.preventDefault();
				void handleCppBuild("Release");
			} else if (e.ctrlKey && key === "p") {
				e.preventDefault();
				void openUnifiedPalette("");
			} else if (e.ctrlKey && key === "k") {
				e.preventDefault();
				void openUnifiedPalette(">");
			} else if (e.ctrlKey && key === "g") {
				e.preventDefault();
				openGoToLineModal();
			} else if (e.ctrlKey && key === "n") {
				e.preventDefault();
				openNewEntryDialog(workspaceRoot(), false);
			} else if (e.ctrlKey && key === "o") {
				e.preventDefault();
				void pickAndOpenFiles();
			} else if (e.ctrlKey && key === "w") {
				e.preventDefault();
				const cur = activePath();
				if (cur) void closeTab(cur);
			} else if (e.ctrlKey && key === "b") {
				e.preventDefault();
				setShowSidebar((v) => !v);
			} else if (e.ctrlKey && key === ",") {
				e.preventDefault();
				setThemeModalOpen(true);
			} else if (e.ctrlKey && e.key === "`") {
				e.preventDefault();
				setShowTerminal((v) => !v);
			} else if (e.altKey && key === "o") {
				e.preventDefault();
				void handleCppSwitchCompanion();
			} else if (e.altKey && key === "z") {
				e.preventDefault();
				setWordWrap((w) => !w);
			} else if (e.shiftKey && e.altKey && key === "f") {
				e.preventDefault();
				void handleCppFormat();
			} else if (e.ctrlKey && (e.key === "=" || e.key === "+")) {
				e.preventDefault();
				setFontSize((s) => Math.min(22, s + 1));
			} else if (e.ctrlKey && e.key === "-") {
				e.preventDefault();
				setFontSize((s) => Math.max(10, s - 1));
			}
		};
		window.addEventListener("keydown", onGlobalKey);
		onCleanup(() => {
			unsubDiag();
			unsubUpdate();
			unsubDbg();
			unsubExternal();
			unsubAi();
			window.removeEventListener("keydown", onGlobalKey);
		});

		const startup = await hostRpc.getStartupState();
		setCoreVersion(startup.coreVersion);
		setWorkspaceRoot(startup.workspaceRoot);
		setRecentWorkspaces(startup.recentWorkspaces);
		setWrenPresets(startup.wrenPresets);

		const [themeRes, extRes, vaultRes, threadsRes, acpStatusRes] = await Promise.all([
			hostRpc.themeList({ rootPath: startup.workspaceRoot }),
			hostRpc.extList({ rootPath: startup.workspaceRoot }),
			hostRpc.aiGetCatalogAndVault(),
			hostRpc.aiListThreads({ workspaceRoot: startup.workspaceRoot }),
			hostRpc.acpGetStatus({}),
		]);
		setAiCatalog(vaultRes.catalog);
		setAiCredentials(vaultRes.credentials);
		setAiThreads(threadsRes.threads);
		setAcpBinaryStatus(acpStatusRes);

		setThemes(themeRes.themes);
		setActiveThemeId(themeRes.activeThemeId);
		setThemesDir(themeRes.themesDir);
		const initialTheme =
			themeRes.themes.find((t) => t.id === themeRes.activeThemeId) ??
			themeRes.themes[0];
		if (initialTheme) {
			applyThemeToDocument(initialTheme);
			if (initialTheme.backdropOpacity !== undefined) {
				setBackdropOpacity(initialTheme.backdropOpacity);
			}
		}

		applyExtPayload(extRes);

		if (startup.workspaceRoot) {
			await refreshCppInfo(startup.workspaceRoot);
			void refreshGitSummary(startup.workspaceRoot);
			const listed = await hostRpc.listWorkspaceFiles({
				root: startup.workspaceRoot,
			});
			setWorkspaceFiles(listed.files);
		}

		for (const f of startup.openFiles.slice(0, 8)) {
			await openFile(f);
		}
		if (startup.activeFile) {
			setActivePath(startup.activeFile);
		}
	});

	return (
		<div class="h-screen w-screen relative overflow-hidden text-[var(--lw-text)]">
			{/* Still-by-default & Cyclical Video/Still Dragon Palace Backdrop */}
			<BackdropStage
				mode={backdropMode()}
				opacity={backdropOpacity()}
				cycleSeconds={40}
				paused={backdropPaused()}
				stillIndex={stillIndex()}
				videoIndex={videoIndex()}
				cycleIndex={cycleIndex()}
				onStatusChange={setBackdropStatus}
				onAutoAdvance={handleBackdropAutoAdvance}
			/>

			<div class="relative z-10 h-full w-full flex flex-col overflow-hidden">
				<TitleBar
					menus={appMenus()}
					ideMode={ideMode()}
					onSelectIdeMode={(mode) => {
						setIdeMode(mode);
						if (mode === "cpp-ide") {
							setShowSidebar(true);
							setSidebarTab("cpp");
						}
					}}
					backdropMode={backdropMode()}
					showRealmBar={showRealmBar()}
					showTerminal={showTerminal()}
					hasDirtyTab={!!activeTab()?.dirty}
					cppBuilding={cppBuilding()}
					showCppBuild={!!cppInfo()?.hasCMake || activeIsCpp()}
					maximized={maximized()}
					onStillClick={handleStillButtonClick}
					onVideoClick={handleVideoButtonClick}
					onToggleRealmBar={() => setShowRealmBar((v) => !v)}
					onOpenPalette={() => void openUnifiedPalette("")}
					onCppBuild={() => void handleCppBuild("Release")}
					onSave={() => void saveActiveFile()}
					onToggleTerminal={() => setShowTerminal((v) => !v)}
					onWinMinimize={() => void hostRpc.windowMinimize()}
					onWinToggleMaximize={() =>
						void hostRpc.windowToggleMaximize().then((r) => setMaximized(r.maximized))
					}
					onWinClose={() => void hostRpc.windowClose()}
				/>

				{/* Fine Backdrop Controls Strip */}
				<Show when={showRealmBar()}>
					<div class="px-3 py-1.5 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)] lw-glass flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
						<div class="flex items-center gap-2">
							<span class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
								Palace Backdrop
							</span>
							<span class="font-mono-code text-[11px] text-[var(--lw-text)]">
								{backdropStatus().currentTitle}
							</span>
						</div>
						<div class="flex items-center gap-2">
							<select
								aria-label="Backdrop Mode"
								value={backdropMode()}
								onChange={(e) =>
									setBackdropMode(e.currentTarget.value as BackdropMode)
								}
								class="px-2 py-0.5 text-xs rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
							>
								<option value="stills">Stills Mode</option>
								<option value="videos">Moving Videos Mode</option>
								<option value="cycle">Cycle All (Stills + Videos)</option>
								<option value="procedural">Procedural Crystal Palace</option>
							</select>
							<button
								type="button"
								aria-label={backdropPaused() ? "Resume Auto-Cycle" : "Pause Auto-Cycle"}
								onClick={() => setBackdropPaused((p) => !p)}
								class="p-1 rounded-[var(--lw-radius)] lw-btn-theme"
							>
								{backdropPaused() ? (
									<Play class="w-3.5 h-3.5" />
								) : (
									<Pause class="w-3.5 h-3.5" />
								)}
							</button>
							<label class="flex items-center gap-1.5 text-[11px] text-[var(--lw-muted)]">
								<span>Opacity ({Math.round(backdropOpacity() * 100)}%)</span>
								<input
									type="range"
									min="0.10"
									max="0.75"
									step="0.02"
									value={backdropOpacity()}
									onInput={(e) =>
										setBackdropOpacity(Number(e.currentTarget.value))
									}
									class="w-24"
								/>
							</label>
						</div>
					</div>
				</Show>

				{/* Main Workbench Body */}
				<div class="flex-1 flex min-h-0 overflow-hidden">
					<Show when={showSidebar()}>
						<Sidebar
							activeTab={sidebarTab()}
							onSelectTab={setSidebarTab}
							workspaceRoot={workspaceRoot()}
							activeFile={activePath()}
							activeIsCpp={activeIsCpp()}
							pieceStats={activeTab()?.stats ?? null}
							loroMeta={activeLoroMeta()}
							snapshots={snapshots()}
							wrenPresets={wrenPresets()}
							cppInfo={cppInfo()}
							cppOutline={cppOutline()}
							cppBuildResult={cppBuildResult()}
							cppBuilding={cppBuilding()}
							extensions={extensions()}
							extensionLogs={extensionLogs()}
							userExtDir={userExtDir()}
							extensionResolution={extensionResolution()}
							preferredCompilerId={preferredCompilerId()}
							cppStandard={cppStandard()}
							cppExtensionEnabled={cppLangEnabled()}
							gdbExtensionEnabled={gdbExtEnabled()}
							explorerExtensionEnabled={asmExtEnabled()}
							gitExtensionEnabled={gitExtEnabled()}
							debugState={debugState()}
							breakpoints={allBreakpointsList()}
							gitSummary={gitSummary()}
							themes={themes()}
							activeThemeId={activeThemeId()}
							themesDir={themesDir()}
							onOpenWorkspacePicker={() => void pickWorkspaceFolder()}
							onOpenFile={(p, l, c) => void openFile(p, l, c)}
							onCreateEntry={openNewEntryDialog}
							onDeleteEntry={async (targetPath) => {
								const res = await hostRpc.deleteEntry({ path: targetPath });
								if (res.ok) {
									if (tabs().some((t) => t.path === targetPath)) {
										await closeTab(targetPath);
									}
									const root = workspaceRoot();
									setWorkspaceRoot("");
									setWorkspaceRoot(root);
									showToast(`Deleted ${targetPath.split(/[/\\]/).pop()}`);
								} else {
									showToast(res.error ?? "Delete failed");
								}
							}}
							onLoadDir={async (dirPath) => (await hostRpc.listDir({ dirPath })).entries}
							onSearchWorkspace={(query, caseSensitive, useRegex) =>
								hostRpc.searchWorkspace({
									root: workspaceRoot(),
									query,
									caseSensitive,
									useRegex,
								})
							}
							onRunWren={async (script) => {
								const tab = activeTab();
								const res = await hostRpc.evalWren({
									script,
									bufferText: tab?.text ?? "",
								});
								if (res.ok && res.hasTransform && tab) {
									applyExternalTextToActive(res.transformedText);
								}
								return res;
							}}
							onSaveWrenPreset={async (name, script) => {
								const id =
									`user-${name
										.toLowerCase()
										.replace(/[^a-z0-9]+/g, "-")
										.replace(/^-|-$/g, "") || Date.now()}`;
								const res = await hostRpc.saveWrenPreset({
									id,
									name,
									description: "User-saved Wren Oracle script",
									script,
								});
								if (res.ok) {
									setWrenPresets(res.presets);
									showToast(`Saved Wren preset "${name}"`);
								}
							}}
							onCreateSnapshot={async (label) => {
								const tab = activeTab();
								if (!tab) return;
								const snapshotBase64 = loro.exportSnapshotBase64(tab.path);
								const res = await hostRpc.saveCrdtSnapshot({
									filePath: tab.path,
									label,
									snapshotBase64,
								});
								setSnapshots(res.snapshots);
								showToast(`Loro pearl "${label}" saved`);
							}}
							onRestoreSnapshot={(snap) => {
								const tab = activeTab();
								if (!tab) return;
								const restored = loro.restoreFromSnapshotBase64(
									tab.path,
									snap.snapshotBase64,
								);
								setLoroTick((n) => n + 1);
								applyExternalTextToActive(restored.text);
								showToast(`Restored "${snap.label}"`);
							}}
							onSelectCompiler={(compilerId) => {
								setPreferredCompilerId(compilerId);
								void refreshCppInfo();
							}}
							onSelectCppStandard={(std) => setCppStandard(std)}
							onCppBuild={handleCppBuild}
							onCppClean={handleCppClean}
							onCppTest={handleCppTest}
							onCppRunSingle={handleCppRunSingle}
							onCppFormat={handleCppFormat}
							onCppSwitchCompanion={handleCppSwitchCompanion}
							onCppCreateCompanion={handleCppCreateCompanion}
							onCppScaffold={handleCppScaffold}
							onWriteClangFormat={async (style) => {
								await hostRpc.cppWriteClangFormat({
									rootPath: workspaceRoot(),
									style,
								});
								await refreshCppInfo();
								showToast("Generated .clang-format");
							}}
							onSearchCppSymbol={async (symbol) =>
								(
									await hostRpc.cppFindSymbol({
										rootPath: workspaceRoot(),
										symbolName: symbol,
									})
								).locations
							}
							onRunExecutableInPty={handleRunExeInPty}
							onStartDebug={handleStartDebug}
							onDebugAction={handleDebugAction}
							onDebugEval={async (expr) => (await hostRpc.dbgEval({ expr })).value}
							onRemoveBreakpoint={(fp, ln) => toggleBreakpoint(fp, ln)}
							onExploreCpp={handleExploreCpp}
							onRefreshGit={() => refreshGitSummary()}
							onStageGit={async (relPath) => {
								const res = await hostRpc.gitStage({ rootPath: workspaceRoot(), relPath });
								if (!res.ok) showToast(res.error ?? "git add failed");
								await refreshGitSummary();
							}}
							onUnstageGit={async (relPath) => {
								const res = await hostRpc.gitUnstage({ rootPath: workspaceRoot(), relPath });
								if (!res.ok) showToast(res.error ?? "git unstage failed");
								await refreshGitSummary();
							}}
							onCommitGit={async (message) => {
								const res = await hostRpc.gitCommit({ rootPath: workspaceRoot(), message });
								showToast(res.ok ? "Git commit created" : res.output);
								await refreshGitSummary();
							}}
							onDiffGitFile={(absPath) => {
								void openFile(absPath).then(() => setDiffModalOpen(true));
							}}
							onOpenExtensionManager={() => setExtModalOpen(true)}
							onToggleExtension={async (id, enabled) => {
								const res = await hostRpc.extToggle({ id, enabled });
								applyExtPayload(res);
							}}
							onSetExtensionStrategy={async (strategy) => {
								const res = await hostRpc.extSetStrategy({ strategy });
								applyExtPayload(res);
								showToast(`Conflict strategy: ${strategy}`);
							}}
							onPinExtensionConflict={async (conflictKey, winnerId) => {
								const res = await hostRpc.extPinConflict({
									conflictKey,
									winnerId,
								});
								applyExtPayload(res);
								showToast(
									winnerId
										? `Pinned ${winnerId} for ${conflictKey}`
										: `Reset pin for ${conflictKey}`,
								);
							}}
							onSetExtensionLicense={async (id, entitled, tier) => {
								const res = await hostRpc.extSetLicense({ id, entitled, tier });
								applyExtPayload(res);
								showToast(
									entitled
										? `Activated license for ${id}`
										: `Locked ${id} (${tier ?? "pro"} gate)`,
								);
							}}
							onRunExtension={async (id) => {
								const res = await hostRpc.extRun({
									id,
									bufferText: activeTab()?.text ?? "",
								});
								if (res.ok && res.transformedText) {
									applyExternalTextToActive(res.transformedText);
								}
								const refreshed = await hostRpc.extList({});
								applyExtPayload(refreshed);
								return res;
							}}
							onCreateSampleExtension={async (name) => {
								const res = await hostRpc.extCreateSample({ name });
								applyExtPayload(res);
								showToast("Created .lwext pack");
							}}
							onRescanExtensions={async () => {
								const res = await hostRpc.extList({ rootPath: workspaceRoot() });
								applyExtPayload(res);
							}}
							onSelectTheme={selectTheme}
							onPreviewTheme={handlePreviewTheme}
							onSaveCustomTheme={async (theme) => {
								const res = await hostRpc.themeSaveCustom({
									theme,
									rootPath: workspaceRoot(),
								});
								setPreviewTheme(null);
								setThemes(res.themes);
								setActiveThemeId(res.activeThemeId);
								showToast(`Saved .lwtheme: ${theme.name}`);
							}}
							onImportTheme={async () => {
								const res = await hostRpc.themeImportPicker({
									rootPath: workspaceRoot(),
								});
								setThemes(res.themes);
								setActiveThemeId(res.activeThemeId);
								const chosen = res.themes.find((t) => t.id === res.activeThemeId);
								if (res.ok && chosen) {
									applyThemeToDocument(chosen);
									showToast(`Imported .lwtheme: ${chosen.name}`);
								} else if (res.error) {
									showToast(res.error);
								}
							}}
							aiExtensionEnabled={aiExtEnabled()}
							acpExtensionEnabled={acpExtEnabled()}
							aiCatalog={aiCatalog()}
							aiCredentials={aiCredentials()}
							aiThreads={aiThreads()}
							activeAiThreadId={activeAiThreadId()}
							activeAcpThreadId={activeAcpThreadId()}
							aiMessages={aiMessages()}
							acpMessages={acpMessages()}
							aiStreaming={aiStreaming()}
							acpStreaming={acpStreaming()}
							aiStreamingText={aiStreamingText()}
							acpStreamingText={acpStreamingText()}
							aiStreamingReasoning={aiStreamingReasoning()}
							acpStreamingReasoning={acpStreamingReasoning()}
							aiLiveToolCalls={aiLiveToolCalls()}
							acpLiveToolCalls={acpLiveToolCalls()}
							aiPendingApprovals={aiPendingApprovals()}
							acpBinaryStatus={acpBinaryStatus()}
							onSelectAiThread={(tid) => {
								setActiveAiThreadId(tid);
								void hostRpc.aiGetMessages({ threadId: tid }).then((r) => {
									setAiMessages(r.messages);
								});
							}}
							onNewAiThread={() => {
								setActiveAiThreadId(crypto.randomUUID());
								setAiMessages([]);
							}}
							onSelectAcpThread={(tid) => {
								setActiveAcpThreadId(tid);
								void hostRpc.aiGetMessages({ threadId: tid }).then((r) => {
									setAcpMessages(r.messages);
								});
							}}
							onNewAcpThread={() => {
								setActiveAcpThreadId(crypto.randomUUID());
								setAcpMessages([]);
							}}
							onDeleteAiThread={(tid) => {
								void hostRpc.aiDeleteThread({ threadId: tid }).then(() => {
									setAiThreads((prev) => prev.filter((t) => t.id !== tid));
									if (tid === activeAiThreadId()) {
										setActiveAiThreadId(crypto.randomUUID());
										setAiMessages([]);
									}
									if (tid === activeAcpThreadId()) {
										setActiveAcpThreadId(crypto.randomUUID());
										setAcpMessages([]);
									}
								});
							}}
							onOpenAiVault={() => setAiVaultModalOpen(true)}
							onFetchAiModels={(providerId) =>
								hostRpc.aiTestConnection({ providerId }).then(async (res) => {
									if (res.ok) {
										const fresh = await hostRpc.aiGetCatalogAndVault();
										setAiCredentials(fresh.credentials);
									}
									return res;
								})
							}
							onSendAi={async ({ providerId, modelId, mode, prompt }) => {
								const tid = activeAiThreadId();
								setAiMessages((prev) => [
									...prev,
									{
										id: crypto.randomUUID(),
										role: "user",
										content: prompt,
										providerId,
										model: modelId,
										createdAt: new Date().toISOString(),
									},
								]);
								setAiStreaming(true);
								setAiStreamingText("");
								setAiStreamingReasoning("");
								setAiLiveToolCalls([]);
								try {
									await hostRpc.aiSendMessage({
										threadId: tid,
										providerId,
										modelId,
										mode,
										workspaceRoot: workspaceRoot(),
										prompt,
										activeFilePath: activePath(),
									});
								} catch (err) {
									setAiStreaming(false);
									showToast(err instanceof Error ? err.message : String(err));
								}
							}}
							onAbortAi={() => void hostRpc.aiAbortRun({ threadId: activeAiThreadId() })}
							onSendAcp={async ({ mode, prompt }) => {
								const tid = activeAcpThreadId();
								setAcpMessages((prev) => [
									...prev,
									{
										id: crypto.randomUUID(),
										role: "user",
										content: prompt,
										providerId: "antigravity",
										model: "antigravity-acp",
										createdAt: new Date().toISOString(),
									},
								]);
								setAcpStreaming(true);
								setAcpStreamingText("");
								setAcpStreamingReasoning("");
								setAcpLiveToolCalls([]);
								try {
									await hostRpc.acpSendPrompt({
										threadId: tid,
										mode,
										workspaceRoot: workspaceRoot(),
										prompt,
										activeFilePath: activePath(),
									});
								} catch (err) {
									setAcpStreaming(false);
									showToast(err instanceof Error ? err.message : String(err));
								}
							}}
							onAbortAcp={() => void hostRpc.acpAbortRun({ threadId: activeAcpThreadId() })}
							onApproveAgentTool={(source, approvalId, approved) => {
								setAiPendingApprovals((prev) =>
									prev.filter((a) => a.approvalId !== approvalId),
								);
								void hostRpc.aiResolveApproval({ source, approvalId, approved });
							}}
							onRefreshAcpBinary={async () => {
								setAcpBinaryStatus(await hostRpc.acpGetStatus({}));
							}}
							onPickAcpBinary={async () => {
								setAcpBinaryStatus(await hostRpc.acpPickExecutable());
							}}
							onLaunchAcpLogin={() => hostRpc.acpLaunchLogin()}
							onInsertAiCode={(code) => {
								const tab = activeTab();
								if (!tab) {
									void navigator.clipboard?.writeText(code);
									showToast("No active tab — copied code snippet instead");
									return;
								}
								applyExternalTextToActive(
									tab.text ? `${tab.text.replace(/\s*$/, "")}\n\n${code}` : code,
								);
								showToast(`Inserted snippet into ${tab.name}`);
							}}
						/>
					</Show>

					{/* Center Editor + Bottom Terminal Column */}
					<div class="flex-1 flex flex-col min-w-0 min-h-0">
						{/* Tab Bar + Contextual C/C++ IDE Ribbon */}
						<div class="h-9 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)] lw-glass flex items-center justify-between shrink-0">
							<div class="flex items-center h-full overflow-x-auto lw-scroll min-w-0">
								<For each={tabs()}>
									{(tab) => {
										const isActive = () => tab.path === activePath();
										return (
											<div
												class={`group h-full flex items-center gap-2 px-3 border-r border-[var(--lw-border)] text-xs cursor-pointer select-none shrink-0 transition-colors ${
													isActive()
														? "bg-[var(--lw-bg-void)] text-[var(--lw-jade)] border-t-2 border-t-[var(--lw-amber)] shadow-[inset_0_2px_10px_var(--lw-accent-glow)]"
														: "text-[var(--lw-muted)] hover:text-[var(--lw-text)] hover:bg-[var(--lw-bg-elevated)]"
												}`}
												onClick={() => void openFile(tab.path)}
											>
												<FileCode2
													class={`w-3.5 h-3.5 shrink-0 ${
														isCppFile(tab.path) ? "text-[var(--lw-amber)]" : ""
													}`}
												/>
												<span class="font-mono-code">{tab.name}</span>
												<Show when={tab.dirty}>
													<span
														class="w-2 h-2 rounded-full bg-[var(--lw-cinnabar)]"
														title="Unsaved changes"
													/>
												</Show>
												<button
													type="button"
													aria-label={`Close ${tab.name}`}
													onClick={(e) => {
														e.stopPropagation();
														void closeTab(tab.path);
													}}
													class="p-0.5 rounded opacity-60 group-hover:opacity-100 hover:bg-[var(--lw-bg-elevated)]"
												>
													<X class="w-3 h-3" />
												</button>
											</div>
										);
									}}
								</For>
							</div>

							<div class="flex items-center gap-1 px-2 border-l border-[var(--lw-border)] shrink-0">
								<Show when={minimapExtEnabled()}>
									<button
										type="button"
										title="Toggle Jade Scroll Minimap (Alt+M)"
										onClick={() => setMinimapPref((v) => !v)}
										class={`p-1 rounded-[calc(var(--lw-radius)-2px)] text-[11px] ${
											minimapPref()
												? "text-[var(--lw-jade)] bg-[var(--lw-btn-hover)]"
												: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
										}`}
									>
										<Layers class="w-3.5 h-3.5" />
									</button>
								</Show>
								<Show when={diffExtEnabled() && activeTab()}>
									<button
										type="button"
										title="Mirror Tide Side-by-Side Diff (Alt+D)"
										onClick={() => setDiffModalOpen(true)}
										class="p-1 rounded-[calc(var(--lw-radius)-2px)] text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
									>
										<GitCompare class="w-3.5 h-3.5" />
									</button>
								</Show>
								<Show when={runnerExtEnabled() && activeTab()}>
									<button
										type="button"
										title="Run Active File via Polyglot Engine (Ctrl+F5)"
										disabled={polyglotRunning()}
										onClick={() => void handleRunPolyglot()}
										class="px-1.5 py-0.5 rounded-[calc(var(--lw-radius)-2px)] lw-btn-theme text-[11px] text-[var(--lw-jade)] flex items-center gap-1"
									>
										<Zap class="w-3 h-3" />
										<span>Exec</span>
									</button>
								</Show>
								<button
									type="button"
									title="Toggle Word Wrap (Alt+Z)"
									onClick={() => setWordWrap((w) => !w)}
									class={`p-1 rounded-[calc(var(--lw-radius)-2px)] text-[11px] ${
										wordWrap()
											? "text-[var(--lw-jade)] bg-[var(--lw-btn-hover)]"
											: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
									}`}
								>
									<WrapText class="w-3.5 h-3.5" />
								</button>

								<Show when={activeIsCpp()}>
									<button
										type="button"
										title="Switch Header/Source (Alt+O)"
										onClick={() => void handleCppSwitchCompanion()}
										class="px-1.5 py-0.5 rounded-[calc(var(--lw-radius)-2px)] lw-btn-theme text-[11px] flex items-center gap-1"
									>
										<ArrowLeftRight class="w-3 h-3" />
										<span>H/CPP</span>
									</button>
									<button
										type="button"
										title="clang-format (Shift+Alt+F)"
										onClick={() => void handleCppFormat()}
										class="px-1.5 py-0.5 rounded-[calc(var(--lw-radius)-2px)] lw-btn-theme text-[11px] text-[var(--lw-jade)] flex items-center gap-1"
									>
										<Wand2 class="w-3 h-3" />
										<span>Fmt</span>
									</button>
									<button
										type="button"
										title="Compile & Run Current C/C++ File (F5)"
										disabled={cppBuilding()}
										onClick={() => void handleCppRunSingle()}
										class="px-1.5 py-0.5 rounded-[calc(var(--lw-radius)-2px)] lw-btn-amber text-[11px] flex items-center gap-1"
									>
										<Play class="w-3 h-3" />
										<span>Run</span>
									</button>
									<Show when={gdbExtEnabled()}>
										<button
											type="button"
											title="Compile (-g) & Debug with GDB/MI (Shift+F5)"
											onClick={() => void handleStartDebug()}
											class="px-1.5 py-0.5 rounded-[calc(var(--lw-radius)-2px)] lw-btn-theme text-[11px] text-rose-400 flex items-center gap-1"
										>
											<Bug class="w-3 h-3" />
											<span>Debug</span>
										</button>
									</Show>
									<Show when={cppInfo()?.hasTests}>
										<button
											type="button"
											title="Run CTest"
											disabled={cppBuilding()}
											onClick={() => void handleCppTest()}
											class="px-1.5 py-0.5 rounded-[calc(var(--lw-radius)-2px)] lw-btn-theme text-[11px] text-[var(--lw-amber)] flex items-center gap-1"
										>
											<FlaskConical class="w-3 h-3" />
											<span>Test</span>
										</button>
									</Show>
								</Show>
							</div>
						</div>

						{/* Flashy Dragon Kiln C++23 Full IDE HUD Bar */}
						<Show when={ideMode() === "cpp-ide"}>
							<div class="px-3 py-1.5 lw-kiln-hud flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
								<div class="flex items-center gap-2">
									<span class="px-1.5 py-0.5 rounded bg-[var(--lw-amber)] text-[#140802] font-bold tracking-wider text-[10px]">
										DRAGON KILN PRO
									</span>
									<select
										aria-label="HUD C++ Compiler"
										value={preferredCompilerId() || cppInfo()?.toolchain.activeCompilerId || ""}
										onChange={(e) => {
											setPreferredCompilerId(e.currentTarget.value);
											void refreshCppInfo();
										}}
										class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
									>
										<For each={cppInfo()?.toolchain.compilers ?? []}>
											{(comp) => <option value={comp.id}>{comp.name}</option>}
										</For>
									</select>
									<select
										aria-label="HUD C++ Standard"
										value={cppStandard()}
										onChange={(e) =>
											setCppStandard(
												e.currentTarget.value as "c++23" | "c++20" | "c++17",
											)
										}
										class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[var(--lw-jade)]"
									>
										<option value="c++23">C++23</option>
										<option value="c++20">C++20</option>
										<option value="c++17">C++17</option>
									</select>
									<Show when={activeStickyScope()}>
										{(sc) => (
											<span class="hidden md:inline font-mono-code text-[var(--lw-jade)]">
												in {sc().kind} {sc().name}
											</span>
										)}
									</Show>
								</div>
								<div class="flex items-center gap-1.5">
									<button
										type="button"
										disabled={cppBuilding()}
										onClick={() => void handleCppBuild("Debug")}
										class="px-2 py-0.5 rounded lw-btn-theme font-medium"
									>
										Build Debug
									</button>
									<button
										type="button"
										disabled={cppBuilding()}
										onClick={() => void handleCppRunSingle()}
										class="px-2 py-0.5 rounded lw-btn-amber font-semibold"
									>
										Run F5
									</button>
									<Show when={gdbExtEnabled()}>
										<button
											type="button"
											onClick={() => void handleStartDebug()}
											class="px-2 py-0.5 rounded border border-rose-500/50 bg-rose-500/15 text-rose-300 font-medium"
										>
											{debugState().active ? "Restart GDB" : "Debug Shift+F5"}
										</button>
									</Show>
									<button
										type="button"
										onClick={() => void handleCppCreateCompanion()}
										class="px-2 py-0.5 rounded lw-btn-theme"
									>
										+ H/CPP Pair
									</button>
								</div>
							</div>
						</Show>

						{/* Breadcrumbs Strip */}
						<Show when={activeBreadcrumbs().length > 0}>
							<div class="h-6 px-3 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)] lw-glass flex items-center gap-1 text-[11px] font-mono-code text-[var(--lw-muted)] overflow-x-auto lw-scroll shrink-0">
								<For each={activeBreadcrumbs()}>
									{(seg, idx) => (
										<>
											<Show when={idx() > 0}>
												<ChevronRight class="w-3 h-3 shrink-0 opacity-60" />
											</Show>
											<span
												class={
													idx() === activeBreadcrumbs().length - 1
														? "text-[var(--lw-text)] font-medium"
														: ""
												}
											>
												{seg}
											</span>
										</>
									)}
								</For>
								<Show when={activeIsCpp()}>
									<span class="ml-auto text-[10px] text-[var(--lw-amber)]">
										F12: Go to Definition · Alt+O: H/CPP · F5: Run
									</span>
								</Show>
							</div>
						</Show>

						{/* Editor Surface */}
						<main class="flex-1 min-h-0 relative overflow-hidden">
							<Show
								when={activeTab()}
								fallback={
									<div class="h-full w-full flex flex-col items-center justify-center p-8 text-center">
										<div class="p-7 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] lw-glass lw-corner-ornament shadow-2xl max-w-xl w-full flex flex-col items-center">
											<div class="w-16 h-16 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-2xl font-bold mb-4">
												龍王
											</div>
											<h2 class="text-xl font-bold tracking-tight mb-1">
												Longwang · East Sea Dragon Palace
											</h2>
											<p class="text-xs text-[var(--lw-muted)] mb-5 font-mono-code">
												{coreVersion()}
											</p>
											<div class="flex flex-wrap justify-center gap-2 mb-5">
												<button
													type="button"
													onClick={() => void openUnifiedPalette("")}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-jade)] text-[#041014] text-xs font-semibold flex items-center gap-1.5 shadow-[0_0_14px_var(--lw-accent-glow)]"
												>
													<Search class="w-3.5 h-3.5" />
													Command Palette (Ctrl+K)
												</button>
												<button
													type="button"
													onClick={() => { setShowSidebar(true); setSidebarTab("cpp"); }}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-amber text-xs flex items-center gap-1.5"
												>
													<Flame class="w-3.5 h-3.5" />
													Dragon Kiln C/C++ IDE
												</button>
												<button
													type="button"
													onClick={() => void pickWorkspaceFolder()}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
												>
													<FolderOpen class="w-3.5 h-3.5" />
													Open Folder
												</button>
												<button
													type="button"
													onClick={() => setThemeModalOpen(true)}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
												>
													<Palette class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
													Themes
												</button>
												<button
													type="button"
													onClick={() => setExtModalOpen(true)}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
												>
													<Blocks class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
													Extensions
												</button>
											</div>
											<Show when={recentWorkspaces().length > 0}>
												<div class="w-full text-left border border-[var(--lw-border)] rounded-[var(--lw-radius)] p-3 bg-[var(--lw-bg-void)]">
													<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold mb-2">
														Recent Realms (SQLite)
													</div>
													<div class="space-y-1">
														<For each={recentWorkspaces().slice(0, 5)}>
															{(ws) => (
																<button
																	type="button"
																	onClick={() => void switchWorkspace(ws)}
																	class="w-full text-left px-2 py-1 rounded text-xs font-mono-code truncate hover:bg-[var(--lw-bg-elevated)] hover:text-[var(--lw-jade)]"
																>
																	{ws}
																</button>
															)}
														</For>
													</div>
												</div>
											</Show>
										</div>
									</div>
								}
							>
								{(tab) => (
									<CodeMirrorPane
										filePath={tab().path}
										initialText={tab().text}
										externalVersion={tab().externalVersion}
										externalText={tab().text}
										diagnostics={diagnosticsMap()[tab().path] ?? []}
										activeTheme={activeTheme()}
										extensions={extensions()}
										resolvedSnippets={extensionResolution().resolvedSnippets}
										resolvedGrammars={extensionResolution().resolvedGrammars}
										minimapEnabled={minimapExtEnabled() && minimapPref()}
										breakpoints={breakpointsByFile()[tab().path] ?? []}
										debugLine={activeDebugLineForCurrentTab()}
										wordWrap={wordWrap()}
										fontSize={fontSize()}
										jumpToLine={jumpTarget()}
										onBufferChange={handleBufferChange}
										onCursorChange={(line, col, sel) =>
											setCursorPos({ line, col, sel })
										}
										onSaveRequest={() => void saveActiveFile()}
										onGoToDefinition={(sym) => void handleGoToDefinition(sym)}
										onToggleBreakpoint={(ln) => toggleBreakpoint(tab().path, ln)}
									/>
								)}
							</Show>

							<Show when={toastMsg()}>
								{(msg) => (
									<div class="absolute bottom-3 right-4 px-3 py-1.5 rounded-[var(--lw-radius)] border border-[var(--lw-amber)] bg-[var(--lw-menu-bg)] lw-glass text-xs font-mono-code text-[var(--lw-amber)] shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
										{msg()}
									</div>
								)}
							</Show>
						</main>

						<Show when={showTerminal()}>
							<TerminalPanel
								workspaceRoot={workspaceRoot()}
								diagnosticsMap={diagnosticsMap()}
								shells={toolchainReport()?.shells ?? []}
								selectedShellId={selectedShellId()}
								onSelectShell={(sid) => setSelectedShellId(sid)}
								activeTheme={activeTheme()}
								activeTab={bottomTab()}
								onTabChange={setBottomTab}
								runnerEnabled={runnerExtEnabled()}
								languageToolchains={toolchainReport()?.languageToolchains ?? []}
								polyglotRunResult={polyglotRunResult()}
								polyglotRunning={polyglotRunning()}
								onRunPolyglot={handleRunPolyglot}
								onJumpToDiagnostic={(fp, line, col) =>
									void openFile(fp, line, col)
								}
								onClose={() => setShowTerminal(false)}
							/>
						</Show>
					</div>
				</div>

				{/* Imperial Status Bar */}
				<footer class="h-6 px-3 border-t border-[var(--lw-border)] bg-[var(--lw-bg-panel)] lw-glass flex items-center justify-between text-[11px] font-mono-code text-[var(--lw-muted)] shrink-0">
					<div class="flex items-center gap-3 min-w-0">
						<span class="text-[var(--lw-amber)] font-semibold">LONGWANG 龍王</span>
						<Show when={gitExtEnabled() && gitSummary()?.isRepo}>
							<button
								type="button"
								onClick={() => {
									setShowSidebar(true);
									setSidebarTab("git");
									void refreshGitSummary();
								}}
								class="flex items-center gap-1 text-[var(--lw-jade)] hover:underline"
								title="Open East Sea Git SCM"
							>
								<GitBranch class="w-3 h-3" />
								<span>{gitSummary()?.branch}</span>
							</button>
						</Show>
						<Show when={activeLang()}>
							{(lang) => (
								<span
									class={
										lang().gatedOff
											? "text-[var(--lw-amber)] font-semibold"
											: "text-[var(--lw-text)]"
									}
								>
									{lang().label}
								</span>
							)}
						</Show>
						<span class="truncate">{lspStatus()}</span>
						<Show when={activeTab()}>
							{(t) => (
								<span class="hidden md:inline">
									PieceTable: {t().stats.pieces} spans · {t().stats.lines} lines
								</span>
							)}
						</Show>
					</div>
					<div class="flex items-center gap-3 shrink-0">
						<Show when={updateResult()?.updateAvailable}>
							<button
								type="button"
								onClick={() => setUpdaterModalOpen(true)}
								class="px-1.5 py-0.2 rounded bg-[color-mix(in_srgb,var(--lw-amber)_20%,transparent)] text-[var(--lw-amber)] border border-[var(--lw-amber)]/45 font-semibold"
							>
								Update {updateResult()?.latestTag}
							</button>
						</Show>
						<button
							type="button"
							onClick={() => setUpdaterModalOpen(true)}
							class="hover:text-[var(--lw-jade)]"
							title="Check for Updates"
						>
							v{updateResult()?.currentVersion ?? "0.2.0"}
						</button>
						<button
							type="button"
							onClick={() => setShortcutsModalOpen(true)}
							class="flex items-center gap-1 hover:text-[var(--lw-jade)]"
							title="View Keyboard Shortcuts"
						>
							<Keyboard class="w-3 h-3" />
							<span>Keys</span>
						</button>
						<button
							type="button"
							onClick={() => setExtModalOpen(true)}
							class="flex items-center gap-1 hover:text-[var(--lw-jade)]"
							title="Open Extension Manager Modal (Ctrl+Shift+X)"
						>
							<Blocks class="w-3 h-3" />
							<span>{extensions().filter((e) => e.enabled).length} ext</span>
						</button>
						<button
							type="button"
							onClick={() => setThemeModalOpen(true)}
							class="flex items-center gap-1 hover:text-[var(--lw-amber)]"
							title="Open Theme Studio Modal (Ctrl+,)"
						>
							<Palette class="w-3 h-3" />
							<span>{activeTheme()?.hanzi ?? "Theme"}</span>
						</button>
						<span>Loro: {activeLoroMeta().opCount} ops</span>
						<button
							type="button"
							onClick={openGoToLineModal}
							class="hover:text-[var(--lw-jade)]"
							title="Go to Line (Ctrl+G)"
						>
							Ln {cursorPos().line}, Col {cursorPos().col}
							{cursorPos().sel > 0 ? ` (${cursorPos().sel} sel)` : ""}
						</button>
					</div>
				</footer>
			</div>

			{/* Unified Command Palette */}
			<CommandPalette
				open={paletteOpen()}
				initialQuery={paletteInitialQuery()}
				files={workspaceFiles()}
				workspaceRoot={workspaceRoot()}
				commands={paletteCommands()}
				symbols={cppOutline()?.symbols ?? []}
				activeFile={activePath()}
				onOpenFile={(full, line) => void openFile(full, line)}
				onJumpLine={(line, col) =>
					setJumpTarget({ line, col, nonce: Date.now() })
				}
				onClose={() => setPaletteOpen(false)}
			/>

			{/* Separate UI-Consistent Modals for Extensions, Themes, & Shortcuts */}
			<ExtensionManagerModal
				open={extModalOpen()}
				extensions={extensions()}
				logs={extensionLogs()}
				userExtDir={userExtDir()}
				resolution={extensionResolution()}
				onToggle={async (id, enabled) => {
					const res = await hostRpc.extToggle({ id, enabled });
					applyExtPayload(res);
				}}
				onSetStrategy={async (strategy) => {
					const res = await hostRpc.extSetStrategy({ strategy });
					applyExtPayload(res);
					showToast(`Conflict strategy: ${strategy}`);
				}}
				onPinConflictWinner={async (conflictKey, winnerId) => {
					const res = await hostRpc.extPinConflict({ conflictKey, winnerId });
					applyExtPayload(res);
					showToast(
						winnerId
							? `Pinned ${winnerId} for ${conflictKey}`
							: `Reset pin for ${conflictKey}`,
					);
				}}
				onSetLicense={async (id, entitled, tier) => {
					const res = await hostRpc.extSetLicense({ id, entitled, tier });
					applyExtPayload(res);
					showToast(
						entitled
							? `Activated license for ${id}`
							: `Locked ${id} (${tier ?? "pro"} gate)`,
					);
				}}
				onRun={async (id) => {
					const res = await hostRpc.extRun({
						id,
						bufferText: activeTab()?.text ?? "",
					});
					if (res.ok && res.transformedText) {
						applyExternalTextToActive(res.transformedText);
					}
					const refreshed = await hostRpc.extList({});
					applyExtPayload(refreshed);
					return res;
				}}
				onCreateSample={async (name) => {
					const res = await hostRpc.extCreateSample({ name });
					applyExtPayload(res);
					showToast("Created .lwext pack");
				}}
				onRescan={async () => {
					const res = await hostRpc.extList({ rootPath: workspaceRoot() });
					applyExtPayload(res);
				}}
				onClose={() => setExtModalOpen(false)}
			/>

			<ThemeManagerModal
				open={themeModalOpen()}
				themes={themes()}
				activeThemeId={activeThemeId()}
				themesDir={themesDir()}
				onSelectTheme={selectTheme}
				onPreviewTheme={handlePreviewTheme}
				onSaveCustomTheme={async (theme) => {
					const res = await hostRpc.themeSaveCustom({
						theme,
						rootPath: workspaceRoot(),
					});
					setPreviewTheme(null);
					setThemes(res.themes);
					setActiveThemeId(res.activeThemeId);
					showToast(`Saved .lwtheme: ${theme.name}`);
				}}
				onImportTheme={async () => {
					const res = await hostRpc.themeImportPicker({
						rootPath: workspaceRoot(),
					});
					setThemes(res.themes);
					setActiveThemeId(res.activeThemeId);
					const chosen = res.themes.find((t) => t.id === res.activeThemeId);
					if (res.ok && chosen) {
						applyThemeToDocument(chosen);
						showToast(`Imported .lwtheme: ${chosen.name}`);
					} else if (res.error) {
						showToast(res.error);
					}
				}}
				onClose={() => {
					setPreviewTheme(null);
					const current = themes().find((t) => t.id === activeThemeId());
					if (current) applyThemeToDocument(current);
					setThemeModalOpen(false);
				}}
			/>

			<ShortcutsModal
				open={shortcutsModalOpen()}
				onClose={() => setShortcutsModalOpen(false)}
			/>

			<UpdaterModal
				open={updaterModalOpen()}
				initialResult={updateResult()}
				onResultUpdate={setUpdateResult}
				onClose={() => setUpdaterModalOpen(false)}
			/>

			<AboutModal
				open={aboutModalOpen()}
				version={updateResult()?.currentVersion ?? "0.2.0"}
				coreVersion={coreVersion()}
				onOpenDocs={() => setDocsModalOpen(true)}
				onClose={() => setAboutModalOpen(false)}
			/>

			<AiCredentialsModal
				open={aiVaultModalOpen()}
				catalog={aiCatalog()}
				credentials={aiCredentials()}
				onSaveCredential={async ({
					providerId,
					apiKey,
					customBaseUrl,
					defaultModel,
					discoveredModels,
				}) => {
					const res = await hostRpc.aiSaveCredential({
						providerId,
						apiKey,
						customBaseUrl,
						defaultModel,
						discoveredModels,
					});
					setAiCredentials(res.credentials);
				}}
				onTestConnection={(params) => hostRpc.aiTestConnection(params)}
				onClose={() => setAiVaultModalOpen(false)}
			/>

			<DocsModal
				open={docsModalOpen()}
				extensionResolution={extensionResolution()}
				toolchainReport={toolchainReport()}
				onOpenCommandPalette={() => void openUnifiedPalette(">")}
				onOpenExtensionManager={() => setExtModalOpen(true)}
				onClose={() => setDocsModalOpen(false)}
			/>

			<DiffMergeModal
				open={diffModalOpen()}
				filePath={activeTab()?.path ?? null}
				liveText={activeTab()?.text ?? ""}
				savedText={activeTab()?.savedText ?? ""}
				snapshots={snapshots()}
				activeTheme={activeTheme()}
				resolvedGrammars={extensionResolution().resolvedGrammars}
				onLoadGitHead={async (absPath) => {
					const root = workspaceRoot().replace(/\\/g, "/").replace(/\/$/, "");
					const norm = absPath.replace(/\\/g, "/");
					const rel = norm.startsWith(`${root}/`)
						? norm.slice(root.length + 1)
						: absPath;
					const res = await hostRpc.gitShowHead({
						rootPath: workspaceRoot(),
						relPath: rel,
					});
					return res.ok ? res.text : null;
				}}
				onLoadSnapshotText={(snap) =>
					loro.restoreFromSnapshotBase64(snap.filePath, snap.snapshotBase64).text
				}
				onClose={() => setDiffModalOpen(false)}
			/>

			{/* Native Top-Layer Modal for Creating a File / Folder */}
			<dialog
				ref={newEntryDialogEl}
				aria-labelledby="lw-new-entry-title"
				{...({ closedby: "any" } as any)}
				class="w-[420px] max-w-[90vw] mx-auto mt-[18vh] p-4 lw-corner-ornament"
			>
				<h1 id="lw-new-entry-title" class="text-sm font-semibold mb-2">
					{newEntryState()?.isDir ? "Create New Folder" : "Create New File"}
				</h1>
				<p class="text-[11px] font-mono-code text-[var(--lw-muted)] truncate mb-3">
					{newEntryState()?.parentDir}
				</p>
				<form onSubmit={confirmNewEntry} class="space-y-3">
					<input
						ref={newEntryInputEl}
						type="text"
						autofocus
						value={newEntryName()}
						onInput={(e) => setNewEntryName(e.currentTarget.value)}
						placeholder={newEntryState()?.isDir ? "folder-name" : "dragon.cpp"}
						class="w-full px-2.5 py-1.5 text-xs font-mono-code rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
					/>
					<div class="flex justify-end gap-2">
						<button
							type="button"
							onClick={() => newEntryDialogEl.close()}
							class="px-3 py-1 text-xs rounded-[var(--lw-radius)] lw-btn-theme"
						>
							Cancel
						</button>
						<button
							type="submit"
							class="px-3 py-1 text-xs rounded-[var(--lw-radius)] bg-[var(--lw-jade)] text-[#041014] font-semibold"
						>
							Create
						</button>
					</div>
				</form>
			</dialog>

			{/* Native Top-Layer Modal for Go to Line (Ctrl+G) */}
			<dialog
				ref={goToLineDialogEl}
				aria-labelledby="lw-goto-line-title"
				{...({ closedby: "any" } as any)}
				class="w-[340px] max-w-[90vw] mx-auto mt-[18vh] p-4 lw-corner-ornament"
			>
				<h1 id="lw-goto-line-title" class="text-sm font-semibold mb-2">
					Go to Line (:Column)
				</h1>
				<form onSubmit={confirmGoToLine} class="space-y-3">
					<input
						ref={goToLineInputEl}
						type="text"
						autofocus
						value={goToLineText()}
						onInput={(e) => setGoToLineText(e.currentTarget.value)}
						placeholder="e.g. 42 or 42:10"
						class="w-full px-2.5 py-1.5 text-xs font-mono-code rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
					/>
					<div class="flex justify-end gap-2">
						<button
							type="button"
							onClick={() => goToLineDialogEl.close()}
							class="px-3 py-1 text-xs rounded-[var(--lw-radius)] lw-btn-theme"
						>
							Cancel
						</button>
						<button
							type="submit"
							class="px-3 py-1 text-xs rounded-[var(--lw-radius)] bg-[var(--lw-jade)] text-[#041014] font-semibold"
						>
							Jump
						</button>
					</div>
				</form>
			</dialog>
		</div>
	);
}
