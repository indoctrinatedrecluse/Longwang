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
	DebugSessionState,
	GitRepoSummary,
	PolyglotRunResult,
} from "./ideTypes";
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
				};
				response: CppBuildResult;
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
		};
	};
}
