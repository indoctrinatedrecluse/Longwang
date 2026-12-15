import type { ElectrobunRPCSchema } from "electrobun/main";
import type {
	ConflictResolutionStrategy,
	ExtensionLogEntry,
	ExtensionResolutionSummary,
	LicenseTier,
	LongwangExtensionRecord,
} from "./extensionTypes";
import type {
	AgentPermissionMode,
	AgyBinaryStatus,
	AiChatMessage,
	AiCredentialView,
	AiProviderId,
	AiProviderMeta,
	AiStreamEvent,
	AiTestConnectionResult,
	AiThreadSummary,
	WorkspaceArchivedChat,
} from "./aiTypes";
import type {
	CppAssemblyResult,
	CppRunConfig,
	DebugSessionState,
	GitRepoSummary,
	PolyglotRunResult,
} from "./ideTypes";
import type {
	ApiCollectionRunResult,
	ApiEnvironmentRecord,
	ApiHttpResponse,
	ApiSavedRequest,
	BinaryFileEntry,
	BinaryInspectionResult,
	CmakeDepsSnapshot,
	CppIncludeGraphResult,
	CppSanitizerPreset,
	CppScratchpadResult,
	CppStaticAnalysisResult,
	CppStructLayout,
	DbDataSourceItem,
	DbQueryResult,
	DbTableSchema,
	DockerWorkbenchSnapshot,
	EditorBookmarkItem,
	EncodingTransformResult,
	EnvFileSnapshot,
	FileComplexityMetrics,
	GdbDisasmLine,
	GdbRegisterEntry,
	GdbThreadInfo,
	GhRunWatchEvent,
	GitBlameLineInfo,
	GitGhStudioSnapshot,
	ProfilerResult,
	SystemTelemetrySnapshot,
	TestExecutionResult,
	TestFrameworkId,
	TestSuiteDiscoveryResult,
	TodoRadarItem,
	UserSnippetItem,
	WorkspaceTaskItem,
} from "./studioTypes";
import type {
	ActivateLicenseInput,
	LicenseActionResult,
	LicenseSnapshot,
	RevealLicenseKeyResult,
} from "./licenseTypes";
import type { LongwangTheme } from "./themeTypes";
import type { ToolchainResolutionReport } from "./toolchainTypes";
import type {
	UpdateAssetInfo,
	UpdateCheckResult,
	UpdateDownloadResult,
} from "./updaterTypes";

export interface PieceTableStats {
	length: number;
	lines: number;
	pieces: number;
	originalBytes: number;
	addBytes: number;
}

export interface DirEntry {
	name: string;
	path: string;
	isDir: boolean;
}

export interface SearchMatch {
	path: string;
	line: number;
	col: number;
	preview: string;
}

export interface SearchResult {
	filesScanned: number;
	matchesTotal: number;
	elapsedMs: number;
	error?: string;
	matches: SearchMatch[];
}

export interface WrenEvalResult {
	ok: boolean;
	output: string;
	hasTransform: boolean;
	transformedText: string;
	error: string;
}

export interface WrenPreset {
	id: string;
	name: string;
	description: string;
	script: string;
}

export interface CrdtSnapshotRecord {
	id: number;
	filePath: string;
	label: string;
	createdAt: string;
	bytesLength: number;
	snapshotBase64: string;
}

export interface LspDiagnostic {
	line: number;
	col: number;
	endLine: number;
	endCol: number;
	severity: "error" | "warning" | "info" | "hint";
	message: string;
	source?: string;
}

export interface LspCompletionItem {
	label: string;
	detail?: string;
	kind?: number;
	insertText?: string;
}

export interface CppIncludeItem {
	header: string;
	system: boolean;
	line: number;
}

export interface CppSymbolItem {
	kind: string;
	name: string;
	line: number;
	detail: string;
}

export interface CppOutlineResult {
	includes: CppIncludeItem[];
	symbols: CppSymbolItem[];
}

export interface CppProjectInfo {
	toolchain: ToolchainResolutionReport;
	cmakeRoot: string | null;
	buildDir: string | null;
	hasCMake: boolean;
	hasClangFormatConfig: boolean;
	hasCompileCommands: boolean;
	hasTests: boolean;
	targets: string[];
	executables: string[];
}

export interface CppDiagnosticItem {
	filePath: string;
	line: number;
	col: number;
	severity: "error" | "warning" | "info";
	message: string;
}

