import {
	ArrowLeftRight,
	Blocks,
	Bot,
	Bug,
	Flame,
	FlaskConical,
	FolderOpen,
	GitBranch,
	GitCompare,
	Keyboard,
	Layers,
	MessageSquareCode,
	Palette,
	Pause,
	Play,
	Plus,
	Search,
	Wand2,
	WrapText,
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
	CppRunConfig,
	DebugSessionState,
	GitRepoSummary,
	PolyglotRunResult,
} from "../shared/ideTypes";
import type { CppSanitizerPreset } from "../shared/studioTypes";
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
	AiProviderId,
	AiProviderMeta,
	AiThreadSummary,
	AiToolCallRecord,
	AiWriteRecord,
	WorkspaceArchivedChat,
} from "../shared/aiTypes";
import AboutModal from "./components/AboutModal";
import AiCredentialsModal from "./components/AiCredentialsModal";
import BackdropStage, { type BackdropMode } from "./components/BackdropStage";
import CodeMirrorPane, {
	type IncrementalChange,
} from "./components/CodeMirrorPane";
import CommandPalette, { type PaletteCommand } from "./components/CommandPalette";
import EditorDiffCanvas, { type EditorDiffItem } from "./components/EditorDiffCanvas";
import MarkdownView from "./components/MarkdownView";
import DiffMergeModal from "./components/DiffMergeModal";
import DocsModal from "./components/DocsModal";
import EditorTabsBar from "./components/EditorTabsBar";
import ExtensionManagerModal from "./components/ExtensionManagerModal";
import LicenseBadge from "./components/LicenseBadge";
import LicenseModal from "./components/LicenseModal";
import ShortcutsModal from "./components/ShortcutsModal";
import Sidebar, { type SidebarTab } from "./components/Sidebar";
import SplashOverlay from "./components/SplashOverlay";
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
	onLicenseUpdated,
	onLspDiagnostics,
	onUpdateAvailable,
} from "./lib/rpcClient";
import { applyThemeToDocument } from "./lib/themeEngine";
import type { LicenseSnapshot } from "../shared/licenseTypes";
import type { UpdateCheckResult } from "../shared/updaterTypes";

interface TabDocument {
	path: string;
	name: string;
	text: string;
	savedText: string;
	dirty: boolean;
	pinned?: boolean;
	externalVersion: number;
	docVersion: number;
	stats: PieceTableStats;
}

interface NavHistoryEntry {
	path: string;
	line?: number;
	col?: number;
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
	const [navHistory, setNavHistory] = createSignal<NavHistoryEntry[]>([]);
	const [navCursor, setNavCursor] = createSignal(-1);
	const [sidebarTab, setSidebarTab] = createSignal<SidebarTab>("explorer");
	const [showSidebar, setShowSidebar] = createSignal(true);
	const [showTerminal, setShowTerminal] = createSignal(true);
	const [maximized, setMaximized] = createSignal(false);

	// Splash screen & backdrop runtime URL
	const [splashVisible, setSplashVisible] = createSignal(true);
	const [splashStage, setSplashStage] = createSignal("Awakening East Sea Core...");
	const [splashProgress, setSplashProgress] = createSignal(18);
	const [backdropBaseUrl, setBackdropBaseUrl] = createSignal("");

	// Editor ergonomics
	const [wordWrap, setWordWrap] = createSignal(false);
	const [fontSize, setFontSize] = createSignal(13.5);

	// Backdrop cycler state: Still by default
	const [backdropMode, setBackdropMode] = createSignal<BackdropMode>("stills");
	const [backdropOpacity, setBackdropOpacity] = createSignal(0.52);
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
	const [cppSanitizerPreset, setCppSanitizerPreset] =
		createSignal<CppSanitizerPreset>("none");
	const [selectedShellId, setSelectedShellId] = createSignal("");
	const [cppOutline, setCppOutline] = createSignal<CppOutlineResult | null>(null);
	const [cppBuildResult, setCppBuildResult] = createSignal<CppBuildResult | null>(null);
	const [cppBuilding, setCppBuilding] = createSignal(false);

	// Workbench mode & UI Extension states
	const [ideMode, setIdeMode] = createSignal<"polyglot" | "cpp-ide">("polyglot");
	const [minimapPref, setMinimapPref] = createSignal(true);
	const [diffModalOpen, setDiffModalOpen] = createSignal(false);
	const [gitSummary, setGitSummary] = createSignal<GitRepoSummary | null>(null);
	const [bottomTab, setBottomTab] = createSignal<
		"terminal" | "problems" | "runner" | "output" | "debug-console"
	>("terminal");
	const [outputLines, setOutputLines] = createSignal<string[]>([]);
	const [debugConsoleLines, setDebugConsoleLines] = createSignal<string[]>([]);
	const appendOutput = (line: string) =>
		setOutputLines((prev) => [...prev.slice(-249), `[${new Date().toLocaleTimeString()}] ${line}`]);
	const [splitMode, setSplitMode] = createSignal<"none" | "vertical" | "horizontal">("none");
	const [splitActivePath, setSplitActivePath] = createSignal<string | null>(null);
	const [closedTabsStack, setClosedTabsStack] = createSignal<string[]>([]);
	const [zenMode, setZenMode] = createSignal(false);
	const [showWhitespace, setShowWhitespace] = createSignal(false);
	const [indentSize, setIndentSize] = createSignal(4);
	const [indentWithTabs, setIndentWithTabs] = createSignal(false);
	const [stickyScroll, setStickyScroll] = createSignal(true);
	const [aiDiffDraft, setAiDiffDraft] = createSignal<string | null>(null);
	const [diffCanvasState, setDiffCanvasState] = createSignal<{
		title: string;
		items: EditorDiffItem[];
		initialIndex?: number;
	} | null>(null);
	const [markdownPreviewPath, setMarkdownPreviewPath] = createSignal<string | null>(null);
	const [polyglotRunResult, setPolyglotRunResult] = createSignal<PolyglotRunResult | null>(null);
	const [polyglotRunning, setPolyglotRunning] = createSignal(false);
	const [breakpointsByFile, setBreakpointsByFile] = createSignal<Record<string, number[]>>({});
	const [cppRunConfigs, setCppRunConfigs] = createSignal<CppRunConfig[]>([]);
	const [activeCppRunConfigId, setActiveCppRunConfigId] = createSignal("");
	const [sidebarWidth, setSidebarWidth] = createSignal(
		Math.max(240, Math.min(600, Number(localStorage.getItem("lw-sidebar-w")) || 304)),
	);
	const [bottomHeight, setBottomHeight] = createSignal(
		Math.max(130, Math.min(520, Number(localStorage.getItem("lw-bottom-h")) || 256)),
	);
	const [resizingPane, setResizingPane] = createSignal<"sidebar" | "terminal" | null>(null);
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

