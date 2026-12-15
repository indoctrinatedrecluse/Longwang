import {
	Activity,
	Binary,
	Blocks,
	Bookmark,
	BookOpenText,
	Bot,
	Braces,
	ChevronDown,
	ChevronRight,
	ClipboardList,
	Code2,
	Container,
	Cpu,
	Crosshair,
	Database,
	FileCode2,
	FilePlus2,
	Flame,
	FlaskConical,
	Folder,
	FolderMinus,
	FolderOpen,
	FolderPlus,
	GitBranch,
	GitPullRequest,
	Globe,
	Hash,
	History,
	ListChecks,
	MessageSquareCode,
	PackageCheck,
	Palette,
	Play,
	Radar,
	RefreshCw,
	Regex,
	Search,
	ShieldCheck,
	Sparkles,
	Trash2,
	Waypoints,
	Server,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { isCppSourceOrHeader, isMarkdownFile } from "../../shared/ideTypes";
import type {
	AgentPermissionMode,
	AgyBinaryStatus,
	AiChatMessage,
	AiCredentialView,
	AiPendingApproval,
	AiProviderId,
	AiProviderMeta,
	AiTestConnectionResult,
	AiThreadSummary,
	AiToolCallRecord,
	WorkspaceArchivedChat,
} from "../../shared/aiTypes";
import type {
	ConflictResolutionStrategy,
	ExtensionLogEntry,
	ExtensionResolutionSummary,
	LicenseTier,
	LongwangExtensionRecord,
} from "../../shared/extensionTypes";
import type {
	CppAssemblyResult,
	CppRunConfig,
	DebugSessionState,
	GitRepoSummary,
} from "../../shared/ideTypes";
import type { CppSanitizerPreset } from "../../shared/studioTypes";
import type {
	CppBuildResult,
	CppOutlineResult,
	CppProjectInfo,
	CppSymbolLocation,
	CrdtSnapshotRecord,
	DirEntry,
	PieceTableStats,
	SearchResult,
	WrenEvalResult,
	WrenPreset,
} from "../../shared/rpcSchema";
import type { LongwangTheme } from "../../shared/themeTypes";
import AiChatPanel from "./AiChatPanel";
import AntigravityPanel from "./AntigravityPanel";
import CppKilnPanel from "./CppKilnPanel";
import ExtensionsPanel from "./ExtensionsPanel";
import GitPanel from "./GitPanel";
import ThemesPanel from "./ThemesPanel";
import StudioGate from "./studios/StudioGate";
import GitGhStudioPanel from "./studios/GitGhStudioPanel";
import DebugWatchStudioPanel from "./studios/DebugWatchStudioPanel";
import TestExplorerPanel from "./studios/TestExplorerPanel";
import CmakeDepsPanel from "./studios/CmakeDepsPanel";
import PerfProfilerPanel from "./studios/PerfProfilerPanel";
import ApiClientPanel from "./studios/ApiClientPanel";
import DbBrowserPanel from "./studios/DbBrowserPanel";
import BinaryInspectorPanel from "./studios/BinaryInspectorPanel";
import CodeLensPanel from "./studios/CodeLensPanel";
import TaskRunnerPanel from "./studios/TaskRunnerPanel";
import BookmarksPanel from "./studios/BookmarksPanel";
import MarkdownPreviewPanel from "./studios/MarkdownPreviewPanel";
import RegexSandboxPanel from "./studios/RegexSandboxPanel";
import StructuredDataPanel from "./studios/StructuredDataPanel";
import SnippetVaultPanel from "./studios/SnippetVaultPanel";
import ClipboardDiffPanel from "./studios/ClipboardDiffPanel";
import EncodingHashPanel from "./studios/EncodingHashPanel";
import EnvSecretsPanel from "./studios/EnvSecretsPanel";
import PortProcessPanel from "./studios/PortProcessPanel";
import DockerWorkbenchPanel from "./studios/DockerWorkbenchPanel";
import CppDiagnosticsProPanel from "./studios/CppDiagnosticsProPanel";
import DiagramShaderStudioPanel from "./studios/DiagramShaderStudioPanel";
import InfraOpsStudioPanel from "./studios/InfraOpsStudioPanel";
import HistoryAuditCommunityPanel from "./studios/HistoryAuditCommunityPanel";

export type SidebarTab =
	| "explorer"
	| "cpp"
	| "git"
	| "gh-studio"
	| "debug-studio"
	| "test-explorer"
	| "cmake-presets"
	| "perf-profiler"
	| "api-client"
	| "db-browser"
	| "binary-inspector"
	| "code-lens"
	| "task-runner"
	| "bookmarks"
	| "markdown-preview"
	| "regex-sandbox"
	| "structured-data"
	| "snippet-vault"
	| "clipboard-diff"
	| "encoding-tools"
	| "env-studio"
	| "port-process"
	| "docker-studio"
	| "cpp-diagnostics"
	| "diagram-shader"
	| "infra-ops"
	| "timeline-audit"
	| "ai"
	| "antigravity"
	| "search"
	| "wren"
	| "crdt"
	| "extensions"
	| "themes";

export interface SidebarProps {
	activeTab: SidebarTab;
	onSelectTab: (tab: SidebarTab) => void;
	widthPx?: number;
	workspaceRoot: string;
	activeFile: string | null;
	activeText: string;
	cursorLine: number;
	activeIsCpp: boolean;
	sanitizerPreset: CppSanitizerPreset;
	onSelectSanitizerPreset: (preset: CppSanitizerPreset) => void;
	onApplyActiveText: (newText: string) => void;
	onJumpLine: (line: number) => void;
	hasStudioSlot: (slotId: string) => boolean;
	isPaidLicensed?: boolean;
	onOpenLicenseModal?: () => void;
	onRunInTerminal: (command: string, cwd: string) => Promise<void>;
	onToast: (msg: string) => void;
	pieceStats: PieceTableStats | null;
	loroMeta: { opCount: number; frontiersCount: number; peerId: string };
	snapshots: CrdtSnapshotRecord[];
	wrenPresets: WrenPreset[];
	cppInfo: CppProjectInfo | null;
	cppOutline: CppOutlineResult | null;
	cppBuildResult: CppBuildResult | null;
	cppBuilding: boolean;
	extensions: LongwangExtensionRecord[];
	extensionLogs: ExtensionLogEntry[];
	userExtDir: string;
	extensionResolution: ExtensionResolutionSummary;
	preferredCompilerId: string;
	cppStandard: "c++23" | "c++20" | "c++17";
	cppExtensionEnabled: boolean;
	gdbExtensionEnabled: boolean;
	explorerExtensionEnabled: boolean;
	gitExtensionEnabled: boolean;
	debugState: DebugSessionState;
	breakpoints: Array<{ filePath: string; line: number }>;
	gitSummary: GitRepoSummary | null;
	themes: LongwangTheme[];
	activeThemeId: string;
	themesDir: string;
	onOpenWorkspacePicker: () => void;
	onOpenFile: (path: string, line?: number, col?: number) => void;
	onCreateEntry: (parentDir: string, isDir: boolean) => void;
	onDeleteEntry: (path: string) => Promise<void>;
	onLoadDir: (dirPath: string) => Promise<DirEntry[]>;
	onSearchWorkspace: (
		query: string,
		caseSensitive: boolean,
		useRegex: boolean,
	) => Promise<SearchResult>;
	onRunWren: (script: string) => Promise<WrenEvalResult>;
	onSaveWrenPreset: (name: string, script: string) => Promise<void>;
	onCreateSnapshot: (label: string) => Promise<void>;
	onRestoreSnapshot: (snapshot: CrdtSnapshotRecord) => void;
	onSelectCompiler: (compilerId: string) => void;
	onSelectCppStandard: (std: "c++23" | "c++20" | "c++17") => void;
	onCppBuild: (
		config: "Debug" | "Release" | "RelWithDebInfo",
		target?: string,
	) => Promise<void>;
	onCppClean: () => Promise<void>;
	onCppTest: () => Promise<void>;
	onCppRunSingle: () => Promise<void>;
	onCppFormat: () => Promise<void>;
	onCppSwitchCompanion: () => Promise<void>;
	onCppCreateCompanion: () => Promise<void>;
	onCppScaffold: (projectName: string) => Promise<void>;
	onWriteClangFormat: (
		style: "LLVM" | "Google" | "Chromium" | "Microsoft",
	) => Promise<void>;
	onSearchCppSymbol: (symbol: string) => Promise<CppSymbolLocation[]>;
	onRunExecutableInPty: (exePath: string, args: string) => Promise<void>;
	onStartDebug: () => Promise<void>;
	onStartDebugConfig: () => Promise<void>;
	onDebugAction: (
		action: "continue" | "stepOver" | "stepInto" | "stepOut" | "stop",
	) => Promise<void>;
	onDebugEval: (expr: string) => Promise<string>;
	onDebugConsoleCmd: (cmd: string) => Promise<void>;
	onRemoveBreakpoint: (filePath: string, line: number) => void;
	onClearBreakpoints: () => void;
	cppRunConfigs: CppRunConfig[];
	activeCppRunConfigId: string;
	onSelectCppRunConfig: (id: string) => void;
	onSaveCppRunConfig: (config: CppRunConfig) => Promise<void>;
	onDeleteCppRunConfig: (id: string) => Promise<void>;
	onUnifiedCppRun: () => Promise<void>;
	onExploreCpp: (
		mode: "assembly" | "preprocessed",
		optLevel: "-O0" | "-O1" | "-O2" | "-O3",
	) => Promise<CppAssemblyResult>;
	onRefreshGit: () => Promise<void>;
	onStageGit: (relPath: string) => Promise<void>;
	onUnstageGit: (relPath: string) => Promise<void>;
	onCommitGit: (message: string) => Promise<void>;
	onDiffGitFile: (absPath: string) => void;
	onOpenExtensionManager: () => void;
	onToggleExtension: (id: string, enabled: boolean) => Promise<void>;
	onSetExtensionStrategy: (strategy: ConflictResolutionStrategy) => Promise<void>;
	onPinExtensionConflict: (conflictKey: string, winnerId: string | null) => Promise<void>;
	onSetExtensionLicense: (
		id: string,
		entitled: boolean,
		tier?: LicenseTier,
	) => Promise<void>;
	onRunExtension: (id: string) => Promise<{ ok: boolean; output: string }>;
	onCreateSampleExtension: (name: string) => Promise<void>;
	onRescanExtensions: () => Promise<void>;
	onSelectTheme: (theme: LongwangTheme) => void;
	onPreviewTheme: (theme: LongwangTheme) => void;
	onSaveCustomTheme: (theme: LongwangTheme) => Promise<void>;
	onImportTheme: () => Promise<void>;
	// AI Oracle & Antigravity ACP props
	aiExtensionEnabled: boolean;
	acpExtensionEnabled: boolean;
	aiCatalog: AiProviderMeta[];
	aiCredentials: AiCredentialView[];
	aiThreads: AiThreadSummary[];
	activeAiThreadId: string;
	activeAcpThreadId: string;
	aiMessages: AiChatMessage[];
	acpMessages: AiChatMessage[];
	aiStreaming: boolean;
	acpStreaming: boolean;
	aiStreamingText: string;
	acpStreamingText: string;
	aiStreamingReasoning: string;
	acpStreamingReasoning: string;
	aiLiveToolCalls: AiToolCallRecord[];
	acpLiveToolCalls: AiToolCallRecord[];
	aiPendingApprovals: AiPendingApproval[];
	acpBinaryStatus: AgyBinaryStatus | null;
	aiArchivedStorageDir: string;
	aiArchivedChats: WorkspaceArchivedChat[];
	acpArchivedStorageDir: string;
	acpArchivedChats: WorkspaceArchivedChat[];
	onLoadAiArchivedHistory: (providerId: AiProviderId) => Promise<void>;
	onOpenAiArchivedChat: (providerId: AiProviderId, threadId: string) => Promise<void>;
	onDeleteAiArchivedChat: (providerId: AiProviderId, threadId: string) => Promise<void>;
	onNewAiThread: (providerId: AiProviderId, modelId: string, mode: AgentPermissionMode) => Promise<void>;
	onLoadAcpArchivedHistory: () => Promise<void>;
	onOpenAcpArchivedChat: (threadId: string) => Promise<void>;
	onDeleteAcpArchivedChat: (threadId: string) => Promise<void>;
	onNewAcpThread: (mode: AgentPermissionMode) => Promise<void>;
	onOpenAiVault: () => void;
	onFetchAiModels: (providerId: AiProviderId) => Promise<AiTestConnectionResult>;
	onSendAi: (params: {
		providerId: AiProviderId;
		modelId: string;
		mode: AgentPermissionMode;
		prompt: string;
		includeHistoryContext: boolean;
		includeFileContext: boolean;
	}) => Promise<void>;
	onAbortAi: () => void;
	onSendAcp: (params: {
		mode: AgentPermissionMode;
		prompt: string;
		includeHistoryContext: boolean;
		includeFileContext: boolean;
	}) => Promise<void>;
	onAbortAcp: () => void;
	onApproveAgentTool: (source: "ai" | "acp", approvalId: string, approved: boolean) => void;
	onRefreshAcpBinary: () => Promise<void>;
	onPickAcpBinary: () => Promise<void>;
	onLaunchAcpLogin: () => Promise<{ ok: boolean; message: string }>;
	onInsertAiCode?: (code: string) => void;
	onApplyDiffAiCode?: (code: string) => void;
	onInspectAiWriteDiff?: (write: import("../../shared/aiTypes").AiWriteRecord) => void;
	onReviewAiRunWrites?: (writes: import("../../shared/aiTypes").AiWriteRecord[]) => void;
	onRunCppFile?: (path: string) => void;
	onDebugCppFile?: (path: string) => void;
	onOpenMarkdownPreview?: (path: string) => void;
	inlineAiEnabled: boolean;
	onToggleInlineAi: (
		enabled: boolean,
		providerId: AiProviderId,
		modelId: string,
	) => void;
	onInlineAiConfigChange: (providerId: AiProviderId, modelId: string) => void;
}

export default function Sidebar(props: SidebarProps) {
	const [rootEntries, setRootEntries] = createSignal<DirEntry[]>([]);
	const [childrenMap, setChildrenMap] = createSignal<Record<string, DirEntry[]>>(
		{},
	);
	const [expandedDirs, setExpandedDirs] = createSignal<Record<string, boolean>>(
		{},
	);
	const [explorerFilter, setExplorerFilter] = createSignal("");
	const [explorerCtx, setExplorerCtx] = createSignal<{ entry: DirEntry; x: number; y: number } | null>(null);

	onMount(() => {
		const closeCtx = () => setExplorerCtx(null);
		window.addEventListener("click", closeCtx);
		onCleanup(() => window.removeEventListener("click", closeCtx));
	});

	function gitBadgeForPath(absPath: string): { code: string; colorClass: string } | null {
		const summary = props.gitSummary;
		if (!summary || !summary.isRepo) return null;
		const normRoot = props.workspaceRoot.replace(/\\/g, "/").replace(/\/+$/, "");
		const norm = absPath.replace(/\\/g, "/");
		const rel = norm.toLowerCase().startsWith(`${normRoot.toLowerCase()}/`)
			? norm.slice(normRoot.length + 1)
			: norm;
		const match = summary.files.find(
			(c) => c.path.replace(/\\/g, "/").toLowerCase() === rel.toLowerCase(),
		);
		if (!match) return null;
		const code = match.untracked
			? "U"
			: (match.worktreeStatus && match.worktreeStatus !== " "
					? match.worktreeStatus
					: match.indexStatus) || "M";
		if (code === "?" || code === "A") {
			return { code: code === "?" ? "U" : "A", colorClass: "text-emerald-400" };
		}
		if (code === "D") {
			return { code: "D", colorClass: "text-rose-400" };
		}
		return { code: "M", colorClass: "text-amber-400" };
	}

	async function revealActiveInExplorer() {
		if (!props.activeFile || !props.workspaceRoot) return;
		const normRoot = props.workspaceRoot.replace(/\\/g, "/").replace(/\/+$/, "");
		const normFile = props.activeFile.replace(/\\/g, "/");
		if (!normFile.toLowerCase().startsWith(`${normRoot.toLowerCase()}/`)) return;
		const relParts = normFile.slice(normRoot.length + 1).split("/");
		relParts.pop();
		let cur = props.workspaceRoot;
		const sep = props.workspaceRoot.includes("\\") ? "\\" : "/";
		for (const part of relParts) {
			cur = `${cur.replace(/[\\/]+$/, "")}${sep}${part}`;
			if (!childrenMap()[cur]) {
				const loaded = await props.onLoadDir(cur);
				setChildrenMap((prev) => ({ ...prev, [cur]: loaded }));
			}
			setExpandedDirs((prev) => ({ ...prev, [cur]: true }));
		}
	}

	// Search state
	const [searchQuery, setSearchQuery] = createSignal("");
	const [caseSensitive, setCaseSensitive] = createSignal(false);
	const [useRegex, setUseRegex] = createSignal(false);
	const [searchResult, setSearchResult] = createSignal<SearchResult | null>(
		null,
	);
	const [searching, setSearching] = createSignal(false);

	// Wren state
	const [wrenScript, setWrenScript] = createSignal("");
	const [wrenPresetName, setWrenPresetName] = createSignal("");
	const [wrenResult, setWrenResult] = createSignal<WrenEvalResult | null>(null);
	const [wrenRunning, setWrenRunning] = createSignal(false);

	// CRDT snapshot label
	const [snapshotLabel, setSnapshotLabel] = createSignal("");

	async function refreshTree() {
		if (!props.workspaceRoot) return;
		const entries = await props.onLoadDir(props.workspaceRoot);
		setRootEntries(entries);
		setChildrenMap({});
		setExpandedDirs({});
	}

	createEffect(() => {
		const root = props.workspaceRoot;
		if (root) {
			void refreshTree();
		}
	});

	createEffect(() => {
		const presets = props.wrenPresets;
		if (presets.length > 0 && !wrenScript()) {
			setWrenScript(presets[0].script);
		}
	});

	async function toggleDir(entry: DirEntry) {
		const currentlyOpen = !!expandedDirs()[entry.path];
		if (currentlyOpen) {
			setExpandedDirs((prev) => ({ ...prev, [entry.path]: false }));
			return;
		}
		if (!childrenMap()[entry.path]) {
			const sub = await props.onLoadDir(entry.path);
			setChildrenMap((prev) => ({ ...prev, [entry.path]: sub }));
		}
		setExpandedDirs((prev) => ({ ...prev, [entry.path]: true }));
	}

	async function handleSearchSubmit(e: Event) {
		e.preventDefault();
		if (!searchQuery().trim()) return;
		setSearching(true);
		try {
			const res = await props.onSearchWorkspace(
				searchQuery(),
				caseSensitive(),
				useRegex(),
			);
			setSearchResult(res);
		} finally {
			setSearching(false);
		}
	}

	async function handleRunWren() {
		setWrenRunning(true);
		try {
			const res = await props.onRunWren(wrenScript());
			setWrenResult(res);
		} finally {
			setWrenRunning(false);
		}
	}

	async function handleSnapshotSubmit(e: Event) {
		e.preventDefault();
		const label =
			snapshotLabel().trim() || `Pearl ${new Date().toLocaleTimeString()}`;
		await props.onCreateSnapshot(label);
		setSnapshotLabel("");
	}

	function renderTreeEntries(entries: DirEntry[], depth: number) {
		const q = explorerFilter().trim().toLowerCase();
		const filtered = q
			? entries.filter(
					(e) => e.isDir || e.name.toLowerCase().includes(q) || e.path.toLowerCase().includes(q),
				)
			: entries;
		return (
			<For each={filtered}>
				{(entry) => {
					const isOpen = () => !!expandedDirs()[entry.path];
					const isActive = () => props.activeFile === entry.path;
					const badge = () => (entry.isDir ? null : gitBadgeForPath(entry.path));
					return (
						<div>
							<div class="group flex items-center pr-1">
								<button
									type="button"
									onClick={() =>
										entry.isDir
											? void toggleDir(entry)
											: props.onOpenFile(entry.path)
									}
									onContextMenu={(e) => {
										e.preventDefault();
										setExplorerCtx({ entry, x: e.clientX, y: e.clientY });
									}}
									style={{ "padding-left": `${depth * 14 + 8}px` }}
									class={`flex-1 min-w-0 flex items-center gap-1.5 py-1 pr-1 text-left text-xs truncate transition-colors rounded ${
										isActive()
											? "bg-[color-mix(in_srgb,var(--lw-jade)_18%,transparent)] text-[var(--lw-jade)] font-medium"
											: badge()
												? `${badge()!.colorClass} hover:bg-[var(--lw-bg-elevated)]`
												: "text-[var(--lw-text)] hover:bg-[var(--lw-bg-elevated)]"
									}`}
									title={entry.path}
								>
									<Show
										when={entry.isDir}
										fallback={
											<FileCode2 class="w-3.5 h-3.5 shrink-0 text-[var(--lw-muted)]" />
										}
									>
										{isOpen() ? (
											<ChevronDown class="w-3.5 h-3.5 shrink-0 text-[var(--lw-muted)]" />
										) : (
											<ChevronRight class="w-3.5 h-3.5 shrink-0 text-[var(--lw-muted)]" />
										)}
										{isOpen() ? (
											<FolderOpen class="w-3.5 h-3.5 shrink-0 text-[var(--lw-amber)]" />
										) : (
											<Folder class="w-3.5 h-3.5 shrink-0 text-[var(--lw-amber)]" />
										)}
									</Show>
									<span class="truncate flex-1">{entry.name}</span>
									<Show when={badge()}>
										{(b) => (
											<span class={`text-[9.5px] font-mono-code font-bold shrink-0 ${b().colorClass}`}>
												{b().code}
											</span>
										)}
									</Show>
								</button>
								<button
									type="button"
									title={`Delete ${entry.name}`}
									aria-label={`Delete ${entry.name}`}
									onClick={() => void props.onDeleteEntry(entry.path)}
									class="p-0.5 rounded opacity-0 group-hover:opacity-70 hover:!opacity-100 hover:text-[var(--lw-cinnabar)]"
								>
									<Trash2 class="w-3 h-3" />
								</button>
							</div>
							<Show when={entry.isDir && isOpen() && childrenMap()[entry.path]}>
								{renderTreeEntries(childrenMap()[entry.path], depth + 1)}
							</Show>
						</div>
					);
				}}
			</For>
		);
	}

	const navItems: Array<{ id: SidebarTab; label: string; icon: any }> = [
		{ id: "explorer", label: "Palace Explorer (檔案)", icon: FolderOpen },
		{ id: "cpp", label: "Dragon Kiln C/C++23 IDE (龍窯)", icon: Flame },
		{ id: "git", label: "East Sea Git SCM (版控)", icon: GitBranch },
		{ id: "gh-studio", label: "Git & GitHub CLI (gh run watch) Studio (雲帆)", icon: GitPullRequest },
		{ id: "debug-studio", label: "Debugging & Variable Watch Studio Pro (玄鏡)", icon: Crosshair },
		{ id: "test-explorer", label: "CTest & Polyglot Test Explorer (試劍)", icon: FlaskConical },
		{ id: "cmake-presets", label: "CMake Presets & C++ Packages (匯流)", icon: PackageCheck },
		{ id: "perf-profiler", label: "Performance & -ftime-trace Profiler (風火)", icon: Activity },
		{ id: "api-client", label: "REST / WebSocket API Scratchpad (傳書)", icon: Globe },
		{ id: "db-browser", label: "SQLite / CSV / DuckDB Studio (數海)", icon: Database },
		{ id: "binary-inspector", label: "PE / ELF Binary & Hex Inspector (金石)", icon: Binary },
		{ id: "code-lens", label: "Git Blame, Complexity & TODO Radar (玄鑑)", icon: Radar },
		{ id: "task-runner", label: "Task Runner & Build Script Matrix (列陣)", icon: ListChecks },
		{ id: "bookmarks", label: "Workspace Bookmarks & Pins Studio (書籤)", icon: Bookmark },
		{ id: "markdown-preview", label: "Live Markdown Preview & TOC Studio (閣覽)", icon: BookOpenText },
		{ id: "regex-sandbox", label: "Regex Sandbox & Replace Workshop (正則)", icon: Regex },
		{ id: "structured-data", label: "JSON / YAML / Config Tree Studio (玉簡)", icon: Braces },
		{ id: "snippet-vault", label: "Custom Snippet Vault & Templates (秘笈)", icon: Code2 },
		{ id: "clipboard-diff", label: "Clipboard Ring & Text Diff Studio (雙璧)", icon: ClipboardList },
		{ id: "encoding-tools", label: "Encoder, Crypto Hash & JWT Tools (天算)", icon: Hash },
		{ id: "env-studio", label: "Workspace .env & Secrets Studio (秘鑰)", icon: ShieldCheck },
		{ id: "port-process", label: "Local Ports & Process Monitor (海脈)", icon: Cpu },
		{ id: "docker-studio", label: "Docker & Container Workbench (方舟)", icon: Container },
		{ id: "cpp-diagnostics", label: "C++23 Pro Diagnostics, ASan, Modules & vcpkg (診脈)", icon: ShieldCheck },
		{ id: "diagram-shader", label: "Diagrams, OpenAPI & GLSL Shader Studio (光影)", icon: Waypoints },
		{ id: "infra-ops", label: "SSH / SFTP, Cron & Log Tail Ops (遠馭)", icon: Server },
		{ id: "timeline-audit", label: "Local History, Deps Audit, GH PRs & LSP (鑑今)", icon: History },
		{ id: "ai", label: "Longwang Oracle BYOK AI Chat (天機)", icon: MessageSquareCode },
		{ id: "antigravity", label: "Antigravity ACP Agent (天行)", icon: Bot },
		{ id: "search", label: "C++23 Sea Search (尋龍)", icon: Search },
		{ id: "wren", label: "Wren Oracles (神文)", icon: Sparkles },
		{ id: "crdt", label: "Night-Pearl CRDT & Piece Table (明珠)", icon: History },
		{ id: "extensions", label: "Extension Packs & DLLs (.lwext)", icon: Blocks },
		{ id: "themes", label: "Theme Studio (.lwtheme)", icon: Palette },
	];

	const workspaceName = () => {
		const parts = props.workspaceRoot.split(/[/\\]/).filter(Boolean);
		return parts[parts.length - 1] ?? props.workspaceRoot;
	};

	const paidStudioTabs = new Set<SidebarTab>([
		"git",
		"gh-studio",
		"debug-studio",
		"test-explorer",
		"cmake-presets",
		"perf-profiler",
		"api-client",
		"db-browser",
		"binary-inspector",
		"code-lens",
		"task-runner",
		"bookmarks",
		"markdown-preview",
		"regex-sandbox",
		"structured-data",
		"snippet-vault",
		"clipboard-diff",
		"encoding-tools",
		"env-studio",
		"port-process",
		"docker-studio",
		"cpp-diagnostics",
		"diagram-shader",
		"infra-ops",
		"timeline-audit",
		"ai",
		"antigravity",
	]);

	return (
		<aside class="flex h-full shrink-0 border-r border-[var(--lw-border)] bg-[var(--lw-bg-panel)] lw-glass">
			<nav
				aria-label="Workbench panels"
				class="w-11 flex flex-col items-center py-2 gap-1.5 border-r border-[var(--lw-border)] bg-[var(--lw-bg-void)] overflow-y-auto lw-scroll shrink-0"
			>
				<For each={navItems}>
					{(item) => {
						const Icon = item.icon;
						const active = () => props.activeTab === item.id;
						const isTrialLocked = () =>
							props.isPaidLicensed === false && paidStudioTabs.has(item.id);
						return (
							<button
								type="button"
								title={isTrialLocked() ? `${item.label} [Paid License Required]` : item.label}
								aria-label={item.label}
								aria-pressed={active()}
								onClick={() => props.onSelectTab(item.id)}
								class={`relative w-8 h-8 shrink-0 rounded-md flex items-center justify-center transition-colors ${
									active()
										? item.id === "cpp"
											? "bg-[color-mix(in_srgb,var(--lw-amber)_20%,transparent)] text-[var(--lw-amber)] border border-[color-mix(in_srgb,var(--lw-amber)_45%,transparent)]"
											: "bg-[color-mix(in_srgb,var(--lw-jade)_18%,transparent)] text-[var(--lw-jade)] border border-[color-mix(in_srgb,var(--lw-jade)_40%,transparent)]"
										: isTrialLocked()
											? "text-[var(--lw-muted)]/60 hover:text-[var(--lw-amber)] hover:bg-[var(--lw-bg-elevated)]"
											: "text-[var(--lw-muted)] hover:text-[var(--lw-text)] hover:bg-[var(--lw-bg-elevated)]"
								}`}
							>
								<Icon class="w-4 h-4" />
								<Show when={isTrialLocked()}>
									<span
										class="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[var(--lw-amber)]/85"
										aria-hidden="true"
									/>
								</Show>
							</button>
						);
					}}
				</For>
			</nav>

			<div
				style={{
					width: `${Math.max(220, Math.min(640, props.widthPx ?? 304))}px`,
				}}
				class="max-w-[75vw] flex flex-col min-w-0 h-full overflow-hidden"
			>
				<Show when={props.activeTab === "explorer"}>
					<div class="px-3 py-2 border-b border-[var(--lw-border)] flex flex-wrap items-center justify-between gap-2">
						<div class="min-w-0">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
								East Sea Workspace
							</div>
							<div class="text-xs font-semibold truncate" title={props.workspaceRoot}>
								{workspaceName()}
							</div>
						</div>
						<div class="flex items-center gap-1 shrink-0">
							<button
								type="button"
								title="New File"
								aria-label="New File"
								onClick={() => props.onCreateEntry(props.workspaceRoot, false)}
								class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
							>
								<FilePlus2 class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="New Folder"
								aria-label="New Folder"
								onClick={() => props.onCreateEntry(props.workspaceRoot, true)}
								class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
							>
								<FolderPlus class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="Reveal Active File"
								aria-label="Reveal Active File"
								onClick={() => void revealActiveInExplorer()}
								class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
							>
								<Crosshair class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="Collapse All Folders"
								aria-label="Collapse All Folders"
								onClick={() => setExpandedDirs({})}
								class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-amber)]"
							>
								<FolderMinus class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="Refresh Tree"
								aria-label="Refresh Tree"
								onClick={() => void refreshTree()}
								class="p-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
							>
								<RefreshCw class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="Open Folder"
								onClick={props.onOpenWorkspacePicker}
								class="px-2 py-0.5 text-[11px] rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-text)]"
							>
								Open
							</button>
						</div>
					</div>
					<div class="px-2 py-1.5 border-b border-[var(--lw-border)]/60">
						<input
							type="text"
							value={explorerFilter()}
							onInput={(e) => setExplorerFilter(e.currentTarget.value)}
							placeholder="Filter files by name…"
							class="w-full px-2 py-1 text-[11px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] outline-none focus:border-[var(--lw-jade)]"
						/>
					</div>
					<div class="flex-1 overflow-y-auto lw-scroll py-1.5 px-1">
						{renderTreeEntries(rootEntries(), 0)}
					</div>
					<Show when={explorerCtx()}>
						{(ctx) => (
							<div
								onClick={(e) => e.stopPropagation()}
								style={{ left: `${ctx().x}px`, top: `${ctx().y}px` }}
								class="fixed z-[95] w-60 rounded-[var(--lw-radius)] border border-[var(--lw-menu-border)] bg-[var(--lw-menu-bg)] py-1 shadow-2xl text-xs backdrop-blur-xl"
							>
								<Show when={!ctx().entry.isDir}>
									<button
										type="button"
										onClick={() => {
											props.onOpenFile(ctx().entry.path);
											setExplorerCtx(null);
										}}
										class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)]"
									>
										Open File
									</button>
								</Show>
								<Show when={!ctx().entry.isDir && isCppSourceOrHeader(ctx().entry.path)}>
									<div class="my-1 border-t border-[var(--lw-border)]/60" />
									<Show when={props.onRunCppFile}>
										<button
											type="button"
											onClick={() => {
												props.onRunCppFile?.(ctx().entry.path);
												setExplorerCtx(null);
											}}
											class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] text-[var(--lw-amber)]"
										>
											Run C/C++ File (Dragon Kiln)
										</button>
									</Show>
									<Show when={props.onDebugCppFile}>
										<button
											type="button"
											onClick={() => {
												props.onDebugCppFile?.(ctx().entry.path);
												setExplorerCtx(null);
											}}
											class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] text-rose-400"
										>
											Debug C/C++ File (GDB/MI)
										</button>
									</Show>
								</Show>
								<Show when={!ctx().entry.isDir && isMarkdownFile(ctx().entry.path) && props.onOpenMarkdownPreview}>
									<div class="my-1 border-t border-[var(--lw-border)]/60" />
									<button
										type="button"
										onClick={() => {
											props.onOpenMarkdownPreview?.(ctx().entry.path);
											setExplorerCtx(null);
										}}
										class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] text-[var(--lw-jade)]"
									>
										Render Markdown Side-by-Side
									</button>
								</Show>
								<div class="my-1 border-t border-[var(--lw-border)]/60" />
								<button
									type="button"
									onClick={() => {
										void navigator.clipboard?.writeText(ctx().entry.path);
										props.onToast(`Copied path: ${ctx().entry.name}`);
										setExplorerCtx(null);
									}}
									class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)]"
								>
									Copy Full Path
								</button>
								<button
									type="button"
									onClick={() => {
										void props.onDeleteEntry(ctx().entry.path);
										setExplorerCtx(null);
									}}
									class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] text-rose-400"
								>
									Delete
								</button>
							</div>
						)}
					</Show>
				</Show>

				<Show when={props.activeTab === "cpp"}>
					<CppKilnPanel
						activeFile={props.activeFile}
						activeText={props.activeText}
						activeIsCpp={props.activeIsCpp}
						cppExtensionEnabled={props.cppExtensionEnabled}
						gdbExtensionEnabled={props.gdbExtensionEnabled}
						explorerExtensionEnabled={props.explorerExtensionEnabled}
						cppInfo={props.cppInfo}
						cppOutline={props.cppOutline}
						cppBuildResult={props.cppBuildResult}
						cppBuilding={props.cppBuilding}
						preferredCompilerId={props.preferredCompilerId}
						onSelectCompiler={props.onSelectCompiler}
						cppStandard={props.cppStandard}
						onSelectCppStandard={props.onSelectCppStandard}
						sanitizerPreset={props.sanitizerPreset}
						onSelectSanitizerPreset={props.onSelectSanitizerPreset}
						onApplyActiveText={props.onApplyActiveText}
						debugState={props.debugState}
						breakpoints={props.breakpoints}
						runConfigs={props.cppRunConfigs}
						activeRunConfigId={props.activeCppRunConfigId}
						onSelectRunConfig={props.onSelectCppRunConfig}
						onSaveRunConfig={props.onSaveCppRunConfig}
						onDeleteRunConfig={props.onDeleteCppRunConfig}
						onUnifiedRun={props.onUnifiedCppRun}
						onStartDebug={props.onStartDebug}
						onStartDebugConfig={props.onStartDebugConfig}
						onDebugAction={props.onDebugAction}
						onDebugEval={props.onDebugEval}
						onDebugConsoleCmd={props.onDebugConsoleCmd}
						onRemoveBreakpoint={props.onRemoveBreakpoint}
						onClearBreakpoints={props.onClearBreakpoints}
						workspaceRoot={props.workspaceRoot}
						onExploreCpp={props.onExploreCpp}
						onOpenExtensionManager={props.onOpenExtensionManager}
						onOpenFile={props.onOpenFile}
						onCppBuild={props.onCppBuild}
						onCppClean={props.onCppClean}
						onCppTest={props.onCppTest}
						onCppRunSingle={props.onCppRunSingle}
						onCppFormat={props.onCppFormat}
						onCppSwitchCompanion={props.onCppSwitchCompanion}
						onCppCreateCompanion={props.onCppCreateCompanion}
						onCppScaffold={props.onCppScaffold}
						onWriteClangFormat={props.onWriteClangFormat}
						onSearchCppSymbol={props.onSearchCppSymbol}
						onRunExecutableInPty={props.onRunExecutableInPty}
					/>
				</Show>

				<Show when={props.activeTab === "git"}>
					<StudioGate
						enabled={props.gitExtensionEnabled}
						extensionId="longwang.ui-git-workbench"
						title="East Sea Git SCM Workbench"
						description="Stage, unstage, diff, commit & branch log via real git CLI."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<GitPanel
							workspaceRoot={props.workspaceRoot}
							summary={props.gitSummary}
							onRefresh={props.onRefreshGit}
							onStage={props.onStageGit}
							onUnstage={props.onUnstageGit}
							onCommit={props.onCommitGit}
							onOpenFile={(p) => props.onOpenFile(p)}
							onDiffFile={props.onDiffGitFile}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "search"}>
					<div class="p-3 border-b border-[var(--lw-border)] space-y-2">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
							C++23 Multi-Threaded Search
						</div>
						<form onSubmit={handleSearchSubmit} class="space-y-2">
							<input
								type="search"
								value={searchQuery()}
								onInput={(e) => setSearchQuery(e.currentTarget.value)}
								placeholder="Search across workspace..."
								aria-label="Search workspace"
								class="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
							/>
							<div class="flex items-center justify-between gap-2">
								<div class="flex items-center gap-1.5">
									<button
										type="button"
										onClick={() => setCaseSensitive((v) => !v)}
										class={`px-1.5 py-0.5 text-[11px] font-mono-code rounded border ${
											caseSensitive()
												? "border-[var(--lw-jade)] text-[var(--lw-jade)] bg-[color-mix(in_srgb,var(--lw-jade)_15%,transparent)]"
												: "border-[var(--lw-border)] text-[var(--lw-muted)]"
										}`}
										title="Match Case"
									>
										Aa
									</button>
									<button
										type="button"
										onClick={() => setUseRegex((v) => !v)}
										class={`px-1.5 py-0.5 text-[11px] font-mono-code rounded border ${
											useRegex()
												? "border-[var(--lw-jade)] text-[var(--lw-jade)] bg-[color-mix(in_srgb,var(--lw-jade)_15%,transparent)]"
												: "border-[var(--lw-border)] text-[var(--lw-muted)]"
										}`}
										title="ECMAScript Regex"
									>
										.*
									</button>
								</div>
								<button
									type="submit"
									disabled={searching()}
									class="px-2.5 py-1 text-xs font-medium rounded bg-[var(--lw-jade)] text-[#041014] hover:opacity-90 disabled:opacity-50"
								>
									{searching() ? "Scanning..." : "Search"}
								</button>
							</div>
						</form>
					</div>
					<div class="flex-1 overflow-y-auto lw-scroll p-2 space-y-1">
						<Show when={searchResult()}>
							{(res) => (
								<>
									<div class="text-[11px] text-[var(--lw-muted)] px-1 pb-1 border-b border-[var(--lw-border)]">
										{res().matchesTotal} matches across {res().filesScanned} files in{" "}
										<span class="text-[var(--lw-jade)] font-mono-code">
											{res().elapsedMs}ms
										</span>
									</div>
									<Show when={res().error}>
										<div class="p-2 text-xs text-rose-400 font-mono-code">
											{res().error}
										</div>
									</Show>
									<For each={res().matches}>
										{(m) => (
											<button
												type="button"
												onClick={() =>
													props.onOpenFile(
														`${props.workspaceRoot}/${m.path}`.replace(/\//g, "\\"),
														m.line,
														m.col,
													)
												}
												class="w-full text-left p-1.5 rounded hover:bg-[var(--lw-bg-elevated)] transition-colors"
											>
												<div class="flex items-center justify-between text-[11px] font-medium text-[var(--lw-jade)] truncate">
													<span class="truncate">{m.path}</span>
													<span class="text-[var(--lw-muted)] shrink-0 ml-1">
														:{m.line}
													</span>
												</div>
												<div class="text-[11px] font-mono-code text-[var(--lw-muted)] truncate">
													{m.preview}
												</div>
											</button>
										)}
									</For>
								</>
							)}
						</Show>
					</div>
				</Show>

				<Show when={props.activeTab === "wren"}>
					<div class="p-3 border-b border-[var(--lw-border)] space-y-2">
						<div class="flex items-center justify-between">
							<span class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
								Wren Oracles · VM 0.4.0
							</span>
							<button
								type="button"
								disabled={wrenRunning()}
								onClick={() => void handleRunWren()}
								class="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-[var(--lw-jade)] text-[#041014] hover:opacity-90 disabled:opacity-50"
							>
								<Play class="w-3 h-3" />
								{wrenRunning() ? "Running" : "Invoke"}
							</button>
						</div>
						<select
							aria-label="Wren macro preset"
							onChange={(e) => {
								const chosen = props.wrenPresets.find(
									(p) => p.id === e.currentTarget.value,
								);
								if (chosen) setWrenScript(chosen.script);
							}}
							class="w-full px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
						>
							<For each={props.wrenPresets}>
								{(p) => <option value={p.id}>{p.name}</option>}
							</For>
						</select>
						<form
							onSubmit={(e) => {
								e.preventDefault();
								const name = wrenPresetName().trim();
								if (!name || !wrenScript().trim()) return;
								void props.onSaveWrenPreset(name, wrenScript()).then(() => {
									setWrenPresetName("");
								});
							}}
							class="flex gap-1.5"
						>
							<input
								type="text"
								value={wrenPresetName()}
								onInput={(e) => setWrenPresetName(e.currentTarget.value)}
								placeholder="Save preset name..."
								aria-label="New Wren preset name"
								class="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
							/>
							<button
								type="submit"
								class="px-2 py-1 text-xs rounded border border-[var(--lw-amber)]/50 text-[var(--lw-amber)] hover:bg-[var(--lw-bg-elevated)] shrink-0"
							>
								Save
							</button>
						</form>
					</div>
					<div class="flex-1 flex flex-col p-2.5 gap-2 min-h-0">
						<textarea
							value={wrenScript()}
							onInput={(e) => setWrenScript(e.currentTarget.value)}
							spellcheck={false}
							aria-label="Wren script source"
							class="flex-1 min-h-36 w-full p-2 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)] resize-none focus:outline-none focus:border-[var(--lw-jade)]"
						/>
						<div class="text-[10px] text-[var(--lw-muted)]">
							API: <code>Editor.text</code>, <code>Editor.lines</code>,{" "}
							<code>Editor.replaceAll(a, b)</code>, <code>Editor.setText(s)</code>
						</div>
						<Show when={wrenResult()}>
							{(res) => (
								<div class="max-h-36 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] font-mono-code whitespace-pre-wrap">
									<Show when={res().ok} fallback={<span class="text-rose-400">{res().error}</span>}>
										<div class="text-[var(--lw-jade)]">
											{res().output || "(no stdout)"}
										</div>
										<Show when={res().hasTransform}>
											<div class="mt-1 text-[var(--lw-amber)]">
												Buffer transformed & synced to CodeMirror + Piece Table + Loro.
											</div>
										</Show>
									</Show>
								</div>
							)}
						</Show>
					</div>
				</Show>

				<Show when={props.activeTab === "crdt"}>
					<div class="p-3 border-b border-[var(--lw-border)] space-y-2.5">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
							Native Piece Table (C++23)
						</div>
						<Show
							when={props.pieceStats}
							fallback={
								<div class="text-xs text-[var(--lw-muted)]">
									Open a file to inspect native Piece Table spans.
								</div>
							}
						>
							{(st) => (
								<div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono-code">
									<div class="p-1.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<div class="text-[var(--lw-muted)] text-[10px]">Pieces</div>
										<div class="text-[var(--lw-jade)] font-semibold">{st().pieces}</div>
									</div>
									<div class="p-1.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<div class="text-[var(--lw-muted)] text-[10px]">Lines</div>
										<div class="font-semibold">{st().lines}</div>
									</div>
									<div class="p-1.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<div class="text-[var(--lw-muted)] text-[10px]">Orig Buf</div>
										<div>{st().originalBytes} B</div>
									</div>
									<div class="p-1.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]">
										<div class="text-[var(--lw-muted)] text-[10px]">Add Buf</div>
										<div class="text-[var(--lw-amber)]">{st().addBytes} B</div>
									</div>
								</div>
							)}
						</Show>

						<div class="pt-1 border-t border-[var(--lw-border)]">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold mb-1">
								Night-Pearl Loro CRDT Chronicle
							</div>
							<div class="flex items-center justify-between text-[11px] font-mono-code text-[var(--lw-muted)] mb-2">
								<span>Peer {props.loroMeta.peerId}</span>
								<span>{props.loroMeta.opCount} ops</span>
							</div>
							<form onSubmit={handleSnapshotSubmit} class="flex gap-1.5">
								<input
									type="text"
									value={snapshotLabel()}
									onInput={(e) => setSnapshotLabel(e.currentTarget.value)}
									placeholder="Pearl label..."
									aria-label="CRDT checkpoint label"
									disabled={!props.activeFile}
									class="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
								/>
								<button
									type="submit"
									disabled={!props.activeFile}
									class="px-2 py-1 text-xs rounded bg-[var(--lw-jade)] text-[#041014] font-medium disabled:opacity-40"
								>
									Save
								</button>
							</form>
						</div>
					</div>
					<div class="flex-1 overflow-y-auto lw-scroll p-2 space-y-1.5">
						<For each={props.snapshots}>
							{(snap) => (
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-2">
									<div class="min-w-0">
										<div class="flex items-center gap-1 text-xs font-medium truncate">
											<GitBranch class="w-3 h-3 text-[var(--lw-jade)] shrink-0" />
											<span class="truncate">{snap.label}</span>
										</div>
										<div class="text-[10px] text-[var(--lw-muted)] font-mono-code">
											{new Date(snap.createdAt).toLocaleTimeString()} ·{" "}
											{snap.bytesLength} B
										</div>
									</div>
									<button
										type="button"
										onClick={() => props.onRestoreSnapshot(snap)}
										class="px-2 py-0.5 text-[11px] rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] hover:text-[var(--lw-amber)] shrink-0"
									>
										Restore
									</button>
								</div>
							)}
						</For>
						<Show when={props.snapshots.length === 0}>
							<div class="text-xs text-[var(--lw-muted)] p-2">
								No Loro CRDT checkpoints saved for this file yet.
							</div>
						</Show>
					</div>
				</Show>

				<Show when={props.activeTab === "extensions"}>
					<ExtensionsPanel
						extensions={props.extensions}
						logs={props.extensionLogs}
						userExtDir={props.userExtDir}
						resolution={props.extensionResolution}
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onToggle={props.onToggleExtension}
						onSetStrategy={props.onSetExtensionStrategy}
						onPinConflictWinner={props.onPinExtensionConflict}
						onSetLicense={props.onSetExtensionLicense}
						onRun={props.onRunExtension}
						onCreateSample={props.onCreateSampleExtension}
						onRescan={props.onRescanExtensions}
					/>
				</Show>

				<Show when={props.activeTab === "themes"}>
					<ThemesPanel
						themes={props.themes}
						activeThemeId={props.activeThemeId}
						themesDir={props.themesDir}
						onSelectTheme={props.onSelectTheme}
						onPreviewTheme={props.onPreviewTheme}
						onSaveCustomTheme={props.onSaveCustomTheme}
						onImportTheme={props.onImportTheme}
					/>
				</Show>

				<Show when={props.activeTab === "ai"}>
					<StudioGate
						enabled={props.aiExtensionEnabled}
						extensionId="longwang.ui-ai-oracle"
						title="Longwang Oracle BYOK AI Chat"
						description="BYOK Agentic AI coding chat with DPAPI key vault, workspace history, and inline completion toggle."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<AiChatPanel
							catalog={props.aiCatalog}
							credentials={props.aiCredentials}
							threads={props.aiThreads}
							activeThreadId={props.activeAiThreadId}
							messages={props.aiMessages}
							archivedStorageDir={props.aiArchivedStorageDir}
							archivedChats={props.aiArchivedChats}
							streaming={props.aiStreaming}
							streamingText={props.aiStreamingText}
							streamingReasoning={props.aiStreamingReasoning}
							liveToolCalls={props.aiLiveToolCalls}
							pendingApprovals={props.aiPendingApprovals}
							activeFilePath={props.activeFile}
							onLoadArchivedHistory={props.onLoadAiArchivedHistory}
							onOpenArchivedChat={props.onOpenAiArchivedChat}
							onDeleteArchivedChat={props.onDeleteAiArchivedChat}
							onNewThread={props.onNewAiThread}
							onOpenVault={props.onOpenAiVault}
							onFetchModels={props.onFetchAiModels}
							onSend={props.onSendAi}
							onAbort={props.onAbortAi}
							onApprove={(approvalId, approved) =>
								props.onApproveAgentTool("ai", approvalId, approved)
							}
							onInsertCode={props.onInsertAiCode}
							onApplyDiff={props.onApplyDiffAiCode}
							onInspectWriteDiff={props.onInspectAiWriteDiff}
							onReviewAllWrites={props.onReviewAiRunWrites}
							inlineAiEnabled={props.inlineAiEnabled}
							onToggleInlineAi={props.onToggleInlineAi}
							onInlineAiConfigChange={props.onInlineAiConfigChange}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "antigravity"}>
					<StudioGate
						enabled={props.acpExtensionEnabled}
						extensionId="longwang.ui-antigravity-acp"
						title="Antigravity ACP Agent"
						description="Native Agent Client Protocol (ACP) coding agent panel integrated with Google Antigravity."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<AntigravityPanel
							binaryStatus={props.acpBinaryStatus}
							activeThreadId={props.activeAcpThreadId}
							messages={props.acpMessages}
							archivedStorageDir={props.acpArchivedStorageDir}
							archivedChats={props.acpArchivedChats}
							streaming={props.acpStreaming}
							streamingText={props.acpStreamingText}
							streamingReasoning={props.acpStreamingReasoning}
							liveToolCalls={props.acpLiveToolCalls}
							pendingApprovals={props.aiPendingApprovals}
							activeFilePath={props.activeFile}
							onRefreshBinary={props.onRefreshAcpBinary}
							onPickBinary={props.onPickAcpBinary}
							onLogin={props.onLaunchAcpLogin}
							onRunInTerminal={(cmd) => void props.onRunInTerminal(cmd, props.workspaceRoot)}
							onToast={props.onToast}
							onLoadArchivedHistory={props.onLoadAcpArchivedHistory}
							onOpenArchivedChat={props.onOpenAcpArchivedChat}
							onDeleteArchivedChat={props.onDeleteAcpArchivedChat}
							onNewThread={props.onNewAcpThread}
							onSend={props.onSendAcp}
							onAbort={props.onAbortAcp}
							onApprove={(approvalId, approved) =>
								props.onApproveAgentTool("acp", approvalId, approved)
							}
							onInsertCode={props.onInsertAiCode}
							onApplyDiff={props.onApplyDiffAiCode}
							onInspectWriteDiff={props.onInspectAiWriteDiff}
							onReviewAllWrites={props.onReviewAiRunWrites}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "gh-studio"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-git-gh")}
						extensionId="longwang.ui-git-gh-studio"
						title="Git & GitHub CLI Studio"
						description="Commit graph visualizer, branches, stashes, and live gh run watch CI/CD monitor."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<GitGhStudioPanel
							workspaceRoot={props.workspaceRoot}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "debug-studio"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-debug-studio")}
						extensionId="longwang.ui-debug-watch-studio"
						title="Debugging & Watch Studio Pro"
						description="Multi-thread GDB/MI inspector, conditional breakpoints, live memory hex reader, CPU registers & disassembly."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<DebugWatchStudioPanel
							state={props.debugState}
							activeFile={props.activeFile}
							activeRunConfig={
								props.cppRunConfigs.find((c) => c.id === props.activeCppRunConfigId) ?? null
							}
							breakpoints={props.breakpoints}
							gdbAvailable={props.cppInfo?.toolchain.gdbPath ?? null}
							onStart={props.onStartDebug}
							onStartConfig={props.onStartDebugConfig}
							onAction={props.onDebugAction}
							onEval={props.onDebugEval}
							onConsoleCmd={props.onDebugConsoleCmd}
							onJump={(fp, ln) => props.onOpenFile(fp, ln, 1)}
							onRemoveBreakpoint={props.onRemoveBreakpoint}
							onClearBreakpoints={props.onClearBreakpoints}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "test-explorer"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-test-explorer")}
						extensionId="longwang.ui-test-explorer"
						title="Test Explorer"
						description="Unified CTest, Bun Test, Cargo, Go, and Pytest discovery & test runner."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<TestExplorerPanel
							workspaceRoot={props.workspaceRoot}
							onOpenFile={props.onOpenFile}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "cmake-presets"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-cmake-presets")}
						extensionId="longwang.ui-cmake-presets"
						title="CMake Presets & C++ Packages"
						description="CMakePresets.json orchestrator, toolchain audit, and vcpkg/Conan package browser."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<CmakeDepsPanel
							workspaceRoot={props.workspaceRoot}
							onOpenFile={props.onOpenFile}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "perf-profiler"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-perf-profiler")}
						extensionId="longwang.ui-perf-profiler"
						title="Performance & Build Profiler"
						description="Clang -ftime-trace flamecharts, Ninja .ninja_log timing breakdown, and micro-benchmarks."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<PerfProfilerPanel
							workspaceRoot={props.workspaceRoot}
							activeFile={props.activeFile}
							activeIsCpp={props.activeIsCpp}
							cppStandard={props.cppStandard}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "api-client"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-api-client")}
						extensionId="longwang.ui-api-client"
						title="REST / WebSocket API Client"
						description="Workspace-saved HTTP request runner and live WebSocket frame console."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<ApiClientPanel
							workspaceRoot={props.workspaceRoot}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "db-browser"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-db-browser")}
						extensionId="longwang.ui-db-browser"
						title="SQLite / CSV / DuckDB Studio"
						description="Schema inspector and interactive SQL query grid across workspace databases and CSV/TSV datasets."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<DbBrowserPanel
							workspaceRoot={props.workspaceRoot}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "binary-inspector"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-binary-inspector")}
						extensionId="longwang.ui-binary-pe-inspector"
						title="PE / ELF Binary Inspector"
						description="Inspect Windows PE32/PE32+ sections, DLL imports/exports, objdump disassembly, and raw hex pages."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<BinaryInspectorPanel workspaceRoot={props.workspaceRoot} />
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "code-lens"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-code-lens")}
						extensionId="longwang.ui-code-lens"
						title="Git Blame & TODO Radar"
						description="Line-by-line git blame attribution, workspace TODO/FIXME/HACK/BUG radar, and complexity metrics."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<CodeLensPanel
							workspaceRoot={props.workspaceRoot}
							activeFile={props.activeFile}
							activeText={props.activeText}
							onOpenFile={props.onOpenFile}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "task-runner"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-task-runner")}
						extensionId="longwang.ui-task-runner"
						title="Task Runner Matrix"
						description="Discover and execute package.json, .vscode/tasks.json, CMake, PowerShell, and custom tasks."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<TaskRunnerPanel
							workspaceRoot={props.workspaceRoot}
							onRunInTerminal={props.onRunInTerminal}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "bookmarks"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-bookmarks")}
						extensionId="longwang.ui-bookmarks-outline"
						title="Bookmarks Studio"
						description="Persistent SQLite line-accurate bookmarks and notes across files."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<BookmarksPanel
							workspaceRoot={props.workspaceRoot}
							activeFile={props.activeFile}
							cursorLine={props.cursorLine}
							onOpenFile={props.onOpenFile}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "markdown-preview"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-markdown-preview")}
						extensionId="longwang.ui-markdown-preview"
						title="Markdown Preview Studio"
						description="Live Markdown previewer with clickable TOC outline and HTML export."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<MarkdownPreviewPanel
							activeFile={props.activeFile}
							activeText={props.activeText}
							onJumpLine={props.onJumpLine}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "regex-sandbox"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-regex-sandbox")}
						extensionId="longwang.ui-regex-sandbox"
						title="Regex Sandbox Workshop"
						description="Live regex tester, capture group table, and one-click replace on active buffer."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<RegexSandboxPanel
							activeFile={props.activeFile}
							activeText={props.activeText}
							onApplyText={props.onApplyActiveText}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "structured-data"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-structured-data")}
						extensionId="longwang.ui-json-yaml-toml"
						title="JSON / YAML Structured Data Studio"
						description="JSON validator, formatter, key sorter, dot-path query, and YAML converter."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<StructuredDataPanel
							activeFile={props.activeFile}
							activeText={props.activeText}
							onApplyText={props.onApplyActiveText}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "snippet-vault"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-snippet-vault")}
						extensionId="longwang.ui-snippet-vault"
						title="Custom Snippet Vault"
						description="Reusable SQLite snippet library across languages with instant editor insert."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<SnippetVaultPanel
							workspaceRoot={props.workspaceRoot}
							activeText={props.activeText}
							onInsertCode={(code) => {
								if (props.onInsertAiCode) props.onInsertAiCode(code);
							}}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "clipboard-diff"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-clipboard-diff")}
						extensionId="longwang.ui-diff-clipboard"
						title="Clipboard Ring & Text Diff Studio"
						description="Capture clipboard/buffer clips into a ring history and compare any two snippets."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<ClipboardDiffPanel
							activeText={props.activeText}
							onInsertCode={(code) => {
								if (props.onInsertAiCode) props.onInsertAiCode(code);
							}}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "encoding-tools"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-encoding-tools")}
						extensionId="longwang.ui-hex-encoding"
						title="Encoder, Crypto Hash & JWT Tools"
						description="Base64, URL, Hex, MD5/SHA-256/SHA-512, JWT decoder, Epoch converter, and UUIDs."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<EncodingHashPanel onToast={props.onToast} />
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "env-studio"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-env-studio")}
						extensionId="longwang.ui-env-secrets"
						title="Workspace .env Studio"
						description="Discover and edit .env files, compare against .env.example, and mask secrets."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<EnvSecretsPanel
							workspaceRoot={props.workspaceRoot}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "port-process"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-port-process")}
						extensionId="longwang.ui-port-process"
						title="Local Ports & Process Monitor"
						description="Live host TCP listening ports, PIDs, memory usage, and kill action."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<PortProcessPanel onToast={props.onToast} />
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "docker-studio"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-docker-studio")}
						extensionId="longwang.ui-docker-containers"
						title="Docker & Container Workbench"
						description="Inspect containers, images, logs, and Compose projects using host Docker/Podman."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<DockerWorkbenchPanel
							workspaceRoot={props.workspaceRoot}
							onRunInTerminal={props.onRunInTerminal}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "cpp-diagnostics"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-cpp-diagnostics")}
						extensionId="longwang.ui-cpp-diagnostics-pro"
						title="C++23 Pro Diagnostics"
						description="ASan/UBSan runner & crash stack decoder, C++20/23 module dependency scanner, template error unwinder & vcpkg/Conan."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<CppDiagnosticsProPanel
							workspaceRoot={props.workspaceRoot}
							activeFile={props.activeFile}
							cppStandard={props.cppStandard}
							preferredCompilerId={props.preferredCompilerId}
							onOpenFile={props.onOpenFile}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "diagram-shader"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-diagram-shader")}
						extensionId="longwang.ui-diagram-shader"
						title="Diagrams, OpenAPI & GLSL Shader Studio"
						description="Live WebGL2 GLSL fragment shader canvas, OpenAPI endpoint explorer, and Mermaid flow edge viewer."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<DiagramShaderStudioPanel
							activeFile={props.activeFile}
							activeText={props.activeText}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "infra-ops"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-infra-ops")}
						extensionId="longwang.ui-infra-ops"
						title="SSH, Cron & Log Tail Ops"
						description="SSH/SFTP profiles & command runner, 5-field cron schedule preview, and structured .log/.jsonl tailer."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<InfraOpsStudioPanel
							workspaceRoot={props.workspaceRoot}
							activeFile={props.activeFile}
							onRunInTerminal={props.onRunInTerminal}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>

				<Show when={props.activeTab === "timeline-audit"}>
					<StudioGate
						enabled={props.hasStudioSlot("sidebar-timeline-audit")}
						extensionId="longwang.ui-timeline-audit"
						title="Timeline, Dependency Audit, GitHub & LSP"
						description="Local SQLite file revision history, Cargo/npm/pip/vcpkg manifest audit, GitHub PRs/Issues, and LSP bridge diagnostics."
						isPaidLicensed={props.isPaidLicensed}
						onOpenLicenseModal={props.onOpenLicenseModal}
						onOpenExtensionManager={props.onOpenExtensionManager}
					>
						<HistoryAuditCommunityPanel
							workspaceRoot={props.workspaceRoot}
							activeFile={props.activeFile}
							onApplyActiveText={props.onApplyActiveText}
							onToast={props.onToast}
						/>
					</StudioGate>
				</Show>
			</div>
		</aside>
	);
}