export interface CppBuildResult {
	ok: boolean;
	exitCode: number;
	elapsedMs: number;
	output: string;
	diagnostics: CppDiagnosticItem[];
	executables: string[];
}

export interface CppSymbolLocation {
	filePath: string;
	relPath: string;
	line: number;
	kind: string;
	name: string;
	detail: string;
}

export interface LongwangRPCSchema extends ElectrobunRPCSchema {
	bun: {
		requests: {
			getStartupState: {
				params: undefined;
				response: {
					workspaceRoot: string;
					coreVersion: string;
					backdropBaseUrl: string;
					recentWorkspaces: string[];
					openFiles: string[];
					activeFile: string | null;
					wrenPresets: WrenPreset[];
				};
			};
			pickWorkspaceFolder: {
				params: undefined;
				response: { workspaceRoot: string | null };
			};
			pickOpenFile: {
				params: undefined;
				response: { paths: string[] };
			};
			setWorkspaceRoot: {
				params: { root: string };
				response: {
					workspaceRoot: string;
					openFiles: string[];
					activeFile: string | null;
					recentWorkspaces: string[];
				};
			};
			closeWorkspaceFolder: {
				params: { root?: string };
				response: { ok: boolean };
			};
			listWorkspaceFiles: {
				params: { root: string; maxFiles?: number };
				response: { files: string[] };
			};
			listDir: {
				params: { dirPath: string };
				response: { entries: DirEntry[] };
			};
			openFile: {
				params: { path: string };
				response: {
					ok: boolean;
					path: string;
					text: string;
					stats: PieceTableStats;
					error?: string;
				};
			};
			applyBufferEdit: {
				params: {
					path: string;
					pos: number;
					deleteLen: number;
					insertText: string;
					fullText?: string;
				};
				response: { ok: boolean; stats: PieceTableStats };
			};
			saveFile: {
				params: { path: string; fullText: string };
				response: { ok: boolean; stats: PieceTableStats; error?: string };
			};
			createEntry: {
				params: { parentDir: string; name: string; isDir: boolean };
				response: { ok: boolean; path: string; error?: string };
			};
			searchWorkspace: {
				params: {
					root: string;
					query: string;
					caseSensitive: boolean;
					useRegex: boolean;
				};
				response: SearchResult;
			};
			evalWren: {
				params: { script: string; bufferText: string };
				response: WrenEvalResult;
			};
			saveWrenPreset: {
				params: { id: string; name: string; description: string; script: string };
				response: { ok: boolean; presets: WrenPreset[] };
			};
			saveCrdtSnapshot: {
				params: { filePath: string; label: string; snapshotBase64: string };
				response: { ok: boolean; snapshots: CrdtSnapshotRecord[] };
			};
			listCrdtSnapshots: {
				params: { filePath: string };
				response: { snapshots: CrdtSnapshotRecord[] };
			};
			saveSessionTabs: {
				params: {
					openFiles: string[];
					activeFile: string | null;
					workspaceRoot?: string;
				};
				response: { ok: boolean };
			};
			ptySpawn: {
				params: {
					cwd: string;
					cols: number;
					rows: number;
					shellCmd?: string;
					shellId?: string;
				};
				response: { ok: boolean; ptyId: number; error?: string };
			};
			ptyWrite: {
				params: { ptyId: number; data: string };
				response: { ok: boolean };
			};
			ptyResize: {
				params: { ptyId: number; cols: number; rows: number };
				response: { ok: boolean };
			};
			ptyClose: {
				params: { ptyId: number };
				response: { ok: boolean };
			};
			lspStart: {
				params: {
					languageId: string;
					rootPath: string;
					serverCommand?: string;
					serverArgs?: string[];
				};
				response: { available: boolean; serverName: string; reason?: string };
			};
			lspSyncDocument: {
				params: {
					languageId: string;
					filePath: string;
					text: string;
					version: number;
					isOpen: boolean;
				};
				response: { ok: boolean };
			};
			lspCompletion: {
				params: {
					languageId: string;
					filePath: string;
					line: number;
					character: number;
					text?: string;
				};
				response: { items: LspCompletionItem[] };
			};
			lspHover: {
				params: {
					languageId: string;
					filePath: string;
					line: number;
					character: number;
					text?: string;
				};
				response: { markdown: string | null };
			};
			toolchainResolve: {
				params: {
					preferredCompilerId?: string;
					preferredShellId?: string;
				};
				response: ToolchainResolutionReport;
			};
			cppInspect: {
				params: {
					rootPath: string;
					preferredCompilerId?: string;
					preferredShellId?: string;
				};
				response: CppProjectInfo;
			};
			cppOutline: {
				params: { source: string };
				response: CppOutlineResult;
			};
			cppBuild: {
				params: {
					rootPath: string;
					config: "Debug" | "Release" | "RelWithDebInfo";
					target?: string;
					preferredCompilerId?: string;
				};
				response: CppBuildResult;
			};
			cppTest: {
				params: { rootPath: string };
				response: CppBuildResult;
			};
			cppRunSingle: {
				params: {
					filePath: string;
					preferredCompilerId?: string;
					cppStandard?: "c++23" | "c++20" | "c++17";
					args?: string;
					sanitizerPreset?: CppSanitizerPreset;
				};
				response: CppBuildResult;
			};
			cppRunConfigsList: {
				params: { rootPath: string };
				response: { configs: CppRunConfig[] };
			};
			cppRunConfigSave: {
				params: { config: CppRunConfig };
				response: { configs: CppRunConfig[] };
			};
			cppRunConfigDelete: {
				params: { rootPath: string; id: string };
				response: { configs: CppRunConfig[] };
			};
			cppPrepareRunConfig: {
				params: {
					rootPath: string;
					config: CppRunConfig;
					preferredCompilerId?: string;
				};
				response: {
					buildResult: CppBuildResult;
					executablePath: string | null;
					cwd: string;
				};
			};
			cppFormat: {
				params: { filePath: string; source: string; rootPath: string };
				response: { ok: boolean; formatted: string; error?: string };
			};
			cppSwitchCompanion: {
				params: { filePath: string; rootPath: string };
				response: { companionPath: string | null };
			};
			cppCreateCompanion: {
				params: { filePath: string; rootPath: string };
				response: { ok: boolean; path: string; created: boolean };
			};
			cppClean: {
				params: { rootPath: string };
				response: CppBuildResult;
			};
			cppScaffold: {
				params: { rootPath: string; projectName: string };
				response: { ok: boolean; entryFile: string; error?: string };
			};
			cppWriteClangFormat: {
				params: {
					rootPath: string;
					style: "LLVM" | "Google" | "Chromium" | "Microsoft";
				};
				response: { ok: boolean; path: string };
			};
			cppFindSymbol: {
				params: { rootPath: string; symbolName: string };
				response: { locations: CppSymbolLocation[] };
			};
			deleteEntry: {
				params: { path: string };
				response: { ok: boolean; error?: string };
			};
			renameEntry: {
				params: { oldPath: string; newName: string };
				response: { ok: boolean; newPath: string; error?: string };
			};
			extList: {
				params: { rootPath?: string };
				response: {
					extensions: LongwangExtensionRecord[];
					logs: ExtensionLogEntry[];
					userExtDir: string;
					resolution: ExtensionResolutionSummary;
				};
			};
			extToggle: {
				params: { id: string; enabled: boolean };
				response: {
					extensions: LongwangExtensionRecord[];
					logs: ExtensionLogEntry[];
					resolution: ExtensionResolutionSummary;
				};
			};
			extSetStrategy: {
				params: { strategy: ConflictResolutionStrategy };
				response: {
					extensions: LongwangExtensionRecord[];
					logs: ExtensionLogEntry[];
					resolution: ExtensionResolutionSummary;
				};
			};
			extPinConflict: {
				params: { conflictKey: string; winnerId: string | null };
				response: {
					extensions: LongwangExtensionRecord[];
					logs: ExtensionLogEntry[];
					resolution: ExtensionResolutionSummary;
				};
			};
			extSetLicense: {
				params: {
					id: string;
					entitled: boolean;
					tier?: LicenseTier;
					licenseKey?: string;
				};
				response: {
					extensions: LongwangExtensionRecord[];
					logs: ExtensionLogEntry[];
					resolution: ExtensionResolutionSummary;
				};
			};
			polyglotRun: {
				params: {
					filePath: string;
					languageId: string;
					rootPath: string;
					preferredCompilerId?: string;
					cppStandard?: "c++23" | "c++20" | "c++17";
				};
				response: PolyglotRunResult;
			};
			cppExplorer: {
				params: {
					filePath: string;
					source: string;
					mode: "assembly" | "preprocessed";
					optLevel: "-O0" | "-O1" | "-O2" | "-O3";
					preferredCompilerId?: string;
				};
				response: CppAssemblyResult;
			};
			gitSummary: {
				params: { rootPath: string };
				response: GitRepoSummary;
			};
			gitStage: {
				params: { rootPath: string; relPath: string };
				response: { ok: boolean; error?: string };
			};
			gitUnstage: {
				params: { rootPath: string; relPath: string };
				response: { ok: boolean; error?: string };
			};
			gitCommit: {
				params: { rootPath: string; message: string };
				response: { ok: boolean; output: string };
			};
			gitShowHead: {
				params: { rootPath: string; relPath: string };
				response: { ok: boolean; text: string; error?: string };
			};
			dbgStart: {
				params: {
					targetPath: string;
					breakpoints: Array<{ filePath: string; line: number }>;
					args?: string;
					cwd?: string;
					cppStandard?: "c++23" | "c++20" | "c++17";
				};
				response: DebugSessionState;
			};
			dbgAction: {
				params: {
					action: "continue" | "stepOver" | "stepInto" | "stepOut" | "stop";
				};
				response: DebugSessionState;
			};
			dbgEval: {
				params: { expr: string };
				response: { value: string };
			};
			dbgAddBreakpoint: {
				params: { filePath: string; line: number };
				response: { ok: boolean };
			};
			dbgRemoveBreakpoint: {
				params: { filePath: string; line: number };
				response: { ok: boolean };
			};
			dbgClearBreakpoints: {
				params: undefined;
				response: { ok: boolean };
			};
			dbgConsoleCmd: {
				params: { command: string };
				response: { ok: boolean };
			};
			extRun: {
				params: { id: string; bufferText: string; commandId?: string };
				response: { ok: boolean; output: string; transformedText?: string };
			};
			extCreateSample: {
				params: { name: string };
				response: {
					ok: boolean;
					filePath: string;
					extensions: LongwangExtensionRecord[];
					logs: ExtensionLogEntry[];
					resolution: ExtensionResolutionSummary;
				};
			};
			themeList: {
				params: { rootPath?: string };
				response: {
					themes: LongwangTheme[];
					activeThemeId: string;
					themesDir: string;
				};
			};
			themeSetActive: {
				params: { themeId: string };
				response: { ok: boolean };
			};
			themeSaveCustom: {
				params: { theme: LongwangTheme; rootPath?: string };
				response: {
					ok: boolean;
					filePath: string;
					themes: LongwangTheme[];
					activeThemeId: string;
				};
			};
			themeImportPicker: {
				params: { rootPath?: string };
				response: {
					ok: boolean;
					error?: string;
					themes: LongwangTheme[];
					activeThemeId: string;
				};
			};
			windowMinimize: {
				params: undefined;
				response: { ok: boolean };
			};
			windowToggleMaximize: {
				params: undefined;
				response: { maximized: boolean };
			};
			windowClose: {
				params: undefined;
				response: { ok: boolean };
			};
			updaterCheck: {
				params: undefined;
				response: UpdateCheckResult;
			};
			updaterDownloadAndOpen: {
				params: { asset: UpdateAssetInfo };
				response: UpdateDownloadResult;
			};
			updaterOpenExternal: {
				params: { url: string };
				response: { ok: boolean };
			};
			updaterGetLocalNotes: {
				params: { version: string };
				response: { markdown: string | null };
			};
			aiGetCatalogAndVault: {
				params: undefined;
				response: {
					catalog: AiProviderMeta[];
					credentials: AiCredentialView[];
				};
			};
			aiSaveCredential: {
				params: {
					providerId: AiProviderId;
					apiKey: string;
					customBaseUrl: string;
					defaultModel: string;
					discoveredModels?: string[];
				};
				response: { credentials: AiCredentialView[] };
			};
			aiTestConnection: {
				params: {
					providerId: AiProviderId;
					apiKeyOverride?: string;
					customUrlOverride?: string;
				};
				response: AiTestConnectionResult;
			};
			aiListThreads: {
				params: { workspaceRoot?: string };
				response: { threads: AiThreadSummary[] };
			};
			aiGetMessages: {
				params: { threadId: string };
				response: { messages: AiChatMessage[] };
			};
			aiDeleteThread: {
				params: { threadId: string };
				response: { ok: boolean };
			};
			aiSendMessage: {
				params: {
					threadId: string;
					providerId: AiProviderId;
					modelId: string;
					mode: AgentPermissionMode;
					workspaceRoot: string;
					prompt: string;
					activeFilePath?: string | null;
					openFilePaths?: string[];
					includeHistoryContext?: boolean;
					includeFileContext?: boolean;
				};
				response: { message: AiChatMessage };
			};
			aiAbortRun: {
				params: { threadId: string };
				response: { ok: boolean };
			};
			aiInlineComplete: {
				params: {
					providerId: AiProviderId;
					modelId?: string;
					filePath: string;
					languageId: string;
					prefix: string;
					suffix: string;
				};
				response: {
					ok: boolean;
					suggestion: string;
					modelId?: string;
					error?: string;
				};
			};
			aiResolveApproval: {
				params: {
					source: "ai" | "acp";
					approvalId: string;
					approved: boolean;
				};
				response: { ok: boolean };
			};
			acpGetStatus: {
				params: { manualPath?: string };
				response: AgyBinaryStatus;
			};
			acpPickExecutable: {
				params: undefined;
				response: AgyBinaryStatus;
			};
			acpLaunchLogin: {
				params: undefined;
				response: { ok: boolean; message: string };
			};
			acpSendPrompt: {
				params: {
					threadId: string;
					mode: AgentPermissionMode;
					workspaceRoot: string;
					prompt: string;
					activeFilePath?: string | null;
					openFilePaths?: string[];
					includeHistoryContext?: boolean;
					includeFileContext?: boolean;
				};
				response: { message: AiChatMessage };
			};
			acpAbortRun: {
				params: { threadId: string };
				response: { ok: boolean };
			};
			aiListArchivedChats: {
				params: { workspaceRoot: string; providerId: string };
				response: {
					storageDir: string;
					chats: WorkspaceArchivedChat[];
				};
			};
			aiArchiveAndStartNew: {
				params: {
					workspaceRoot: string;
					providerId: string;
					currentThreadId: string;
					model?: string;
					mode?: AgentPermissionMode;
				};
				response: {
					archived: boolean;
					newThreadId: string;
					chats: WorkspaceArchivedChat[];
				};
			};
			aiOpenArchivedChat: {
				params: {
					workspaceRoot: string;
					providerId: string;
					threadId: string;
				};
				response: {
					ok: boolean;
					thread: AiThreadSummary | null;
					messages: AiChatMessage[];
					truncated: boolean;
				};
			};
			aiDeleteArchivedChat: {
				params: {
					workspaceRoot: string;
					providerId: string;
					threadId: string;
				};
				response: { ok: boolean; chats: WorkspaceArchivedChat[] };
			};
			// v0.4.0 Studio Extensions RPCs
			dbgSetCondition: {
				params: { filePath: string; line: number; condition: string };
				response: { ok: boolean; error?: string };
			};
			dbgGetThreads: {
				params: undefined;
				response: { threads: GdbThreadInfo[] };
			};
			dbgSelectThread: {
				params: { threadId: string };
				response: DebugSessionState;
			};
			dbgReadMemory: {
				params: { addressExpr: string; count?: number };
				response: { ok: boolean; begin: string; hexLines: string[]; error?: string };
			};
			dbgGetRegisters: {
				params: undefined;
				response: { registers: GdbRegisterEntry[] };
			};
			dbgDisassemble: {
				params: undefined;
				response: { lines: GdbDisasmLine[] };
			};
			studioGitGhSnapshot: {
				params: { rootPath: string };
				response: GitGhStudioSnapshot;
			};
			studioGitGhAction: {
				params: { rootPath: string; tool: "git" | "gh"; args: string[] };
				response: { ok: boolean; output: string };
			};
			studioGhWatchStart: {
				params: { rootPath: string; runId: number };
				response: { started: boolean; error?: string };
			};
			studioGhWatchStop: {
				params: undefined;
				response: { ok: boolean };
			};
			studioTestsDiscover: {
				params: { rootPath: string };
				response: TestSuiteDiscoveryResult;
			};
			studioTestsRun: {
				params: {
					rootPath: string;
					framework: TestFrameworkId;
					testName?: string;
					filePath?: string;
					testId?: string;
				};
				response: TestExecutionResult;
			};
			studioCmakeInspect: {
				params: { rootPath: string };
				response: CmakeDepsSnapshot;
			};
			studioCmakeGeneratePresets: {
				params: { rootPath: string };
				response: { ok: boolean; path: string; error?: string };
			};
			studioCmakeAction: {
				params: {
					rootPath: string;
					action: "configure-preset" | "build-preset" | "test-preset" | "vcpkg-search" | "vcpkg-install" | "conan-search";
					arg: string;
				};
				response: { ok: boolean; output: string };
			};
			studioProfClangTrace: {
				params: { filePath: string; cppStandard?: "c++23" | "c++20" | "c++17" };
				response: ProfilerResult;
			};
			studioProfNinjaLog: {
				params: { rootPath: string };
				response: ProfilerResult;
			};
			studioProfMicroBench: {
				params: { cwd: string; command: string; iterations?: number };
				response: ProfilerResult;
			};
			studioApiList: {
				params: { rootPath: string };
				response: { requests: ApiSavedRequest[] };
			};
			studioApiSave: {
				params: { request: ApiSavedRequest };
				response: { requests: ApiSavedRequest[] };
			};
			studioApiDelete: {
				params: { rootPath: string; id: string };
				response: { requests: ApiSavedRequest[] };
			};
			studioApiExecute: {
				params: {
					method: string;
					url: string;
					headersJson: string;
					body?: string;
					queryParamsJson?: string;
					authType?: "none" | "bearer" | "basic" | "apikey";
					authConfigJson?: string;
					bodyMode?: "none" | "json" | "raw" | "urlencoded" | "graphql";
					graphqlVarsJson?: string;
					testScript?: string;
					envId?: string;
					rootPath?: string;
				};
				response: ApiHttpResponse;
			};
			studioApiEnvList: {
				params: { rootPath: string };
				response: { environments: ApiEnvironmentRecord[] };
			};
			studioApiEnvSave: {
				params: { environment: ApiEnvironmentRecord };
				response: { environments: ApiEnvironmentRecord[] };
			};
			studioApiEnvDelete: {
				params: { rootPath: string; id: string };
				response: { environments: ApiEnvironmentRecord[] };
			};
			studioApiImport: {
				params: { rootPath: string; rawText: string };
				response: { requests: ApiSavedRequest[]; importedCount: number; error?: string };
			};
			studioApiExportPostman: {
				params: { rootPath: string; collectionName?: string };
				response: { json: string };
			};
			studioApiRunCollection: {
				params: { rootPath: string; folder?: string; envId?: string };
				response: ApiCollectionRunResult;
			};
			studioDbList: {
				params: { rootPath: string };
				response: { sources: DbDataSourceItem[] };
			};
			studioDbSchema: {
				params: { sourcePath: string };
				response: { tables: DbTableSchema[] };
			};
			studioDbQuery: {
				params: { sourcePath: string; sql: string };
				response: DbQueryResult;
			};
			studioBinList: {
				params: { rootPath: string };
				response: { files: BinaryFileEntry[] };
			};
			studioBinInspect: {
				params: { filePath: string; hexOffset?: number; includeDisasm?: boolean };
				response: BinaryInspectionResult;
			};
			studioBlameFile: {
				params: { filePath: string; rootPath: string };
				response: { ok: boolean; lines: GitBlameLineInfo[]; authors: Record<string, number>; error?: string };
			};
			studioTodoRadar: {
				params: { rootPath: string };
				response: { items: TodoRadarItem[] };
			};
			studioFileMetrics: {
				params: { source: string };
				response: FileComplexityMetrics;
			};
			studioTasksList: {
				params: { rootPath: string };
				response: { tasks: WorkspaceTaskItem[] };
			};
			studioTaskSave: {
				params: { rootPath: string; task: WorkspaceTaskItem };
				response: { tasks: WorkspaceTaskItem[] };
			};
			studioTaskDelete: {
				params: { rootPath: string; id: string };
				response: { tasks: WorkspaceTaskItem[] };
			};
			studioTaskRunCaptured: {
				params: { command: string; cwd: string };
				response: { ok: boolean; exitCode: number; elapsedMs: number; output: string };
			};
			// 10 Additional Polyglot Studios + 5 C++ IDE Features (v0.4.0)
			studioBookmarksList: {
				params: { rootPath: string };
				response: { items: EditorBookmarkItem[] };
			};
			studioBookmarkSave: {
				params: { item: EditorBookmarkItem };
				response: { items: EditorBookmarkItem[] };
			};
			studioBookmarkDelete: {
				params: { rootPath: string; id: string };
				response: { items: EditorBookmarkItem[] };
			};
			studioSnippetsList: {
				params: { rootPath: string };
				response: { items: UserSnippetItem[] };
			};
			studioSnippetSave: {
				params: { item: UserSnippetItem };
				response: { items: UserSnippetItem[] };
			};
			studioSnippetDelete: {
				params: { rootPath: string; id: string };
				response: { items: UserSnippetItem[] };
			};
			studioEncodeTransform: {
				params: { input: string };
				response: EncodingTransformResult;
			};
			studioEnvList: {
				params: { rootPath: string };
				response: { files: EnvFileSnapshot[] };
			};
			studioEnvSave: {
				params: { filePath: string; vars: Array<{ key: string; value: string }> };
				response: { ok: boolean; error?: string };
			};
			studioSysTelemetry: {
				params: undefined;
				response: SystemTelemetrySnapshot;
			};
			studioSysKillPid: {
				params: { pid: number };
				response: { ok: boolean; error?: string };
			};
			studioDockerSnapshot: {
				params: { rootPath: string };
				response: DockerWorkbenchSnapshot;
			};
			studioDockerAction: {
				params: { rootPath: string; args: string[] };
				response: { ok: boolean; output: string };
			};
			cppStaticAnalyze: {
				params: { filePath: string; rootPath: string; autoFix?: boolean };
				response: CppStaticAnalysisResult;
			};
			cppIncludeGraph: {
				params: { filePath: string; rootPath: string };
				response: CppIncludeGraphResult;
			};
			cppEnsurePragmaOnce: {
				params: { filePath: string };
				response: { ok: boolean; updatedText?: string };
			};
			cppStructLayout: {
				params: { source: string };
				response: { layouts: CppStructLayout[] };
			};
			cppScratchpadRun: {
				params: {
					code?: string;
					probeMacrosOnly?: boolean;
					cppStandard?: "c++23" | "c++20" | "c++17";
					sanitizerPreset?: CppSanitizerPreset;
					preferredCompilerId?: string;
				};
				response: CppScratchpadResult;
			};
			// v0.5.0 Sovereign Licensing & Live Extension Entitlements
			licenseGetStatus: {
				params: undefined;
				response: LicenseSnapshot;
			};
			licenseActivate: {
				params: ActivateLicenseInput;
				response: {
					result: LicenseActionResult;
					extensionsPayload: {
						extensions: LongwangExtensionRecord[];
						logs: ExtensionLogEntry[];
						userExtDir: string;
						resolution: ExtensionResolutionSummary;
					};
				};
			};
			licenseValidate: {
				params: undefined;
				response: {
					result: LicenseActionResult;
					extensionsPayload: {
						extensions: LongwangExtensionRecord[];
						logs: ExtensionLogEntry[];
						userExtDir: string;
						resolution: ExtensionResolutionSummary;
					};
				};
			};
			licenseRemove: {
				params: { password?: string };
				response: {
					result: LicenseActionResult;
					extensionsPayload: {
						extensions: LongwangExtensionRecord[];
						logs: ExtensionLogEntry[];
						userExtDir: string;
						resolution: ExtensionResolutionSummary;
					};
				};
			};
			licenseRevealKey: {
				params: undefined;
				response: RevealLicenseKeyResult;
			};
			// v0.6.0 C++ Pro Diagnostics, Universal LSP & Polyglot Ops Studios
			cppRunSanitizer: {
				params: {
					filePath: string;
					cppStandard?: "c++23" | "c++20" | "c++17";
					preferredCompilerId?: string;
				};
				response: {
					ok: boolean;
					sanitizerKind: string;
					exitCode: number;
					summary: string;
					frames: Array<{ frameIdx: number; fn: string; filePath?: string; line?: number }>;
					rawOutput: string;
				};
			};
			cppScanModules: {
				params: { rootPath: string };
				response: { edges: Array<{ file: string; exportsModule?: string; imports: string[] }> };
			};
			cppUnwindTemplates: {
				params: { rawStderr: string };
				response: {
					chains: Array<{
						rootMessage: string;
						steps: Array<{ file: string; line: number; detail: string }>;
					}>;
				};
			};
			cppInspectPackages: {
				params: { rootPath: string };
				response: {
					vcpkgExe: string | null;
					conanExe: string | null;
					packages: Array<{ manager: string; name: string; version?: string; sourceFile: string }>;
				};
			};
			cppWriteClangTidy: {
				params: { rootPath: string; preset: "modernize" | "strict" | "llvm" };
				response: { path: string };
			};
			studioLspServers: {
				params: undefined;
				response: {
					servers: Array<{ languageId: string; command: string; executablePath: string | null }>;
				};
			};
			studioFormatDocument: {
				params: { filePath: string; text: string; rootPath?: string };
				response: { formatted: string; formatterUsed: string; changed: boolean };
			};
			studioFileHistoryList: {
				params: { filePath: string };
				response: {
					revisions: Array<{
						id: string;
						filePath: string;
						content: string;
						byteLength: number;
						createdAt: number;
					}>;
				};
			};
			studioLogTail: {
				params: { filePath: string; maxLines?: number; levelFilter?: string };
				response: {
					ok: boolean;
					sizeBytes: number;
					entries: Array<{
						lineNo: number;
						raw: string;
						level: "ERROR" | "WARN" | "INFO" | "DEBUG";
						timestamp?: string;
						message?: string;
					}>;
					error?: string;
				};
			};
			studioDepsAudit: {
				params: { rootPath: string };
				response: {
					ecosystems: Array<{
						ecosystem: string;
						manifestFile: string;
						dependencies: Array<{ name: string; version: string; kind: string }>;
						auditSummary: string;
					}>;
				};
			};
			studioGhCommunitySnapshot: {
				params: { rootPath: string };
				response: {
					ghAvailable: boolean;
					prs: Array<{ number: number; title: string; state: string; author: string; url: string }>;
					issues: Array<{ number: number; title: string; state: string; author: string; url: string }>;
					gists: Array<{ id: string; description: string; public: boolean; url: string }>;
					error?: string;
				};
			};
			studioSshList: {
				params: { rootPath: string };
				response: {
					profiles: Array<{
						id: string;
						workspaceRoot: string;
						name: string;
						host: string;
						port: number;
						username: string;
						keyPath: string;
						remoteDir: string;
						updatedAt: number;
					}>;
				};
			};
			studioSshSave: {
				params: {
					profile: {
						id: string;
						workspaceRoot: string;
						name: string;
						host: string;
						port: number;
						username: string;
						keyPath: string;
						remoteDir: string;
					};
				};
				response: {
					profiles: Array<{
						id: string;
						workspaceRoot: string;
						name: string;
						host: string;
						port: number;
						username: string;
						keyPath: string;
						remoteDir: string;
						updatedAt: number;
					}>;
				};
			};
			studioSshDelete: {
				params: { rootPath: string; id: string };
				response: {
					profiles: Array<{
						id: string;
						workspaceRoot: string;
						name: string;
						host: string;
						port: number;
						username: string;
						keyPath: string;
						remoteDir: string;
						updatedAt: number;
					}>;
				};
			};
			studioSshRun: {
				params: { host: string; port: number; username: string; keyPath?: string; command: string };
				response: { ok: boolean; exitCode: number; output: string };
			};
			studioCronList: {
				params: { rootPath: string };
				response: {
					jobs: Array<{
						id: string;
						workspaceRoot: string;
						name: string;
						expression: string;
						command: string;
						enabled: boolean;
						lastRunAt: number | null;
						lastStatus: string | null;
					}>;
				};
			};
			studioCronSave: {
				params: {
					job: {
						id: string;
						workspaceRoot: string;
						name: string;
						expression: string;
						command: string;
						enabled: boolean;
					};
				};
				response: {
					jobs: Array<{
						id: string;
						workspaceRoot: string;
						name: string;
						expression: string;
						command: string;
						enabled: boolean;
						lastRunAt: number | null;
						lastStatus: string | null;
					}>;
				};
			};
			studioCronDelete: {
				params: { rootPath: string; id: string };
				response: {
					jobs: Array<{
						id: string;
						workspaceRoot: string;
						name: string;
						expression: string;
						command: string;
						enabled: boolean;
						lastRunAt: number | null;
						lastStatus: string | null;
					}>;
				};
			};
			studioCronPreview: {
				params: { expression: string };
				response: { nextRuns: string[] };
			};
		};
		messages: Record<never, unknown>;
	};
	webview: {
		requests: Record<never, unknown>;
		messages: {
			ptyOutput: { ptyId: number; data: string };
			ptyExit: { ptyId: number };
			lspDiagnostics: { filePath: string; diagnostics: LspDiagnostic[] };
			updateAvailable: UpdateCheckResult;
			dbgState: DebugSessionState;
			aiStream: AiStreamEvent;
			externalFileUpdated: { filePath: string; content: string };
			ghRunWatch: GhRunWatchEvent;
			licenseUpdated: {
				snapshot: LicenseSnapshot;
				extensionsPayload: {
					extensions: LongwangExtensionRecord[];
					logs: ExtensionLogEntry[];
					userExtDir: string;
					resolution: ExtensionResolutionSummary;
				};
			};
		};
	};
}