	const [cursorPos, setCursorPos] = createSignal({ line: 1, col: 1, sel: 0, cursors: 1 });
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
	const [licenseModalOpen, setLicenseModalOpen] = createSignal(false);
	const [licenseSnapshot, setLicenseSnapshot] = createSignal<LicenseSnapshot | null>(null);
	const [languageOverrideByFile, setLanguageOverrideByFile] = createSignal<
		Record<string, string>
	>({});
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
	const [aiArchivedStorageDir, setAiArchivedStorageDir] = createSignal("");
	const [aiArchivedChats, setAiArchivedChats] = createSignal<WorkspaceArchivedChat[]>([]);
	const [acpArchivedStorageDir, setAcpArchivedStorageDir] = createSignal("");
	const [acpArchivedChats, setAcpArchivedChats] = createSignal<WorkspaceArchivedChat[]>([]);
	const [inlineAiEnabled, setInlineAiEnabled] = createSignal(false);
	const [inlineAiProvider, setInlineAiProvider] = createSignal<AiProviderId>("openai");
	const [inlineAiModel, setInlineAiModel] = createSignal("");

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
		return p
			? resolveLanguage(
					p,
					extensionResolution().resolvedGrammars,
					languageOverrideByFile()[p] ?? null,
				)
			: null;
	});
	const isPaidLicensed = createMemo(() => licenseSnapshot()?.isPaid ?? false);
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
		const rcRes = await hostRpc.cppRunConfigsList({ rootPath: root });
		setCppRunConfigs(rcRes.configs);
		if (
			activeCppRunConfigId() &&
			!rcRes.configs.some((c) => c.id === activeCppRunConfigId())
		) {
			setActiveCppRunConfigId("");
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
		if (debugState().active) {
			if (!exists) {
				void hostRpc.dbgAddBreakpoint({ filePath, line });
			} else {
				void hostRpc.dbgRemoveBreakpoint({ filePath, line });
			}
		}
	}

	function clearAllBreakpoints() {
		setBreakpointsByFile({});
		if (debugState().active) {
			void hostRpc.dbgClearBreakpoints();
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
		const activeCfg = cppRunConfigs().find((c) => c.id === activeCppRunConfigId());
		const st = await hostRpc.dbgStart({
			targetPath: tab.path,
			breakpoints: allBreakpointsList(),
			args: activeCfg?.args,
			cwd: activeCfg?.cwd,
			cppStandard: activeCfg?.cppStandard ?? cppStandard(),
		});
		setDebugState(st);
		showToast(st.active ? "GDB/MI debug session started" : "GDB launch failed");
	}

	async function handleStartDebugConfig() {
		const cfg = cppRunConfigs().find((c) => c.id === activeCppRunConfigId());
		if (!cfg || cfg.mode === "active-file") {
			return handleStartDebug();
		}
		if (!gdbExtEnabled()) {
			showToast("Enable GDB/MI Debugger UI extension first");
			return;
		}
		await saveAllDirty();
		setIdeMode("cpp-ide");
		setShowSidebar(true);
		setSidebarTab("cpp");
		setCppBuilding(true);
		try {
			const dbgCfg: CppRunConfig = {
				...cfg,
				buildConfig: cfg.buildConfig === "Release" ? "Debug" : cfg.buildConfig,
			};
			const prep = await hostRpc.cppPrepareRunConfig({
				rootPath: workspaceRoot(),
				config: dbgCfg,
				preferredCompilerId: preferredCompilerId() || undefined,
			});
			setCppBuildResult(prep.buildResult);
			if (!prep.buildResult.ok || !prep.executablePath) {
				showToast("Debug target build failed or .exe not found");
				return;
			}
			const st = await hostRpc.dbgStart({
				targetPath: prep.executablePath,
				breakpoints: allBreakpointsList(),
				args: cfg.args,
				cwd: prep.cwd,
				cppStandard: cfg.cppStandard,
			});
			setDebugState(st);
			showToast(
				st.active
					? `GDB debugging "${cfg.name}"`
					: "GDB launch failed",
			);
		} finally {
			setCppBuilding(false);
		}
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

	function pushNavHistory(entry: NavHistoryEntry) {
		const history = navHistory().slice(0, navCursor() + 1);
		const last = history[history.length - 1];
		if (last && last.path === entry.path && last.line === entry.line) return;
		const trimmed = [...history, entry].slice(-50);
		setNavHistory(trimmed);
		setNavCursor(trimmed.length - 1);
	}

	async function openFile(path: string, line?: number, col?: number, recordHistory = true) {
		const existing = tabs().find((t) => t.path === path);
		if (existing) {
			setActivePath(path);
			if (recordHistory) pushNavHistory({ path, line, col });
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
			pinned: false,
			externalVersion: 0,
			docVersion: 1,
			stats: res.stats,
		};

		const pinnedCount = tabs().filter((t) => t.pinned).length;
		const nextTabs = [...tabs()];
		if (pinnedCount === nextTabs.length) {
			nextTabs.push(doc);
		} else {
			nextTabs.push(doc);
		}
		setTabs(nextTabs);
		setActivePath(path);
		if (recordHistory) pushNavHistory({ path, line, col });
		await persistTabs(nextTabs, path);
		await refreshSnapshots(path);
		void ensureLspForFile(path, res.text, 1);

		if (line !== undefined) {
			setJumpTarget({ line, col: col ?? 1, nonce: Date.now() });
		}
	}

	async function goBackHistory() {
		const idx = navCursor();
		if (idx <= 0) return;
		const target = navHistory()[idx - 1];
		if (!target) return;
		setNavCursor(idx - 1);
		await openFile(target.path, target.line, target.col, false);
	}

	async function goForwardHistory() {
		const idx = navCursor();
		const list = navHistory();
		if (idx < 0 || idx >= list.length - 1) return;
		const target = list[idx + 1];
		if (!target) return;
		setNavCursor(idx + 1);
		await openFile(target.path, target.line, target.col, false);
	}

	function togglePinTab(path: string) {
		const updated = tabs().map((t) =>
			t.path === path ? { ...t, pinned: !t.pinned } : t,
		);
		const pinned = updated.filter((t) => t.pinned);
		const unpinned = updated.filter((t) => !t.pinned);
		const sorted = [...pinned, ...unpinned];
		setTabs(sorted);
		void persistTabs(sorted, activePath());
	}

	function reorderTab(fromPath: string, toPath: string) {
		const current = [...tabs()];
		const fromIdx = current.findIndex((t) => t.path === fromPath);
		const toIdx = current.findIndex((t) => t.path === toPath);
		if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
		const [moved] = current.splice(fromIdx, 1);
		current.splice(toIdx, 0, moved);
		setTabs(current);
		void persistTabs(current, activePath());
	}

	async function closeOtherTabs(keepPath: string) {
		const current = tabs();
		const kept = current.filter((t) => t.path === keepPath || t.pinned);
		for (const t of current) {
			if (!kept.some((k) => k.path === t.path)) {
				loro.remove(t.path);
			}
		}
		const nextActive = kept.some((t) => t.path === activePath()) ? activePath() : keepPath;
		setTabs(kept);
		setActivePath(nextActive);
		await persistTabs(kept, nextActive);
	}

	async function closeTabsToRight(anchorPath: string) {
		const current = tabs();
		const idx = current.findIndex((t) => t.path === anchorPath);
		if (idx === -1) return;
		const kept = current.filter((t, i) => i <= idx || t.pinned);
		for (const t of current) {
			if (!kept.some((k) => k.path === t.path)) {
				loro.remove(t.path);
			}
		}
		const nextActive = kept.some((t) => t.path === activePath())
			? activePath()
			: anchorPath;
		setTabs(kept);
		setActivePath(nextActive);
		await persistTabs(kept, nextActive);
	}

	async function closeSavedTabs() {
		const current = tabs();
		const kept = current.filter((t) => t.dirty || t.pinned);
		for (const t of current) {
			if (!kept.some((k) => k.path === t.path)) {
				loro.remove(t.path);
			}
		}
		const nextActive = kept.some((t) => t.path === activePath())
			? activePath()
			: (kept[0]?.path ?? null);
		setTabs(kept);
		setActivePath(nextActive);
		await persistTabs(kept, nextActive);
	}

	async function closeAllTabs() {
		const current = tabs();
		const kept = current.filter((t) => t.pinned);
		for (const t of current) {
			if (!kept.some((k) => k.path === t.path)) {
				loro.remove(t.path);
			}
		}
		const nextActive = kept[0]?.path ?? null;
		setTabs(kept);
		setActivePath(nextActive);
		await persistTabs(kept, nextActive);
	}

	async function pickAndOpenFiles() {
		const res = await hostRpc.pickOpenFile();
		for (const p of res.paths) {
			await openFile(p);
		}
	}

	async function formatActiveDocument() {
		const tab = activeTab();
		if (!tab) return;
		const res = await hostRpc.studioFormatDocument({
			filePath: tab.path,
			text: tab.text,
			rootPath: workspaceRoot(),
		});
		if (res.changed) {
			applyExternalTextToActive(res.formatted);
			showToast(`Formatted with ${res.formatterUsed}`);
		} else {
			showToast(
				res.formatterUsed === "none" ? "No formatter detected for this file type" : "Already formatted",
			);
		}
	}

	async function runCppFileByPath(filePath: string) {
		await openFile(filePath);
		setDiffCanvasState(null);
		await handleUnifiedCppRun();
	}

	async function debugCppFileByPath(filePath: string) {
		await openFile(filePath);
		setDiffCanvasState(null);
		await handleStartDebug();
	}

	async function openMarkdownPreviewSideBySide(filePath: string) {
		await openFile(filePath);
		setDiffCanvasState(null);
		setMarkdownPreviewPath(filePath);
	}

	async function resolveWriteToDiffItem(w: AiWriteRecord): Promise<EditorDiffItem> {
		const root = workspaceRoot().replace(/[\\/]+$/, "");
		const sep = workspaceRoot().includes("\\") ? "\\" : "/";
		const absPath = /^[A-Za-z]:[\\/]|^\//.test(w.filePath)
			? w.filePath
			: root
				? `${root}${sep}${w.filePath.replace(/^[\\/]+/, "")}`
				: w.filePath;
		let afterText = w.afterText;
		if (afterText === undefined) {
			const openRes = await hostRpc.openFile({ path: absPath });
			afterText = openRes.ok ? openRes.text : "";
		}
		let beforeText = w.beforeText;
		if (beforeText === undefined) {
			if (w.action === "created") {
				beforeText = "";
			} else {
				const rootNorm = workspaceRoot().replace(/\\/g, "/").replace(/\/$/, "");
				const norm = absPath.replace(/\\/g, "/");
				const rel = norm.startsWith(`${rootNorm}/`) ? norm.slice(rootNorm.length + 1) : w.filePath;
				const head = await hostRpc.gitShowHead({ rootPath: workspaceRoot(), relPath: rel });
				beforeText = head.ok ? head.text : "";
			}
		}
		return {
			filePath: absPath,
			action: w.action,
			summary: w.summary,
			beforeText,
			afterText,
		};
	}

	async function openWriteDiffInCanvas(w: AiWriteRecord) {
		const item = await resolveWriteToDiffItem(w);
		setDiffCanvasState({
			title: `AI Write Diff — ${item.filePath.split(/[/\\]/).pop()}`,
			items: [item],
			initialIndex: 0,
		});
	}

	async function openRunReviewDiffInCanvas(writes: AiWriteRecord[]) {
		if (!writes.length) return;
		const items = await Promise.all(writes.map((w) => resolveWriteToDiffItem(w)));
		setDiffCanvasState({
			title: `AI Run Review (${items.length} file${items.length === 1 ? "" : "s"})`,
			items,
			initialIndex: 0,
		});
	}

	async function reopenClosedTab() {
		const stack = closedTabsStack();
		if (stack.length === 0) return;
		const last = stack[stack.length - 1];
		setClosedTabsStack(stack.slice(0, -1));
		await openFile(last);
	}

	async function closeTab(path: string) {
		const current = tabs();
		const idx = current.findIndex((t) => t.path === path);
		if (idx === -1) return;
		setClosedTabsStack((prev) => [...prev.slice(-19), path]);
		const nextTabs = current.filter((t) => t.path !== path);
		loro.remove(path);

		let nextActive = activePath();
		if (nextActive === path) {
			const fallback = nextTabs[Math.min(idx, nextTabs.length - 1)] ?? null;
			nextActive = fallback ? fallback.path : null;
		}
		if (splitActivePath() === path) {
			setSplitActivePath(nextActive);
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
				sanitizerPreset: cppSanitizerPreset(),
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

	async function handleRunExeInPty(
		exePath: string,
		args: string,
		cwd = workspaceRoot(),
	) {
		setShowTerminal(true);
		setBottomTab("terminal");
		const spawned = await hostRpc.ptySpawn({
			cwd: cwd || workspaceRoot(),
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

	async function handleUnifiedCppRun() {
		const cfg = cppRunConfigs().find((c) => c.id === activeCppRunConfigId());
		if (!cfg || cfg.mode === "active-file") {
			const tab = activeTab();
			if (!tab || !isCppFile(tab.path)) {
				showToast("Open a C/C++ file or select a Run Configuration first");
				return;
			}
			if (tab.dirty) await saveActiveFile();
			setCppBuilding(true);
			setShowSidebar(true);
			setSidebarTab("cpp");
			try {
				const res = await hostRpc.cppRunSingle({
					filePath: tab.path,
					preferredCompilerId: preferredCompilerId() || undefined,
					cppStandard: cfg?.cppStandard ?? cppStandard(),
					args: cfg?.args ?? "",
					sanitizerPreset: cppSanitizerPreset(),
				});
				setCppBuildResult(res);
				showToast(
					res.ok
						? `Ran ${tab.name} (${res.elapsedMs}ms)`
						: `Run Failed (exit ${res.exitCode})`,
				);
			} finally {
				setCppBuilding(false);
			}
			return;
		}

		await saveAllDirty();
		setCppBuilding(true);
		setShowSidebar(true);
		setSidebarTab("cpp");
		try {
			const res = await hostRpc.cppPrepareRunConfig({
				rootPath: workspaceRoot(),
				config: cfg,
				preferredCompilerId: preferredCompilerId() || undefined,
			});
			setCppBuildResult(res.buildResult);
			await refreshCppInfo();
			if (res.buildResult.ok && res.executablePath) {
				await handleRunExeInPty(res.executablePath, cfg.args, res.cwd);
				showToast(`Launched "${cfg.name}" in ConPTY`);
			} else {
				showToast(
					res.buildResult.ok
						? `No .exe built for target "${cfg.targetName || cfg.name}"`
						: `Build failed (${res.buildResult.diagnostics.length} diagnostics)`,
				);
			}
		} finally {
			setCppBuilding(false);
		}
	}

	async function handleSaveCppRunConfig(config: CppRunConfig) {
		const res = await hostRpc.cppRunConfigSave({ config });
		setCppRunConfigs(res.configs);
		showToast(`Saved Run Config "${config.name}"`);
	}

	async function handleDeleteCppRunConfig(id: string) {
		const res = await hostRpc.cppRunConfigDelete({
			rootPath: workspaceRoot(),
			id,
		});
		setCppRunConfigs(res.configs);
		if (activeCppRunConfigId() === id) setActiveCppRunConfigId("");
		showToast("Deleted Run Config");
	}

	async function handleRequestInlineCompletion(params: {
		filePath: string;
		languageId: string;
		prefix: string;
		suffix: string;
	}): Promise<string | null> {
		if (!inlineAiEnabled()) return null;
		const res = await hostRpc.aiInlineComplete({
			providerId: inlineAiProvider(),
			modelId: inlineAiModel() || undefined,
			filePath: params.filePath,
			languageId: params.languageId,
			prefix: params.prefix,
			suffix: params.suffix,
		});
		return res.ok && res.suggestion ? res.suggestion : null;
	}

	function startResizeSidebar(e: MouseEvent) {
		e.preventDefault();
		const startX = e.clientX;
		const initialW = sidebarWidth();
		setResizingPane("sidebar");
		document.body.style.userSelect = "none";
		document.body.style.cursor = "col-resize";

		const onMove = (ev: MouseEvent) => {
			const next = Math.max(240, Math.min(620, initialW + (ev.clientX - startX)));
			setSidebarWidth(next);
		};
		const onUp = () => {
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			document.body.style.userSelect = "";
			document.body.style.cursor = "";
			setResizingPane(null);
			localStorage.setItem("lw-sidebar-w", String(sidebarWidth()));
		};
		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
	}

	function startResizeTerminal(e: MouseEvent) {
		e.preventDefault();
		const startY = e.clientY;
		const initialH = bottomHeight();
		setResizingPane("terminal");
		document.body.style.userSelect = "none";
		document.body.style.cursor = "row-resize";

		const onMove = (ev: MouseEvent) => {
			const next = Math.max(130, Math.min(540, initialH + (startY - ev.clientY)));
			setBottomHeight(next);
		};
		const onUp = () => {
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			document.body.style.userSelect = "";
			document.body.style.cursor = "";
			setResizingPane(null);
			localStorage.setItem("lw-bottom-h", String(bottomHeight()));
		};
		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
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
		setAiArchivedChats([]);
		setAcpArchivedChats([]);
		setAiMessages([]);
		setAcpMessages([]);
		setActiveAiThreadId(crypto.randomUUID());
		setActiveAcpThreadId(crypto.randomUUID());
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
		setAiMessages([]);
		setAcpMessages([]);
		setActiveAiThreadId(crypto.randomUUID());
		setActiveAcpThreadId(crypto.randomUUID());
		void hostRpc
			.aiListArchivedChats({ workspaceRoot: res.workspaceRoot, providerId: "antigravity" })
			.then((r) => {
				setAcpArchivedStorageDir(r.storageDir);
				setAcpArchivedChats(r.chats);
			});
		void hostRpc
			.aiListArchivedChats({ workspaceRoot: res.workspaceRoot, providerId: "openai" })
			.then((r) => {
				setAiArchivedStorageDir(r.storageDir);
				setAiArchivedChats(r.chats);
			});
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
		{ id: "cpp-run", category: "C++", label: "Dragon Kiln: Unified Run (Active File / Run Config)", shortcut: "F5", run: () => void handleUnifiedCppRun() },
		{ id: "cpp-run-file", category: "C++", label: "Dragon Kiln: Compile & Run Active C/C++ File", run: () => void handleCppRunSingle() },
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
				const studioMap: Record<string, SidebarTab> = {
					"open-studio-git-gh": "gh-studio",
					"open-studio-debug-watch": "debug-studio",
					"open-studio-test-explorer": "test-explorer",
					"open-studio-cmake-presets": "cmake-presets",
					"open-studio-perf-profiler": "perf-profiler",
					"open-studio-api-client": "api-client",
					"open-studio-db-browser": "db-browser",
					"open-studio-binary-inspector": "binary-inspector",
					"open-studio-code-lens": "code-lens",
					"open-studio-task-runner": "task-runner",
					"open-studio-bookmarks": "bookmarks",
					"open-studio-markdown-preview": "markdown-preview",
					"open-studio-regex-sandbox": "regex-sandbox",
					"open-studio-structured-data": "structured-data",
					"open-studio-snippet-vault": "snippet-vault",
					"open-studio-clipboard-diff": "clipboard-diff",
					"open-studio-encoding-tools": "encoding-tools",
					"open-studio-env-studio": "env-studio",
					"open-studio-port-process": "port-process",
					"open-studio-docker-studio": "docker-studio",
					"open-studio-cpp-diagnostics": "cpp-diagnostics",
					"open-studio-diagram-shader": "diagram-shader",
					"open-studio-infra-ops": "infra-ops",
					"open-studio-timeline-audit": "timeline-audit",
				};
				if (studioMap[cmd.id]) {
					setShowSidebar(true);
					setSidebarTab(studioMap[cmd.id]);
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
		...extensionResolution().resolvedLanguages.map((lang) => ({
			id: `set-lang:${lang.id}`,
			category: "LANG",
			label: `Language: Switch Syntax Highlighting -> ${lang.name} (${lang.id})`,
			run: () => {
				const fp = activePath();
				if (!fp) {
					showToast("Open a file first to switch syntax mode");
					return;
				}
				setLanguageOverrideByFile((prev) => ({ ...prev, [fp]: lang.id }));
				showToast(`Syntax mode -> ${lang.name}`);
			},
		})),
		{
			id: "reset-lang-auto",
			category: "LANG",
			label: "Language: Auto-Detect Syntax Highlighting for Active File",
			run: () => {
				const fp = activePath();
				if (!fp) return;
				setLanguageOverrideByFile((prev) => {
					const next = { ...prev };
					delete next[fp];
					return next;
				});
				showToast("Syntax mode reset to auto-detect");
			},
		},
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
		{ id: "license-modal", category: "HELP", label: "Help: Manage Longwang License, HWID & Activation...", run: () => setLicenseModalOpen(true) },
		{ id: "close-workspace", category: "FILE", label: "Workspace: Close Folder (Auto-Save & Remember Tabs)", run: () => void closeWorkspaceFolder() },
		{ id: "updater-modal", category: "HELP", label: "Updates: Check for Longwang Updates...", run: () => setUpdaterModalOpen(true) },
		{ id: "backdrop-still", category: "PALACE", label: "Backdrop: Still Mode / Next Still", run: handleStillButtonClick },
		{ id: "backdrop-video", category: "PALACE", label: "Backdrop: Video Mode / Next Video", run: handleVideoButtonClick },
		{ id: "terminal", category: "VIEW", label: "View: Toggle Four Seas ConPTY Terminal", shortcut: "Ctrl+`", run: () => setShowTerminal((v) => !v) },
		{ id: "sidebar", category: "VIEW", label: "View: Toggle Sidebar Drawer", shortcut: "Ctrl+B", run: () => setShowSidebar((v) => !v) },
		{ id: "split-vertical", category: "VIEW", label: "View: Split Editor Right (Side-by-Side)", shortcut: "Ctrl+\\", run: () => { setSplitMode((m) => (m === "vertical" ? "none" : "vertical")); if (!splitActivePath()) setSplitActivePath(activePath()); } },
		{ id: "split-horizontal", category: "VIEW", label: "View: Split Editor Down (Top/Bottom)", run: () => { setSplitMode((m) => (m === "horizontal" ? "none" : "horizontal")); if (!splitActivePath()) setSplitActivePath(activePath()); } },
		{ id: "zen-mode", category: "VIEW", label: "View: Toggle Zen / Focus Mode", shortcut: "F11", run: () => setZenMode((v) => !v) },
		{ id: "reopen-closed-tab", category: "FILE", label: "File: Reopen Closed Tab", shortcut: "Ctrl+Shift+T", run: () => void reopenClosedTab() },
		{ id: "format-document", category: "EDIT", label: "Edit: Format Active Document", shortcut: "Shift+Alt+F", run: async () => {
			const tab = activeTab();
			if (!tab) return;
			const res = await hostRpc.studioFormatDocument({ filePath: tab.path, text: tab.text, rootPath: workspaceRoot() });
			if (res.changed) {
				applyExternalTextToActive(res.formatted);
				showToast(`Formatted with ${res.formatterUsed}`);
			} else {
				showToast(res.formatterUsed === "none" ? "No formatter detected for this file type" : "Already formatted");
			}
		} },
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
				{ id: "m-run", label: "Run Project / Active File", shortcut: "F5", action: () => void handleUnifiedCppRun() },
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
				{ id: "m-license", label: "License & Activation...", action: () => setLicenseModalOpen(true) },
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

		const unsubLicense = onLicenseUpdated(({ snapshot, extensionsPayload }) => {
			setLicenseSnapshot(snapshot);
			applyExtPayload(extensionsPayload);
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
			} else if (ev.type === "error") {
				setAiPendingApprovals((prev) =>
					prev.filter((a) => !(a.source === ev.source && a.threadId === ev.threadId)),
				);
				if (isAcp) {
					setAcpStreaming(false);
				} else {
					setAiStreaming(false);
				}
				showToast(ev.error || "AI agent run reported an error");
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
			if (e.key === "Escape") {
				if (diffCanvasState()) {
					setDiffCanvasState(null);
					return;
				}
				if (zenMode()) {
					setZenMode(false);
					return;
				}
			}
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
				void handleUnifiedCppRun();
			} else if (e.ctrlKey && e.shiftKey && key === "g") {
				e.preventDefault();
				setShowSidebar(true);
				setSidebarTab("git");
				void refreshGitSummary();
			} else if (e.key === "F11" || (e.ctrlKey && e.altKey && key === "z")) {
				e.preventDefault();
				setZenMode((v) => !v);
			} else if (e.altKey && key === "z") {
				e.preventDefault();
				setWordWrap((w) => !w);
			} else if (e.ctrlKey && key === "\\") {
				e.preventDefault();
				setSplitMode((m) => (m === "none" ? "vertical" : "none"));
				if (!splitActivePath()) setSplitActivePath(activePath());
			} else if (e.ctrlKey && e.shiftKey && key === "t") {
				e.preventDefault();
				void reopenClosedTab();
			} else if (e.ctrlKey && (key === "=" || key === "+")) {
				e.preventDefault();
				setFontSize((s) => Math.min(24, s + 1));
			} else if (e.ctrlKey && key === "-") {
				e.preventDefault();
				setFontSize((s) => Math.max(10, s - 1));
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
			} else if (e.altKey && e.key === "ArrowLeft") {
				e.preventDefault();
				void goBackHistory();
			} else if (e.altKey && e.key === "ArrowRight") {
				e.preventDefault();
				void goForwardHistory();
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
			unsubLicense();
			unsubExternal();
			unsubAi();
			window.removeEventListener("keydown", onGlobalKey);
		});

		setSplashStage("Awakening East Sea C++23 Engine…");
		setSplashProgress(35);
		const startup = await hostRpc.getStartupState();
		setCoreVersion(startup.coreVersion);
		setBackdropBaseUrl(startup.backdropBaseUrl || "");
		setWorkspaceRoot(startup.workspaceRoot);
		setRecentWorkspaces(startup.recentWorkspaces);
		setWrenPresets(startup.wrenPresets);

		setSplashStage("Resolving Themes, Extensions & Vault…");
		setSplashProgress(65);
		const [themeRes, extRes, licSnap, vaultRes, threadsRes, acpStatusRes, acpArchRes, aiArchRes] = await Promise.all([
			hostRpc.themeList({ rootPath: startup.workspaceRoot }),
			hostRpc.extList({ rootPath: startup.workspaceRoot }),
			hostRpc.licenseGetStatus(),
			hostRpc.aiGetCatalogAndVault(),
			hostRpc.aiListThreads({ workspaceRoot: startup.workspaceRoot }),
			hostRpc.acpGetStatus({}),
			hostRpc.aiListArchivedChats({
				workspaceRoot: startup.workspaceRoot,
				providerId: "antigravity",
			}),
			hostRpc.aiListArchivedChats({
				workspaceRoot: startup.workspaceRoot,
				providerId: "openai",
			}),
		]);
		setLicenseSnapshot(licSnap);
		setAiCatalog(vaultRes.catalog);
		setAiCredentials(vaultRes.credentials);
		setAiThreads(threadsRes.threads);
		setAcpBinaryStatus(acpStatusRes);
		setAcpArchivedStorageDir(acpArchRes.storageDir);
		setAcpArchivedChats(acpArchRes.chats);
		setAiArchivedStorageDir(aiArchRes.storageDir);
		setAiArchivedChats(aiArchRes.chats);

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

		setSplashStage("Restoring Workspace Sanctuary…");
		setSplashProgress(88);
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
		setSplashStage("Ready");
		setSplashProgress(100);
		setTimeout(() => setSplashVisible(false), 320);
	});

	return (
		<div class="h-screen w-screen relative overflow-hidden text-[var(--lw-text)]">
			<SplashOverlay
				visible={splashVisible()}
				stage={splashStage()}
				progress={splashProgress()}
				version={updateResult()?.currentVersion ?? "0.6.1"}
			/>

			{/* Still-by-default & Cyclical Video/Still Dragon Palace Backdrop */}
			<BackdropStage
				mode={backdropMode()}
				opacity={backdropOpacity()}
				cycleSeconds={40}
				paused={backdropPaused()}
				stillIndex={stillIndex()}
				videoIndex={videoIndex()}
				cycleIndex={cycleIndex()}
				backdropBaseUrl={backdropBaseUrl()}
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
					licenseMode={licenseSnapshot()?.mode ?? "trial"}
					trialDaysRemaining={licenseSnapshot()?.trialDaysRemaining ?? 60}
					licenseExpired={
						licenseSnapshot()?.status === "trial-expired" ||
						licenseSnapshot()?.status === "expired"
					}
					onOpenLicenseModal={() => setLicenseModalOpen(true)}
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
				<div class="flex-1 flex min-h-0 overflow-hidden relative">
					<Show when={resizingPane() !== null}>
						<div class="fixed inset-0 z-50 cursor-inherit" />
					</Show>
					<Show when={showSidebar()}>
						<Sidebar
							activeTab={sidebarTab()}
							onSelectTab={setSidebarTab}
							widthPx={sidebarWidth()}
							workspaceRoot={workspaceRoot()}
							activeFile={activePath()}
							activeText={activeTab()?.text ?? ""}
							cursorLine={cursorPos().line}
							activeIsCpp={activeIsCpp()}
							sanitizerPreset={cppSanitizerPreset()}
							onSelectSanitizerPreset={setCppSanitizerPreset}
							onApplyActiveText={applyExternalTextToActive}
							onJumpLine={(line) =>
								setJumpTarget({ line, col: 1, nonce: Date.now() })
							}
							hasStudioSlot={hasSlot}
							isPaidLicensed={isPaidLicensed()}
							onOpenLicenseModal={() => setLicenseModalOpen(true)}
							onRunInTerminal={async (command, cwd) => {
								setShowTerminal(true);
								setBottomTab("terminal");
								const spawned = await hostRpc.ptySpawn({
									cwd: cwd || workspaceRoot(),
									cols: 110,
									rows: 24,
									shellId: selectedShellId() || undefined,
								});
								if (spawned.ok) {
									await hostRpc.ptyWrite({
										ptyId: spawned.ptyId,
										data: `${command}\r`,
									});
								}
							}}
							onToast={showToast}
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
							onStartDebugConfig={handleStartDebugConfig}
							onDebugAction={handleDebugAction}
							onDebugEval={async (expr) => (await hostRpc.dbgEval({ expr })).value}
							onDebugConsoleCmd={async (command) => {
								await hostRpc.dbgConsoleCmd({ command });
							}}
							onRemoveBreakpoint={(fp, ln) => toggleBreakpoint(fp, ln)}
							onClearBreakpoints={clearAllBreakpoints}
							cppRunConfigs={cppRunConfigs()}
							activeCppRunConfigId={activeCppRunConfigId()}
							onSelectCppRunConfig={setActiveCppRunConfigId}
							onSaveCppRunConfig={handleSaveCppRunConfig}
							onDeleteCppRunConfig={handleDeleteCppRunConfig}
							onUnifiedCppRun={handleUnifiedCppRun}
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
							aiArchivedStorageDir={aiArchivedStorageDir()}
							aiArchivedChats={aiArchivedChats()}
							acpArchivedStorageDir={acpArchivedStorageDir()}
							acpArchivedChats={acpArchivedChats()}
							onLoadAiArchivedHistory={async (providerId) => {
								const res = await hostRpc.aiListArchivedChats({
									workspaceRoot: workspaceRoot(),
									providerId,
								});
								setAiArchivedStorageDir(res.storageDir);
								setAiArchivedChats(res.chats);
							}}
							onOpenAiArchivedChat={async (providerId, tid) => {
								const res = await hostRpc.aiOpenArchivedChat({
									workspaceRoot: workspaceRoot(),
									providerId,
									threadId: tid,
								});
								if (res.ok) {
									setActiveAiThreadId(tid);
									setAiMessages(res.messages);
									if (res.truncated) {
										showToast("Loaded archived chat (trimmed to half max length)");
									}
								}
							}}
							onDeleteAiArchivedChat={async (providerId, tid) => {
								const res = await hostRpc.aiDeleteArchivedChat({
									workspaceRoot: workspaceRoot(),
									providerId,
									threadId: tid,
								});
								setAiArchivedChats(res.chats);
								if (tid === activeAiThreadId()) {
									setActiveAiThreadId(crypto.randomUUID());
									setAiMessages([]);
								}
							}}
							onNewAiThread={async (providerId, modelId, mode) => {
								const res = await hostRpc.aiArchiveAndStartNew({
									workspaceRoot: workspaceRoot(),
									providerId,
									currentThreadId: activeAiThreadId(),
									model: modelId,
									mode,
								});
								setAiArchivedChats(res.chats);
								setActiveAiThreadId(res.newThreadId);
								setAiMessages([]);
								if (res.archived) {
									showToast("Archived previous Oracle chat to workspace history");
								}
							}}
							onLoadAcpArchivedHistory={async () => {
								const res = await hostRpc.aiListArchivedChats({
									workspaceRoot: workspaceRoot(),
									providerId: "antigravity",
								});
								setAcpArchivedStorageDir(res.storageDir);
								setAcpArchivedChats(res.chats);
							}}
							onOpenAcpArchivedChat={async (tid) => {
								const res = await hostRpc.aiOpenArchivedChat({
									workspaceRoot: workspaceRoot(),
									providerId: "antigravity",
									threadId: tid,
								});
								if (res.ok) {
									setActiveAcpThreadId(tid);
									setAcpMessages(res.messages);
									if (res.truncated) {
										showToast("Loaded archived ACP chat (trimmed to half max length)");
									}
								}
							}}
							onDeleteAcpArchivedChat={async (tid) => {
								const res = await hostRpc.aiDeleteArchivedChat({
									workspaceRoot: workspaceRoot(),
									providerId: "antigravity",
									threadId: tid,
								});
								setAcpArchivedChats(res.chats);
								if (tid === activeAcpThreadId()) {
									setActiveAcpThreadId(crypto.randomUUID());
									setAcpMessages([]);
								}
							}}
							onNewAcpThread={async (mode) => {
								const res = await hostRpc.aiArchiveAndStartNew({
									workspaceRoot: workspaceRoot(),
									providerId: "antigravity",
									currentThreadId: activeAcpThreadId(),
									model: "antigravity-acp",
									mode,
								});
								setAcpArchivedChats(res.chats);
								setActiveAcpThreadId(res.newThreadId);
								setAcpMessages([]);
								if (res.archived) {
									showToast("Archived previous ACP chat to .Antigravity history");
								}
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
							onSendAi={async ({
								providerId,
								modelId,
								mode,
								prompt,
								includeHistoryContext,
								includeFileContext,
							}) => {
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
										openFilePaths: tabs().map((t) => t.path),
										includeHistoryContext,
										includeFileContext,
									});
								} catch (err) {
									setAiStreaming(false);
									showToast(err instanceof Error ? err.message : String(err));
								}
							}}
							onAbortAi={() => void hostRpc.aiAbortRun({ threadId: activeAiThreadId() })}
							onSendAcp={async ({
								mode,
								prompt,
								includeHistoryContext,
								includeFileContext,
							}) => {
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
										openFilePaths: tabs().map((t) => t.path),
										includeHistoryContext,
										includeFileContext,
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
							onApplyDiffAiCode={(code) => {
								const tab = activeTab();
								if (!tab) {
									setAiDiffDraft(code);
									setDiffModalOpen(true);
									return;
								}
								setDiffCanvasState({
									title: `AI Proposed Diff — ${tab.name}`,
									items: [
										{
											filePath: tab.path,
											action: "edited",
											summary: "Proposed AI snippet vs current buffer",
											beforeText: tab.text,
											afterText: code,
										},
									],
									initialIndex: 0,
								});
							}}
							onInspectAiWriteDiff={(w) => void openWriteDiffInCanvas(w)}
							onReviewAiRunWrites={(ws) => void openRunReviewDiffInCanvas(ws)}
							onRunCppFile={(fp) => void runCppFileByPath(fp)}
							onDebugCppFile={(fp) => void debugCppFileByPath(fp)}
							onOpenMarkdownPreview={(fp) => void openMarkdownPreviewSideBySide(fp)}
							inlineAiEnabled={inlineAiEnabled()}
							onToggleInlineAi={(enabled, pid, mid) => {
								setInlineAiEnabled(enabled);
								setInlineAiProvider(pid);
								setInlineAiModel(mid);
								showToast(
									enabled
										? `Inline BYOK Autocomplete ON (${pid}/${mid || "default"})`
										: "Inline BYOK Autocomplete OFF",
								);
							}}
							onInlineAiConfigChange={(pid, mid) => {
								setInlineAiProvider(pid);
								setInlineAiModel(mid);
							}}
						/>
						<div
							role="separator"
							aria-orientation="vertical"
							aria-label="Resize sidebar"
							onMouseDown={startResizeSidebar}
							class={`lw-resizer-v ${resizingPane() === "sidebar" ? "is-dragging" : ""}`}
						/>
					</Show>

					{/* Center Editor + Bottom Terminal Column */}
					<div class="flex-1 flex flex-col min-w-0 min-h-0">
						{/* Rich File Tabs, Drag Reordering, Context Menu & Interactive Breadcrumbs */}
						<EditorTabsBar
							tabs={tabs().map((t) => ({
								path: t.path,
								name: t.name,
								dirty: t.dirty,
								pinned: t.pinned,
							}))}
							activePath={activePath()}
							workspaceRoot={workspaceRoot()}
							symbols={cppOutline()?.symbols ?? []}
							canGoBack={navCursor() > 0}
							canGoForward={navCursor() >= 0 && navCursor() < navHistory().length - 1}
							onSelectTab={(p) => void openFile(p)}
							onCloseTab={(p) => void closeTab(p)}
							onCloseOthers={(p) => void closeOtherTabs(p)}
							onCloseRight={(p) => void closeTabsToRight(p)}
							onCloseSaved={() => void closeSavedTabs()}
							onCloseAll={() => void closeAllTabs()}
							onTogglePin={togglePinTab}
							onReorderTab={reorderTab}
							onCopyPath={(p, relative) => {
								let value = p;
								if (relative && workspaceRoot()) {
									const rootNorm = workspaceRoot().replace(/\\/g, "/").replace(/\/+$/, "");
									const fileNorm = p.replace(/\\/g, "/");
									if (fileNorm.toLowerCase().startsWith(`${rootNorm.toLowerCase()}/`)) {
										value = fileNorm.slice(rootNorm.length + 1);
									}
								}
								void navigator.clipboard?.writeText(value);
								showToast(`Copied: ${value}`);
							}}
							onRevealInSidebar={(p) => {
								setShowSidebar(true);
								setSidebarTab("explorer");
								showToast(`Revealing ${p.split(/[/\\]/).pop()}`);
							}}
							onDiffFile={(p) => {
								void openFile(p).then(() => setDiffModalOpen(true));
							}}
							onGoBack={() => void goBackHistory()}
							onGoForward={() => void goForwardHistory()}
							onJumpLine={(line) => setJumpTarget({ line, col: 1, nonce: Date.now() })}
							splitMode={splitMode()}
							onSplitEditor={(mode) => {
								setSplitMode(mode);
								if (mode !== "none" && !splitActivePath()) {
									setSplitActivePath(activePath());
								}
							}}
							onOpenInSplit={(p) => {
								setSplitActivePath(p);
								if (splitMode() === "none") setSplitMode("vertical");
							}}
							canReopenClosed={closedTabsStack().length > 0}
							onReopenClosed={() => void reopenClosedTab()}
							onRunCppFile={(fp) => void runCppFileByPath(fp)}
							onDebugCppFile={(fp) => void debugCppFileByPath(fp)}
							onOpenMarkdownPreview={(fp) => void openMarkdownPreviewSideBySide(fp)}
							rightControls={
								<div class="flex flex-wrap items-center gap-1 px-2 py-1 border-l border-[var(--lw-border)] min-w-0">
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
											title="Unified Run (Active File / Selected Run Config) (F5)"
											disabled={cppBuilding()}
											onClick={() => void handleUnifiedCppRun()}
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
							}
						/>

						{/* Flashy Dragon Kiln C++23 Full IDE HUD Bar */}
						<Show when={ideMode() === "cpp-ide"}>
							<div class="px-3 py-1.5 lw-kiln-hud flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
								<div class="flex flex-wrap items-center gap-2 min-w-0">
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
										class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px] max-w-[170px]"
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
									<select
										aria-label="HUD C++ Run Configuration"
										value={activeCppRunConfigId()}
										onChange={(e) => setActiveCppRunConfigId(e.currentTarget.value)}
										class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] max-w-[180px]"
									>
										<option value="">Run: Active File</option>
										<For each={cppRunConfigs()}>
											{(cfg) => <option value={cfg.id}>Run: {cfg.name}</option>}
										</For>
									</select>
									<Show when={activeStickyScope()}>
										{(sc) => (
											<span class="hidden md:inline font-mono-code text-[var(--lw-jade)] truncate max-w-[200px]">
												in {sc().kind} {sc().name}
											</span>
										)}
									</Show>
								</div>
								<div class="flex flex-wrap items-center gap-1.5 min-w-0">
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
										onClick={() => void handleUnifiedCppRun()}
										class="px-2 py-0.5 rounded lw-btn-amber font-semibold"
									>
										{activeCppRunConfigId()
											? `Run ${cppRunConfigs().find((c) => c.id === activeCppRunConfigId())?.name ?? "F5"}`
											: "Run F5"}
									</button>
									<Show when={gdbExtEnabled()}>
										<button
											type="button"
											onClick={() =>
												void (activeCppRunConfigId()
													? handleStartDebugConfig()
													: handleStartDebug())
											}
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

						{/* Editor Surface */}
						<main class="flex-1 min-h-0 relative overflow-hidden">
							<Show
								when={!diffCanvasState()}
								fallback={
									<EditorDiffCanvas
										title={diffCanvasState()!.title}
										items={diffCanvasState()!.items}
										initialIndex={diffCanvasState()!.initialIndex}
										activeTheme={activeTheme()}
										resolvedGrammars={extensionResolution().resolvedGrammars}
										onOpenInEditor={(fp) => {
											setDiffCanvasState(null);
											void openFile(fp);
										}}
										onRevertWrite={async (item) => {
											await hostRpc.saveFile({
												path: item.filePath,
												fullText: item.beforeText,
											});
											const openTab = tabs().find((t) => t.path === item.filePath);
											if (openTab) {
												loro.initDocument(item.filePath, item.beforeText);
												setTabs((prev) =>
													prev.map((t) =>
														t.path === item.filePath
															? {
																	...t,
																	text: item.beforeText,
																	savedText: item.beforeText,
																	dirty: false,
																	externalVersion: t.externalVersion + 1,
																}
															: t,
													),
												);
											}
											showToast(`Reverted ${item.filePath.split(/[/\\]/).pop()}`);
										}}
										onClose={() => setDiffCanvasState(null)}
									/>
								}
							>
							<Show
								when={activeTab()}
								fallback={
									<div class="h-full w-full flex flex-col items-center justify-center p-8 text-center">
										<div class="p-7 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] lw-glass lw-corner-ornament shadow-2xl max-w-2xl w-full flex flex-col items-center">
											<img
												src="./longwang-crest.png"
												alt="Longwang Crest"
												class="w-16 h-16 rounded-xl object-contain mb-4 shadow-[0_0_24px_var(--lw-accent-glow)]"
											/>
											<h2 class="text-xl font-bold tracking-tight mb-1">
												Longwang · East Sea Dragon Palace
											</h2>
											<p class="text-xs text-[var(--lw-muted)] mb-5 font-mono-code">
												{coreVersion()}
											</p>
											<div class="flex flex-wrap justify-center gap-2 mb-5">
												<button
													type="button"
													onClick={() => openNewEntryDialog(workspaceRoot(), false)}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
												>
													<Plus class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
													New File (Ctrl+N)
												</button>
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
													onClick={() => { setShowSidebar(true); setSidebarTab("ai"); }}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
												>
													<MessageSquareCode class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
													Oracle AI (Ctrl+Shift+I)
												</button>
												<button
													type="button"
													onClick={() => { setShowSidebar(true); setSidebarTab("antigravity"); }}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
												>
													<Bot class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
													Antigravity ACP
												</button>
												<button
													type="button"
													onClick={() => { setShowSidebar(true); setSidebarTab("cpp"); }}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-amber text-xs flex items-center gap-1.5"
												>
													<Flame class="w-3.5 h-3.5" />
													Dragon Kiln C/C++
												</button>
												<button
													type="button"
													onClick={() => void pickWorkspaceFolder()}
													class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
												>
													<FolderOpen class="w-3.5 h-3.5" />
													Open Folder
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
								{(tab) => {
									const splitTab = () =>
										tabs().find((t) => t.path === (splitActivePath() || tab().path)) ?? tab();
									return (
										<div
											class={`h-full w-full flex min-h-0 min-w-0 ${
												splitMode() === "horizontal" ? "flex-col" : "flex-row"
											}`}
										>
											<div class="flex-1 min-w-0 min-h-0 relative">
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
													languageOverride={languageOverrideByFile()[tab().path] ?? null}
													minimapEnabled={minimapExtEnabled() && minimapPref()}
													breakpoints={breakpointsByFile()[tab().path] ?? []}
													debugLine={activeDebugLineForCurrentTab()}
													wordWrap={wordWrap()}
													fontSize={fontSize()}
													showWhitespace={showWhitespace()}
													indentSize={indentSize()}
													indentWithTabs={indentWithTabs()}
													stickyScroll={stickyScroll()}
													symbols={cppOutline()?.symbols ?? []}
													inlineAiEnabled={inlineAiEnabled()}
													jumpToLine={jumpTarget()}
													onBufferChange={handleBufferChange}
													onCursorChange={(line, col, sel, cursors = 1) =>
														setCursorPos({ line, col, sel, cursors })
													}
													onSaveRequest={() => void saveActiveFile()}
													onGoToDefinition={(sym) => void handleGoToDefinition(sym)}
													onFormatDocument={() => void formatActiveDocument()}
													onRunCppFile={(fp) => void runCppFileByPath(fp)}
													onDebugCppFile={(fp) => void debugCppFileByPath(fp)}
													onOpenMarkdownPreview={(fp) => void openMarkdownPreviewSideBySide(fp)}
													onToggleBreakpoint={(ln) => toggleBreakpoint(tab().path, ln)}
													onRequestInlineCompletion={handleRequestInlineCompletion}
												/>
											</div>
											<Show when={markdownPreviewPath() && markdownPreviewPath() === tab().path}>
												<div class="border-l w-1/2 border-[var(--lw-border)] flex flex-col min-w-0 min-h-0 bg-[var(--lw-bg-panel)]">
													<div class="px-3 py-1 border-b border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)]/80 flex items-center justify-between gap-2 text-[11px] shrink-0">
														<span class="font-semibold text-[var(--lw-jade)] truncate">
															Rendered Markdown — {tab().name}
														</span>
														<button
															type="button"
															onClick={() => setMarkdownPreviewPath(null)}
															class="px-2 py-0.5 rounded lw-btn-theme hover:text-rose-400 text-[10px]"
														>
															Close Preview
														</button>
													</div>
													<div class="flex-1 min-h-0 overflow-y-auto lw-scroll p-4 text-xs">
														<MarkdownView markdown={tab().text} />
													</div>
												</div>
											</Show>
											<Show when={splitMode() !== "none"}>
												<div
													class={`${
														splitMode() === "horizontal"
															? "border-t h-1/2"
															: "border-l w-1/2"
													} border-[var(--lw-border)] flex flex-col min-w-0 min-h-0`}
												>
													<div class="px-2 py-0.5 border-b border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)]/80 flex items-center justify-between gap-2 text-[10px] shrink-0">
														<select
															aria-label="Split pane file"
															value={splitTab().path}
															onChange={(e) => setSplitActivePath(e.currentTarget.value)}
															class="bg-transparent font-mono-code text-[var(--lw-jade)] outline-none truncate max-w-[75%]"
														>
															<For each={tabs()}>
																{(t) => <option value={t.path}>{t.name}</option>}
															</For>
														</select>
														<button
															type="button"
															onClick={() => setSplitMode("none")}
															class="px-1.5 py-0.2 rounded hover:bg-white/10 text-[var(--lw-muted)] hover:text-[var(--lw-cinnabar)]"
															title="Close Split Pane"
														>
															Close Split
														</button>
													</div>
													<div class="flex-1 min-h-0 min-w-0">
														<CodeMirrorPane
															filePath={splitTab().path}
															initialText={splitTab().text}
															externalVersion={splitTab().externalVersion}
															externalText={splitTab().text}
															diagnostics={diagnosticsMap()[splitTab().path] ?? []}
															activeTheme={activeTheme()}
															extensions={extensions()}
															resolvedSnippets={extensionResolution().resolvedSnippets}
															resolvedGrammars={extensionResolution().resolvedGrammars}
															languageOverride={languageOverrideByFile()[splitTab().path] ?? null}
															minimapEnabled={false}
															breakpoints={breakpointsByFile()[splitTab().path] ?? []}
															debugLine={null}
															wordWrap={wordWrap()}
															fontSize={fontSize()}
															showWhitespace={showWhitespace()}
															indentSize={indentSize()}
															indentWithTabs={indentWithTabs()}
															stickyScroll={stickyScroll()}
															symbols={cppOutline()?.symbols ?? []}
															inlineAiEnabled={false}
															onBufferChange={handleBufferChange}
															onCursorChange={() => {}}
															onSaveRequest={() => void saveActiveFile()}
															onGoToDefinition={(sym) => void handleGoToDefinition(sym)}
															onToggleBreakpoint={(ln) => toggleBreakpoint(splitTab().path, ln)}
														/>
													</div>
												</div>
											</Show>
										</div>
									);
								}}
							</Show>
							</Show>

							<Show when={zenMode()}>
								<button
									type="button"
									onClick={() => setZenMode(false)}
									class="absolute top-2 right-3 z-20 px-2.5 py-1 rounded-[var(--lw-radius)] border border-[var(--lw-jade)]/60 bg-[var(--lw-bg-panel)]/90 text-[11px] font-mono-code text-[var(--lw-jade)] shadow-lg"
								>
									Exit Zen Mode (F11)
								</button>
							</Show>

							<Show when={toastMsg()}>
								{(msg) => (
									<div class="absolute bottom-3 right-4 px-3 py-1.5 rounded-[var(--lw-radius)] border border-[var(--lw-amber)] bg-[var(--lw-menu-bg)] lw-glass text-xs font-mono-code text-[var(--lw-amber)] shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
										{msg()}
									</div>
								)}
							</Show>
						</main>

						<Show when={showTerminal() && !zenMode()}>
							<div
								role="separator"
								aria-orientation="horizontal"
								aria-label="Resize bottom panel"
								onMouseDown={startResizeTerminal}
								class={`lw-resizer-h ${resizingPane() === "terminal" ? "is-dragging" : ""}`}
							/>
							<TerminalPanel
								workspaceRoot={workspaceRoot()}
								heightPx={bottomHeight()}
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
								outputLines={outputLines()}
								onClearOutput={() => setOutputLines([])}
								debugConsoleLines={debugState().consoleOutput ? debugState().consoleOutput.split(/\r?\n/) : debugConsoleLines()}
								onDebugConsoleCmd={async (cmd) => {
									setDebugConsoleLines((prev) => [...prev, `(gdb) ${cmd}`]);
									appendOutput(`[GDB] ${cmd}`);
									await hostRpc.dbgConsoleCmd({ command: cmd });
								}}
								onJumpToDiagnostic={(fp, line, col) =>
									void openFile(fp, line, col)
								}
								onClose={() => setShowTerminal(false)}
							/>
						</Show>
					</div>
				</div>

				{/* Imperial Status Bar */}
				<footer class="min-h-6 py-0.5 px-3 border-t border-[var(--lw-border)] bg-[var(--lw-bg-panel)] lw-glass flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono-code text-[var(--lw-muted)] shrink-0">
					<div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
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
						<button
							type="button"
							onClick={() => {
								setShowTerminal(true);
								setBottomTab("problems");
							}}
							class="hover:text-[var(--lw-amber)] flex items-center gap-1"
							title="Toggle Problems Panel"
						>
							<span>
								{Object.values(diagnosticsMap()).reduce((n, arr) => n + arr.length, 0)} diag
							</span>
						</button>
						<Show when={activeTab()}>
							{(t) => (
								<span class="hidden md:inline">
									PieceTable: {t().stats.pieces} spans · {t().stats.lines} lines
								</span>
							)}
						</Show>
					</div>
					<div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 shrink-0">
						<button
							type="button"
							onClick={() =>
								setIndentWithTabs((t) => {
									if (!t) return true;
									setIndentSize((s) => (s === 4 ? 2 : 4));
									return false;
								})
							}
							class="hover:text-[var(--lw-jade)] hidden sm:inline"
							title="Cycle Indentation (Spaces: 4 -> Tabs -> Spaces: 2)"
						>
							{indentWithTabs() ? "Tabs" : `Spaces: ${indentSize()}`}
						</button>
						<button
							type="button"
							onClick={() => setShowWhitespace((w) => !w)}
							class={`hover:text-[var(--lw-jade)] hidden sm:inline ${showWhitespace() ? "text-[var(--lw-jade)]" : ""}`}
							title="Toggle Whitespace Rendering"
						>
							{showWhitespace() ? "·WS" : "WS"}
						</button>
						<button
							type="button"
							onClick={() => setStickyScroll((s) => !s)}
							class={`hover:text-[var(--lw-jade)] hidden sm:inline ${stickyScroll() ? "text-[var(--lw-jade)]" : ""}`}
							title="Toggle Sticky Scroll Headers"
						>
							Sticky
						</button>
						<button
							type="button"
							onClick={() => setFontSize((s) => (s >= 18 ? 12 : s + 1))}
							class="hover:text-[var(--lw-amber)] hidden sm:inline"
							title="Cycle Editor Font Size (Ctrl+=/Ctrl+-)"
						>
							{Math.round((fontSize() / 13) * 100)}%
						</button>
						<Show when={licenseSnapshot()}>
							{(lic) => (
								<LicenseBadge
									mode={lic().mode}
									trialDaysRemaining={lic().trialDaysRemaining}
									expired={lic().status === "trial-expired" || lic().status === "expired"}
									variant="compact"
									onClick={() => setLicenseModalOpen(true)}
									title={`${lic().statusMessage} — Click to manage License`}
								/>
							)}
						</Show>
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
							v{updateResult()?.currentVersion ?? "0.6.1"}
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
							{cursorPos().cursors > 1 ? ` (${cursorPos().cursors} cursors)` : ""}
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
				isPaidLicensed={isPaidLicensed()}
				onOpenLicenseModal={() => setLicenseModalOpen(true)}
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
				version={updateResult()?.currentVersion ?? "0.6.1"}
				coreVersion={coreVersion()}
				onOpenDocs={() => setDocsModalOpen(true)}
				onClose={() => setAboutModalOpen(false)}
			/>

			<LicenseModal
				open={licenseModalOpen()}
				snapshot={licenseSnapshot()}
				onActivate={async (input) => {
					const res = await hostRpc.licenseActivate(input);
					setLicenseSnapshot(res.result.snapshot);
					applyExtPayload(res.extensionsPayload);
					return res.result;
				}}
				onValidate={async () => {
					const res = await hostRpc.licenseValidate();
					setLicenseSnapshot(res.result.snapshot);
					applyExtPayload(res.extensionsPayload);
					return res.result;
				}}
				onRemove={async (password) => {
					const res = await hostRpc.licenseRemove({ password });
					setLicenseSnapshot(res.result.snapshot);
					applyExtPayload(res.extensionsPayload);
					return res.result;
				}}
				onRevealKey={() => hostRpc.licenseRevealKey()}
				onToast={showToast}
				onClose={() => setLicenseModalOpen(false)}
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
				liveText={aiDiffDraft() ?? activeTab()?.text ?? ""}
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
				onClose={() => {
					setAiDiffDraft(null);
					setDiffModalOpen(false);
				}}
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
