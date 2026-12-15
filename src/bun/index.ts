import {
	BrowserWindow,
	Utils,
	defineElectrobunRPC,
} from "electrobun/main";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { extractChangelogForVersion } from "../../scripts/extract-changelog";
import type { DirEntry, LongwangRPCSchema } from "../shared/rpcSchema";
import {
	APP_VERSION,
	checkForUpdates,
	downloadAndOpenUpdate,
	openReleaseUrl,
} from "./updater";
import {
	buildCppWorkspace,
	cleanCppWorkspace,
	compileAndRunSingleCpp,
	createCompanionHeaderOrSource,
	findCompanionHeaderOrSource,
	findCppSymbolLocations,
	formatCppSource,
	groupCppDiagnosticsByFile,
	inspectCppWorkspace,
	resolveTargetExecutable,
	runCppCTests,
	scaffoldCpp23Project,
	writeClangFormatConfig,
} from "./cppIde";
import { CppDebuggerManager } from "./cppDebugger";
import { getCppCompletions, getCppHoverMarkdown } from "./cppLanguageIntel";
import { ExtensionManager } from "./extensionManager";
import {
	envVariablesToRecord,
	executeStudioApiRequest,
	exportPostmanCollection,
	importPostmanOrOpenApi,
	runApiCollection,
} from "./apiStudioEngine";
import {
	inspectCppPackages,
	runCppWithSanitizer,
	scanCppModuleGraph,
	unwindCppTemplateErrors,
	writeDotClangTidy,
} from "./cppProEngines";
import { listDetectedLspServers } from "./lspBridge";
import {
	auditWorkspaceDependencies,
	computeNextCronRuns,
	formatDocumentByLanguage,
	getGhCommunitySnapshot,
	runSshRemoteCommand,
	tailAndParseLogFile,
} from "./polyglotProEngines";
import {
	getGitRepoSummary,
	gitCommit,
	gitShowFileHead,
	gitStageFile,
	gitUnstageFile,
} from "./gitClient";
import { LspManager } from "./lspClient";
import { discoverWorkspaceBinaries, inspectBinaryFile } from "./studioBinaryInspector";
import { inspectCmakeAndDependencies, generateStarterCmakePresets, runCmakePresetOrPkgAction } from "./studioCmakeDeps";
import { computeFileMetrics, getGitBlameForFile, scanWorkspaceTodoRadar } from "./studioCodeLens";
import { discoverWorkspaceDatabases, executeDbQuery, inspectDbSchema } from "./studioDbBrowser";
import { getGitGhStudioSnapshot, runGitOrGhAction, startGhRunWatch, stopGhRunWatch } from "./studioGitGh";
import { analyzeNinjaBuildLog, runClangTimeTrace, runMicroBenchmark } from "./studioProfiler";
import { discoverWorkspaceTasks, runWorkspaceTaskCaptured } from "./studioTaskRunner";
import { discoverWorkspaceTests, runWorkspaceTests } from "./studioTestExplorer";
import { compileCppExplorer, runPolyglotFile } from "./polyglotRunner";
import {
	analyzeCppIncludeGraph,
	ensurePragmaOnceHeader,
	inspectCppStructLayouts,
	probeAndRunCppScratchpad,
	runCppStaticAnalysis,
} from "./cppAdvancedIde";
import {
	computeEncodingTransforms,
	discoverEnvFiles,
	getDockerWorkbenchSnapshot,
	getHostSystemTelemetry,
	killHostProcess,
	runDockerCliAction,
	saveEnvFileVars,
} from "./studioPolyglotExtras";
import {
	NativeConPty,
	NativePieceTable,
	evalWren,
	getCoreVersion,
	getCppOutline,
	listWorkspaceFiles,
	searchWorkspace,
} from "./nativeCore";
import { SqliteStore } from "./sqliteStore";
import { ThemeManager } from "./themeManager";
import { LicenseManager } from "./licenseManager";
import { resolveToolchains } from "./toolchainResolver";
import {
	AI_PROVIDER_CATALOG,
	listCredentialViews,
	saveCredentialConfig,
	testAndFetchModels,
} from "./aiProviderRegistry";
import {
	abortAiThreadRun,
	resolvePendingApproval,
	runAiChatTurn,
} from "./aiChatEngine";
import { generateInlineCompletion } from "./aiInlineCompletion";
import {
	abortAcpTurn,
	getAgyBinaryStatus,
	launchAgyLogin,
	resolveAcpPendingApproval,
	runAntigravityAcpTurn,
} from "./antigravityAcp";
import { startBackdropMediaServer } from "./backdropServer";
import {
	deleteWorkspaceArchivedChat,
	getWorkspaceProviderHistoryDir,
	listWorkspaceArchivedChats,
	loadWorkspaceArchivedChat,
	persistWorkspaceChatSession,
} from "./chatHistoryStore";
import { randomUUID } from "node:crypto";

const DEV_SERVER_PORT = 5173;
const DEV_SERVER_URL = `http://localhost:${DEV_SERVER_PORT}`;

const backdropBaseUrl = startBackdropMediaServer();
const store = new SqliteStore();
const licenseManager = new LicenseManager();
const extensionManager = new ExtensionManager(
	store,
	undefined,
	licenseManager.getSnapshot().mode,
);
const themeManager = new ThemeManager(store);
const pieceTables = new Map<string, NativePieceTable>();
const ptySessions = new Map<number, NativeConPty>();
let nextPtyId = 1;

let workspaceRoot = store.getSession("workspaceRoot");
if (workspaceRoot === null) {
	workspaceRoot = process.cwd();
	store.recordWorkspace(workspaceRoot);
} else if (workspaceRoot && !existsSync(workspaceRoot)) {
	workspaceRoot = "";
}
extensionManager.scanAll(workspaceRoot || undefined);

const lspManager = new LspManager((filePath, diagnostics) => {
	try {
		rpc.send.lspDiagnostics({ filePath, diagnostics });
	} catch {
		// Webview may not be ready yet
	}
});

const dbgManager = new CppDebuggerManager((dbgState) => {
	try {
		rpc.send.dbgState(dbgState);
	} catch {}
});

let mainWindow: BrowserWindow<any> | null = null;

const rpc = defineElectrobunRPC<LongwangRPCSchema, "bun">("bun", {
	handlers: {
		requests: {
			getStartupState: () => {
				const root = workspaceRoot ?? "";
				const tabs = root
					? store.getOpenTabs(root)
					: { openFiles: [], activeFile: null };
				return {
					workspaceRoot: root,
					coreVersion: getCoreVersion(),
					backdropBaseUrl,
					recentWorkspaces: store.getRecentWorkspaces(),
					openFiles: tabs.openFiles.filter((f) => existsSync(f)),
					activeFile:
						tabs.activeFile && existsSync(tabs.activeFile)
							? tabs.activeFile
							: null,
					wrenPresets: store.listWrenPresets(),
				};
			},

			pickWorkspaceFolder: async () => {
				const selected = await Utils.openFileDialog({
					startingFolder: workspaceRoot || process.cwd(),
					canChooseFiles: false,
					canChooseDirectory: true,
					allowsMultipleSelection: false,
				});
				if (!selected.length) return { workspaceRoot: null };
				return { workspaceRoot: selected[0] };
			},

			pickOpenFile: async () => {
				const selected = await Utils.openFileDialog({
					startingFolder: workspaceRoot ?? process.cwd(),
					canChooseFiles: true,
					canChooseDirectory: false,
					allowsMultipleSelection: true,
				});
				return { paths: selected };
			},

			setWorkspaceRoot: ({ root }) => {
				if (existsSync(root)) {
					workspaceRoot = root;
					store.recordWorkspace(root);
				}
				const resolved = workspaceRoot!;
				const tabs = store.getOpenTabs(resolved);
				return {
					workspaceRoot: resolved,
					openFiles: tabs.openFiles.filter((f) => existsSync(f)),
					activeFile:
						tabs.activeFile && existsSync(tabs.activeFile)
							? tabs.activeFile
							: null,
					recentWorkspaces: store.getRecentWorkspaces(),
				};
			},

			closeWorkspaceFolder: () => {
				workspaceRoot = "";
				store.setSession("workspaceRoot", "");
				return { ok: true };
			},

			listWorkspaceFiles: ({ root, maxFiles }) => {
				return { files: listWorkspaceFiles(root, maxFiles ?? 5000) };
			},

			listDir: ({ dirPath }) => {
				const ignored = new Set([
					".git",
					"node_modules",
					".hutch",
					".cottontail-tmp",
					"__pycache__",
					".vs",
				]);
				try {
					const items = readdirSync(dirPath, { withFileTypes: true });
					const entries: DirEntry[] = [];
					for (const item of items) {
						if (ignored.has(item.name)) continue;
						const full = join(dirPath, item.name);
						let isDir = item.isDirectory();
						if (!isDir && item.isSymbolicLink()) {
							try {
								isDir = statSync(full).isDirectory();
							} catch {
								isDir = false;
							}
						}
						entries.push({ name: item.name, path: full, isDir });
					}
					entries.sort((a, b) => {
						if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
						return a.name.localeCompare(b.name, undefined, {
							sensitivity: "base",
						});
					});
					return { entries };
				} catch {
					return { entries: [] };
				}
			},

			openFile: ({ path }) => {
				try {
					const prev = pieceTables.get(path);
					if (prev) {
						prev.destroy();
						pieceTables.delete(path);
					}
					const pt = NativePieceTable.fromFile(path);
					pieceTables.set(path, pt);
					return {
						ok: true,
						path,
						text: pt.getAllText(),
						stats: pt.stats(),
					};
				} catch (err) {
					return {
						ok: false,
						path,
						text: "",
						stats: {
							length: 0,
							lines: 1,
							pieces: 0,
							originalBytes: 0,
							addBytes: 0,
						},
						error: err instanceof Error ? err.message : String(err),
					};
				}
			},

			applyBufferEdit: ({ path, pos, deleteLen, insertText, fullText }) => {
				try {
					let pt = pieceTables.get(path);
					if (!pt) {
						pt = existsSync(path)
							? NativePieceTable.fromFile(path)
							: NativePieceTable.fromText(fullText ?? "");
						pieceTables.set(path, pt);
						return { ok: true, stats: pt.stats() };
					}

					let applied = true;
					if (deleteLen > 0) {
						applied = pt.erase(pos, deleteLen) && applied;
					}
					if (insertText.length > 0) {
						applied = pt.insert(pos, insertText) && applied;
					}
					if (!applied && fullText !== undefined) {
						pt.destroy();
						pt = NativePieceTable.fromText(fullText);
						pieceTables.set(path, pt);
					}
					return { ok: true, stats: pt.stats() };
				} catch {
					if (fullText !== undefined) {
						const prev = pieceTables.get(path);
						prev?.destroy();
						const pt = NativePieceTable.fromText(fullText);
						pieceTables.set(path, pt);
						return { ok: true, stats: pt.stats() };
					}
					return {
						ok: false,
						stats: {
							length: 0,
							lines: 1,
							pieces: 0,
							originalBytes: 0,
							addBytes: 0,
						},
					};
				}
			},

			saveFile: ({ path, fullText }) => {
				try {
					const prev = pieceTables.get(path);
					prev?.destroy();
					const pt = NativePieceTable.fromText(fullText);
					pieceTables.set(path, pt);
					const saved = pt.saveFile(path);
					if (!saved) {
						writeFileSync(path, fullText, "utf8");
					}
					store.saveLocalFileRevision(path, fullText);
					return { ok: true, stats: pt.stats() };
				} catch (err) {
					return {
						ok: false,
						stats: {
							length: 0,
							lines: 1,
							pieces: 0,
							originalBytes: 0,
							addBytes: 0,
						},
						error: err instanceof Error ? err.message : String(err),
					};
				}
			},

			createEntry: ({ parentDir, name, isDir }) => {
				const cleanName = basename(name.trim());
				if (!cleanName || cleanName === "." || cleanName === "..") {
					return { ok: false, path: "", error: "Invalid entry name" };
				}
				const target = resolve(parentDir, cleanName);
				try {
					if (isDir) {
						mkdirSync(target, { recursive: true });
					} else {
						mkdirSync(parentDir, { recursive: true });
						if (!existsSync(target)) {
							writeFileSync(target, "", "utf8");
						}
					}
					return { ok: true, path: target };
				} catch (err) {
					return {
						ok: false,
						path: target,
						error: err instanceof Error ? err.message : String(err),
					};
				}
			},

			searchWorkspace: ({ root, query, caseSensitive, useRegex }) => {
				return searchWorkspace(root, query, caseSensitive, useRegex, 400);
			},

			evalWren: ({ script, bufferText }) => {
				return evalWren(script, bufferText);
			},

			saveWrenPreset: (preset) => {
				const presets = store.saveWrenPreset(preset);
				return { ok: true, presets };
			},

			saveCrdtSnapshot: ({ filePath, label, snapshotBase64 }) => {
				const snapshots = store.saveCrdtSnapshot(
					filePath,
					label,
					snapshotBase64,
				);
				return { ok: true, snapshots };
			},

			listCrdtSnapshots: ({ filePath }) => {
				return { snapshots: store.listCrdtSnapshots(filePath) };
			},

			saveSessionTabs: ({ openFiles, activeFile, workspaceRoot: reqRoot }) => {
				store.saveOpenTabs(
					openFiles,
					activeFile,
					reqRoot ?? (workspaceRoot || undefined),
				);
				return { ok: true };
			},

			ptySpawn: ({ cwd, cols, rows, shellCmd, shellId }) => {
				try {
					let resolvedCmd = shellCmd;
					if (!resolvedCmd) {
						const report = resolveToolchains(undefined, shellId);
						const chosen =
							report.shells.find(
								(s) => s.id === (shellId ?? report.activeShellId),
							) ?? report.shells[0];
						resolvedCmd = chosen?.commandLine || "powershell.exe -NoLogo";
					}
					const term = NativeConPty.spawn(
						cwd || workspaceRoot || process.cwd(),
						cols,
						rows,
						resolvedCmd,
					);
					const ptyId = nextPtyId++;
					ptySessions.set(ptyId, term);
					return { ok: true, ptyId };
				} catch (err) {
					return {
						ok: false,
						ptyId: 0,
						error: err instanceof Error ? err.message : String(err),
					};
				}
			},

			ptyWrite: ({ ptyId, data }) => {
				const term = ptySessions.get(ptyId);
				if (!term) return { ok: false };
				return { ok: term.write(data) };
			},

			ptyResize: ({ ptyId, cols, rows }) => {
				const term = ptySessions.get(ptyId);
				if (!term) return { ok: false };
				return { ok: term.resize(cols, rows) };
			},

			ptyClose: ({ ptyId }) => {
				const term = ptySessions.get(ptyId);
				if (!term) return { ok: false };
				term.destroy();
				ptySessions.delete(ptyId);
				return { ok: true };
			},

			lspStart: ({ languageId, rootPath, serverCommand, serverArgs }) => {
				const resolvedLangs =
					extensionManager.getListAndLogs().resolution.resolvedLanguages;
				const langExt = resolvedLangs.find((l) => l.id === languageId);
				if (languageId !== "plaintext" && !langExt && resolvedLangs.length > 0) {
					return {
						available: false,
						serverName: "Extension Locked/Disabled",
						reason: `Enable or unlock the "${languageId}" extension to activate LSP & grammar.`,
					};
				}
				return lspManager.startServer(
					langExt?.lspLanguageId ?? languageId,
					rootPath,
					serverCommand ?? langExt?.lspServerCommand,
					serverArgs ?? langExt?.lspServerArgs,
				);
			},

			lspSyncDocument: async ({
				languageId,
				filePath,
				text,
				version,
				isOpen,
			}) => {
				const ok = await lspManager.syncDocument(
					languageId,
					filePath,
					text,
					version,
					isOpen,
				);
				return { ok };
			},

			lspCompletion: async ({ languageId, filePath, line, character, text }) => {
				const resolvedLangs =
					extensionManager.getListAndLogs().resolution.resolvedLanguages;
				if (
					languageId !== "plaintext" &&
					resolvedLangs.length > 0 &&
					!resolvedLangs.some((l) => l.id === languageId)
				) {
					return { items: [] };
				}
				const items = await lspManager.completion(
					languageId,
					filePath,
					line,
					character,
				);
				if (items.length > 0) {
					return { items };
				}
				if (languageId === "cpp" || languageId === "c") {
					const bufText =
						text ??
						pieceTables.get(filePath)?.getAllText() ??
						(existsSync(filePath) ? readFileSync(filePath, "utf8") : "");
					return {
						items: getCppCompletions(
							bufText,
							line,
							character,
							workspaceRoot ?? undefined,
						),
					};
				}
				return { items };
			},

			lspHover: async ({ languageId, filePath, line, character, text }) => {
				const resolvedLangs =
					extensionManager.getListAndLogs().resolution.resolvedLanguages;
				if (
					languageId !== "plaintext" &&
					resolvedLangs.length > 0 &&
					!resolvedLangs.some((l) => l.id === languageId)
				) {
					return { markdown: null };
				}
				const markdown = await lspManager.hover(
					languageId,
					filePath,
					line,
					character,
				);
				if (markdown) {
					return { markdown };
				}
				if (languageId === "cpp" || languageId === "c") {
					const bufText =
						text ??
						pieceTables.get(filePath)?.getAllText() ??
						(existsSync(filePath) ? readFileSync(filePath, "utf8") : "");
					return {
						markdown: getCppHoverMarkdown(bufText, line, character),
					};
				}
				return { markdown };
			},

			toolchainResolve: ({ preferredCompilerId, preferredShellId }) => {
				return resolveToolchains(preferredCompilerId, preferredShellId);
			},

			cppInspect: ({ rootPath, preferredCompilerId, preferredShellId }) => {
				return inspectCppWorkspace(
					rootPath,
					preferredCompilerId,
					preferredShellId,
				);
			},

			cppOutline: ({ source }) => {
				return getCppOutline(source);
			},

			cppBuild: async ({ rootPath, config, target, preferredCompilerId }) => {
				const res = await buildCppWorkspace(
					rootPath,
					config,
					target,
					preferredCompilerId,
				);
				const grouped = groupCppDiagnosticsByFile(res.diagnostics);
				for (const [fp, diagnostics] of Object.entries(grouped)) {
					try {
						rpc.send.lspDiagnostics({ filePath: fp, diagnostics });
					} catch {}
				}
				return res;
			},

			cppTest: ({ rootPath }) => {
				return runCppCTests(rootPath);
			},

			cppRunSingle: async ({ filePath, preferredCompilerId, cppStandard, args, sanitizerPreset }) => {
				const res = await compileAndRunSingleCpp(
					filePath,
					preferredCompilerId,
					cppStandard,
					args ?? "",
					sanitizerPreset ?? "none",
				);
				const grouped = groupCppDiagnosticsByFile(res.diagnostics);
				for (const [fp, diagnostics] of Object.entries(grouped)) {
					try {
						rpc.send.lspDiagnostics({ filePath: fp, diagnostics });
					} catch {}
				}
				return res;
			},

			cppRunConfigsList: ({ rootPath }) => {
				return { configs: store.listCppRunConfigs(rootPath) };
			},

			cppRunConfigSave: ({ config }) => {
				return { configs: store.saveCppRunConfig(config) };
			},

			cppRunConfigDelete: ({ rootPath, id }) => {
				return { configs: store.deleteCppRunConfig(rootPath, id) };
			},

			cppPrepareRunConfig: async ({ rootPath, config, preferredCompilerId }) => {
				const effectiveCwd = config.cwd?.trim() || rootPath;
				if (config.mode === "executable") {
					const exe = config.executablePath?.trim() || null;
					const exists = exe ? existsSync(exe) : false;
					return {
						buildResult: {
							ok: exists,
							exitCode: exists ? 0 : 1,
							elapsedMs: 0,
							output: exists
								? `Ready to launch ${exe}`
								: `Executable not found: ${exe ?? "(none configured)"}`,
							diagnostics: [],
							executables: exe ? [exe] : [],
						},
						executablePath: exists ? exe : null,
						cwd: effectiveCwd,
					};
				}

				const buildResult = await buildCppWorkspace(
					rootPath,
					config.buildConfig,
					config.targetName?.trim() || undefined,
					preferredCompilerId,
				);
				const grouped = groupCppDiagnosticsByFile(buildResult.diagnostics);
				for (const [fp, diagnostics] of Object.entries(grouped)) {
					try {
						rpc.send.lspDiagnostics({ filePath: fp, diagnostics });
					} catch {}
				}
				const executablePath = buildResult.ok
					? resolveTargetExecutable(buildResult.executables, config.targetName)
					: null;
				return {
					buildResult,
					executablePath,
					cwd: effectiveCwd,
				};
			},

			cppFormat: ({ filePath, source, rootPath }) => {
				return formatCppSource(filePath, source, rootPath);
			},

			cppSwitchCompanion: ({ filePath, rootPath }) => {
				return {
					companionPath: findCompanionHeaderOrSource(filePath, rootPath),
				};
			},

			cppCreateCompanion: ({ filePath, rootPath }) => {
				return createCompanionHeaderOrSource(filePath, rootPath);
			},

			cppClean: ({ rootPath }) => {
				return cleanCppWorkspace(rootPath);
			},

			cppScaffold: ({ rootPath, projectName }) => {
				return scaffoldCpp23Project(rootPath, projectName);
			},

			cppWriteClangFormat: ({ rootPath, style }) => {
				return writeClangFormatConfig(rootPath, style);
			},

			cppFindSymbol: ({ rootPath, symbolName }) => {
				return { locations: findCppSymbolLocations(rootPath, symbolName) };
			},

			deleteEntry: ({ path }) => {
				try {
					const pt = pieceTables.get(path);
					pt?.destroy();
					pieceTables.delete(path);
					rmSync(path, { recursive: true, force: true });
					return { ok: true };
				} catch (err) {
					return {
						ok: false,
						error: err instanceof Error ? err.message : String(err),
					};
				}
			},

			renameEntry: ({ oldPath, newName }) => {
				try {
					const clean = basename(newName.trim());
					if (!clean) return { ok: false, newPath: oldPath, error: "Invalid name" };
					const newPath = join(dirname(oldPath), clean);
					renameSync(oldPath, newPath);
					const pt = pieceTables.get(oldPath);
					if (pt) {
						pieceTables.delete(oldPath);
						pieceTables.set(newPath, pt);
					}
					return { ok: true, newPath };
				} catch (err) {
					return {
						ok: false,
						newPath: oldPath,
						error: err instanceof Error ? err.message : String(err),
					};
				}
			},

			extList: ({ rootPath }) => {
				if (rootPath) {
					extensionManager.scanAll(rootPath);
				}
				return extensionManager.getListAndLogs();
			},

			extToggle: ({ id, enabled }) => {
				return extensionManager.setEnabled(id, enabled);
			},

			extSetStrategy: ({ strategy }) => {
				return extensionManager.setStrategy(strategy);
			},

			extPinConflict: ({ conflictKey, winnerId }) => {
				return extensionManager.pinConflictWinner(conflictKey, winnerId);
			},

			extSetLicense: ({ id, entitled, tier, licenseKey }) => {
				return extensionManager.setLicense(id, entitled, tier, licenseKey);
			},

			polyglotRun: ({
				filePath,
				languageId,
				rootPath,
				preferredCompilerId,
				cppStandard,
			}) => {
				const resolvedLangs =
					extensionManager.getListAndLogs().resolution.resolvedLanguages;
				return runPolyglotFile(
					filePath,
					languageId,
					rootPath,
					resolvedLangs,
					preferredCompilerId,
					cppStandard,
				);
			},

			cppExplorer: ({
				filePath,
				source,
				mode,
				optLevel,
				preferredCompilerId,
			}) => {
				return compileCppExplorer(
					filePath,
					source,
					mode,
					optLevel,
					preferredCompilerId,
				);
			},

			gitSummary: ({ rootPath }) => {
				return getGitRepoSummary(rootPath);
			},

			gitStage: ({ rootPath, relPath }) => {
				return gitStageFile(rootPath, relPath);
			},

			gitUnstage: ({ rootPath, relPath }) => {
				return gitUnstageFile(rootPath, relPath);
			},

			gitCommit: ({ rootPath, message }) => {
				return gitCommit(rootPath, message);
			},

			gitShowHead: ({ rootPath, relPath }) => {
				return gitShowFileHead(rootPath, relPath);
			},

			dbgStart: ({ targetPath, breakpoints, args, cwd, cppStandard }) => {
				return dbgManager.start(targetPath, breakpoints, {
					args,
					cwd,
					cppStandard,
				});
			},

			dbgAction: ({ action }) => {
				switch (action) {
					case "continue":
						dbgManager.continue();
						return dbgManager.getState();
					case "stepOver":
						dbgManager.stepOver();
						return dbgManager.getState();
					case "stepInto":
						dbgManager.stepInto();
						return dbgManager.getState();
					case "stepOut":
						dbgManager.stepOut();
						return dbgManager.getState();
					case "stop":
						return dbgManager.stop();
				}
			},

			dbgEval: async ({ expr }) => {
				return { value: await dbgManager.evaluate(expr) };
			},

			dbgAddBreakpoint: ({ filePath, line }) => {
				dbgManager.setBreakpoint(filePath, line);
				return { ok: true };
			},

			dbgRemoveBreakpoint: ({ filePath, line }) => {
				dbgManager.removeBreakpoint(filePath, line);
				return { ok: true };
			},

			dbgClearBreakpoints: () => {
				dbgManager.clearBreakpoints();
				return { ok: true };
			},

			dbgConsoleCmd: ({ command }) => {
				dbgManager.sendConsoleCommand(command);
				return { ok: true };
			},

			extRun: ({ id, bufferText, commandId }) => {
				return extensionManager.runExtension(id, bufferText, commandId);
			},

			extCreateSample: ({ name }) => {
				return extensionManager.createSampleLwextPack(name);
			},

			themeList: ({ rootPath }) => {
				return themeManager.listThemes(rootPath ?? workspaceRoot ?? undefined);
			},

			themeSetActive: ({ themeId }) => {
				themeManager.setActiveTheme(themeId);
				return { ok: true };
			},

			themeSaveCustom: ({ theme, rootPath }) => {
				return themeManager.saveCustomTheme(theme, rootPath ?? workspaceRoot ?? undefined);
			},

			themeImportPicker: async ({ rootPath }) => {
				const selected = await Utils.openFileDialog({
					startingFolder: workspaceRoot ?? process.cwd(),
					allowedFileTypes: "lwtheme,json",
					canChooseFiles: true,
					canChooseDirectory: false,
					allowsMultipleSelection: false,
				});
				if (!selected.length) {
					return {
						ok: false,
						...themeManager.listThemes(rootPath ?? workspaceRoot ?? undefined),
					};
				}
				return themeManager.importThemeFile(
					selected[0],
					rootPath ?? workspaceRoot ?? undefined,
				);
			},

			windowMinimize: (): { ok: boolean } => {
				mainWindow?.minimize();
				return { ok: true };
			},

			windowToggleMaximize: (): { maximized: boolean } => {
				if (!mainWindow) return { maximized: false };
				if (mainWindow.isMaximized()) {
					mainWindow.unmaximize();
				} else {
					mainWindow.maximize();
				}
				return { maximized: mainWindow.isMaximized() };
			},

			windowClose: (): { ok: boolean } => {
				mainWindow?.close();
				return { ok: true };
			},

			updaterCheck: () => {
				return checkForUpdates();
			},

			updaterDownloadAndOpen: ({ asset }) => {
				return downloadAndOpenUpdate(asset);
			},

			updaterOpenExternal: async ({ url }) => {
				return { ok: await openReleaseUrl(url) };
			},

			updaterGetLocalNotes: ({ version }) => {
				const candidates = [
					resolve(process.cwd(), "CHANGELOG.md"),
					resolve(import.meta.dir, "../../CHANGELOG.md"),
					resolve(dirname(process.execPath), "../Resources/app/CHANGELOG.md"),
				];
				for (const p of candidates) {
					if (existsSync(p)) {
						const md = extractChangelogForVersion(
							readFileSync(p, "utf8"),
							version || APP_VERSION,
						);
						if (md) return { markdown: md };
					}
				}
				return { markdown: null };
			},

			aiGetCatalogAndVault: () => {
				return {
					catalog: AI_PROVIDER_CATALOG,
					credentials: listCredentialViews(store),
				};
			},

			aiSaveCredential: ({
				providerId,
				apiKey,
				customBaseUrl,
				defaultModel,
				discoveredModels,
			}) => {
				saveCredentialConfig(store, {
					providerId,
					apiKey,
					customBaseUrl,
					defaultModel,
					discoveredModels,
				});
				return {
					credentials: listCredentialViews(store),
				};
			},

			aiTestConnection: ({ providerId, apiKeyOverride, customUrlOverride }) => {
				return testAndFetchModels(
					store,
					providerId,
					apiKeyOverride,
					customUrlOverride,
				);
			},

			aiListThreads: ({ workspaceRoot: ws }) => {
				return {
					threads: store.listAiThreads(ws || workspaceRoot || undefined),
				};
			},

			aiGetMessages: ({ threadId }) => {
				return {
					messages: store.getAiMessages(threadId),
				};
			},

			aiDeleteThread: ({ threadId }) => {
				store.deleteAiThread(threadId);
				return { ok: true };
			},

			aiSendMessage: async ({
				threadId,
				providerId,
				modelId,
				mode,
				workspaceRoot: ws,
				prompt,
				activeFilePath,
				openFilePaths,
				includeHistoryContext,
				includeFileContext,
			}) => {
				const message = await runAiChatTurn({
					store,
					threadId,
					providerId,
					modelId,
					mode,
					workspaceRoot: ws || workspaceRoot || process.cwd(),
					userPrompt: prompt,
					activeFilePath,
					openFilePaths,
					includeHistoryContext,
					includeFileContext,
					emit: (event) => {
						try {
							rpc.send.aiStream(event);
						} catch {}
					},
					onFileWritten: (absPath, content) => {
						const pt = pieceTables.get(absPath);
						if (pt) {
							pt.destroy();
							pieceTables.set(absPath, NativePieceTable.fromText(content));
						}
						try {
							rpc.send.externalFileUpdated({ filePath: absPath, content });
						} catch {}
					},
				});
				return { message };
			},

			aiAbortRun: ({ threadId }) => {
				return { ok: abortAiThreadRun(threadId) };
			},

			aiInlineComplete: async (params) => {
				return generateInlineCompletion(store, params);
			},

			aiResolveApproval: ({ source, approvalId, approved }) => {
				const ok =
					source === "acp"
						? resolveAcpPendingApproval(approvalId, approved)
						: resolvePendingApproval(approvalId, approved);
				return { ok };
			},

			acpGetStatus: ({ manualPath }) => {
				return getAgyBinaryStatus(store, manualPath);
			},

			acpPickExecutable: async () => {
				const selected = await Utils.openFileDialog({
					startingFolder: process.env.LOCALAPPDATA ?? workspaceRoot ?? process.cwd(),
					allowedFileTypes: "exe,cmd,bat,*",
					canChooseFiles: true,
					canChooseDirectory: false,
					allowsMultipleSelection: false,
				});
				if (!selected.length) {
					return getAgyBinaryStatus(store);
				}
				return getAgyBinaryStatus(store, selected[0]);
			},

			acpLaunchLogin: () => {
				return launchAgyLogin(store);
			},

			acpSendPrompt: async ({
				threadId,
				mode,
				workspaceRoot: ws,
				prompt,
				activeFilePath,
				openFilePaths,
				includeHistoryContext,
				includeFileContext,
			}) => {
				const message = await runAntigravityAcpTurn({
					store,
					threadId,
					mode,
					workspaceRoot: ws || workspaceRoot || process.cwd(),
					userPrompt: prompt,
					activeFilePath,
					openFilePaths,
					includeHistoryContext,
					includeFileContext,
					emit: (event) => {
						try {
							rpc.send.aiStream(event);
						} catch {}
					},
					onFileWritten: (absPath, content) => {
						const pt = pieceTables.get(absPath);
						if (pt) {
							pt.destroy();
							pieceTables.set(absPath, NativePieceTable.fromText(content));
						}
						try {
							rpc.send.externalFileUpdated({ filePath: absPath, content });
						} catch {}
					},
				});
				return { message };
			},

			acpAbortRun: async ({ threadId }) => {
				return { ok: await abortAcpTurn(threadId) };
			},

			aiListArchivedChats: ({ workspaceRoot: ws, providerId }) => {
				const root = ws || workspaceRoot || process.cwd();
				return {
					storageDir: getWorkspaceProviderHistoryDir(root, providerId, false),
					chats: listWorkspaceArchivedChats(root, providerId, false),
				};
			},

			aiArchiveAndStartNew: ({
				workspaceRoot: ws,
				providerId,
				currentThreadId,
				model,
				mode,
			}) => {
				const root = ws || workspaceRoot || process.cwd();
				const msgs = store.getAiMessages(currentThreadId);
				let archived = false;
				if (msgs.length > 0) {
					const existingThread = store
						.listAiThreads(root, 100)
						.find((t) => t.id === currentThreadId);
					const firstPrompt = msgs.find((m) => m.role === "user")?.content ?? "";
					const summary = existingThread ?? {
						id: currentThreadId,
						title: firstPrompt.trim().replace(/\s+/g, " ").slice(0, 48) || "Archived Session",
						workspaceRoot: root,
						providerId: providerId as any,
						model: model || msgs[msgs.length - 1]?.model || "default",
						mode: mode ?? "write-allowed-cmd-ask",
						updatedAt: msgs[msgs.length - 1]?.createdAt || new Date().toISOString(),
					};
					persistWorkspaceChatSession({
						workspaceRoot: root,
						thread: summary,
						messages: msgs,
						archived: true,
					});
					archived = true;
				}
				return {
					archived,
					newThreadId: randomUUID(),
					chats: listWorkspaceArchivedChats(root, providerId, false),
				};
			},

			aiOpenArchivedChat: ({ workspaceRoot: ws, providerId, threadId }) => {
				const root = ws || workspaceRoot || process.cwd();
				const loaded = loadWorkspaceArchivedChat(root, providerId, threadId);
				if (!loaded) {
					return { ok: false, thread: null, messages: [], truncated: false };
				}
				store.saveAiThread(loaded.thread);
				for (const m of loaded.messages) {
					store.appendAiMessage(loaded.thread.id, m);
				}
				return {
					ok: true,
					thread: loaded.thread,
					messages: loaded.messages,
					truncated: loaded.truncated,
				};
			},

			aiDeleteArchivedChat: ({ workspaceRoot: ws, providerId, threadId }) => {
				const root = ws || workspaceRoot || process.cwd();
				const ok = deleteWorkspaceArchivedChat(root, providerId, threadId);
				store.deleteAiThread(threadId);
				return {
					ok,
					chats: listWorkspaceArchivedChats(root, providerId, false),
				};
			},

			// v0.4.0 Studio Extensions RPCs
			dbgSetCondition: ({ filePath, line, condition }) => {
				return dbgManager.setBreakpointCondition(filePath, line, condition);
			},
			dbgGetThreads: async () => {
				return { threads: await dbgManager.getThreads() };
			},
			dbgSelectThread: ({ threadId }) => {
				return dbgManager.selectThread(threadId);
			},
			dbgReadMemory: ({ addressExpr, count }) => {
				return dbgManager.readMemoryBytes(addressExpr, count);
			},
			dbgGetRegisters: async () => {
				return { registers: await dbgManager.getRegisters() };
			},
			dbgDisassemble: async () => {
				return { lines: await dbgManager.disassembleAroundPc() };
			},
			studioGitGhSnapshot: ({ rootPath }) => {
				return getGitGhStudioSnapshot(rootPath || workspaceRoot || process.cwd());
			},
			studioGitGhAction: ({ rootPath, tool, args }) => {
				return runGitOrGhAction(rootPath || workspaceRoot || process.cwd(), tool, args);
			},
			studioGhWatchStart: ({ rootPath, runId }) => {
				return startGhRunWatch(rootPath || workspaceRoot || process.cwd(), runId, (ev) => {
					try {
						rpc.send.ghRunWatch(ev);
					} catch {}
				});
			},
			studioGhWatchStop: () => {
				return { ok: stopGhRunWatch() };
			},
			studioTestsDiscover: ({ rootPath }) => {
				return discoverWorkspaceTests(rootPath || workspaceRoot || process.cwd());
			},
			studioTestsRun: (params) => {
				return runWorkspaceTests({
					...params,
					rootPath: params.rootPath || workspaceRoot || process.cwd(),
				});
			},
			studioCmakeInspect: ({ rootPath }) => {
				return inspectCmakeAndDependencies(rootPath || workspaceRoot || process.cwd());
			},
			studioCmakeGeneratePresets: ({ rootPath }) => {
				return generateStarterCmakePresets(rootPath || workspaceRoot || process.cwd());
			},
			studioCmakeAction: (params) => {
				return runCmakePresetOrPkgAction({
					...params,
					rootPath: params.rootPath || workspaceRoot || process.cwd(),
				});
			},
			studioProfClangTrace: ({ filePath, cppStandard }) => {
				return runClangTimeTrace(filePath, cppStandard);
			},
			studioProfNinjaLog: ({ rootPath }) => {
				return analyzeNinjaBuildLog(rootPath || workspaceRoot || process.cwd());
			},
			studioProfMicroBench: (params) => {
				return runMicroBenchmark({
					...params,
					cwd: params.cwd || workspaceRoot || process.cwd(),
				});
			},
			studioApiList: ({ rootPath }) => {
				return { requests: store.listApiRequests(rootPath || workspaceRoot || process.cwd()) };
			},
			studioApiSave: ({ request }) => {
				return { requests: store.saveApiRequest(request) };
			},
			studioApiDelete: ({ rootPath, id }) => {
				return { requests: store.deleteApiRequest(rootPath || workspaceRoot || process.cwd(), id) };
			},
			studioApiExecute: async (params) => {
				const root = params.rootPath || workspaceRoot || process.cwd();
				let envVars: Record<string, string> = {};
				const envs = params.envId ? store.listApiEnvironments(root) : [];
				const activeEnv = envs.find((e) => e.id === params.envId);
				if (activeEnv) {
					envVars = envVariablesToRecord(activeEnv.variables);
				}
				const resp = await executeStudioApiRequest({
					...params,
					envVars,
				});
				if (activeEnv && resp.updatedEnvVars) {
					const updatedList = [...activeEnv.variables];
					for (const [k, v] of Object.entries(resp.updatedEnvVars)) {
						const existing = updatedList.find((x) => x.key === k);
						if (existing) existing.value = v;
						else updatedList.push({ key: k, value: v, enabled: true });
					}
					store.saveApiEnvironment({ ...activeEnv, variables: updatedList, updatedAt: Date.now() });
				}
				return resp;
			},
			studioApiEnvList: ({ rootPath }) => {
				return { environments: store.listApiEnvironments(rootPath || workspaceRoot || process.cwd()) };
			},
			studioApiEnvSave: ({ environment }) => {
				return { environments: store.saveApiEnvironment(environment) };
			},
			studioApiEnvDelete: ({ rootPath, id }) => {
				return {
					environments: store.deleteApiEnvironment(rootPath || workspaceRoot || process.cwd(), id),
				};
			},
			studioApiImport: ({ rootPath, rawText }) => {
				const root = rootPath || workspaceRoot || process.cwd();
				try {
					const parsed = importPostmanOrOpenApi(rawText, root);
					let requests = store.listApiRequests(root);
					for (const item of parsed) {
						requests = store.saveApiRequest(item);
					}
					return { requests, importedCount: parsed.length };
				} catch (err) {
					return {
						requests: store.listApiRequests(root),
						importedCount: 0,
						error: err instanceof Error ? err.message : String(err),
					};
				}
			},
			studioApiExportPostman: ({ rootPath, collectionName }) => {
				const root = rootPath || workspaceRoot || process.cwd();
				const reqs = store.listApiRequests(root);
				return { json: exportPostmanCollection(collectionName || "Longwang API Collection", reqs) };
			},
			studioApiRunCollection: async ({ rootPath, folder, envId }) => {
				const root = rootPath || workspaceRoot || process.cwd();
				const allReqs = store.listApiRequests(root);
				const subset = folder ? allReqs.filter((r) => (r.folder || "Default") === folder) : allReqs;
				const activeEnv = envId ? store.listApiEnvironments(root).find((e) => e.id === envId) : undefined;
				const envVars = envVariablesToRecord(activeEnv?.variables);
				return runApiCollection({ requests: subset, envVars });
			},
			studioDbList: ({ rootPath }) => {
				return {
					sources: discoverWorkspaceDatabases(
						rootPath || workspaceRoot || process.cwd(),
						store.dbPath,
					),
				};
			},
			studioDbSchema: ({ sourcePath }) => {
				return { tables: inspectDbSchema(sourcePath) };
			},
			studioDbQuery: ({ sourcePath, sql }) => {
				return executeDbQuery(sourcePath, sql);
			},
			studioBinList: ({ rootPath }) => {
				return { files: discoverWorkspaceBinaries(rootPath || workspaceRoot || process.cwd()) };
			},
			studioBinInspect: ({ filePath, hexOffset, includeDisasm }) => {
				return inspectBinaryFile(filePath, hexOffset, includeDisasm);
			},
			studioBlameFile: ({ filePath, rootPath }) => {
				return getGitBlameForFile(filePath, rootPath || workspaceRoot || process.cwd());
			},
			studioTodoRadar: ({ rootPath }) => {
				return { items: scanWorkspaceTodoRadar(rootPath || workspaceRoot || process.cwd()) };
			},
			studioFileMetrics: ({ source }) => {
				return computeFileMetrics(source);
			},
			studioTasksList: ({ rootPath }) => {
				return { tasks: discoverWorkspaceTasks(rootPath || workspaceRoot || process.cwd(), store) };
			},
			studioTaskSave: ({ rootPath, task }) => {
				return { tasks: store.saveCustomTask(rootPath || workspaceRoot || process.cwd(), task) };
			},
			studioTaskDelete: ({ rootPath, id }) => {
				return { tasks: store.deleteCustomTask(rootPath || workspaceRoot || process.cwd(), id) };
			},
			studioTaskRunCaptured: ({ command, cwd }) => {
				return runWorkspaceTaskCaptured({
					command,
					cwd: cwd || workspaceRoot || process.cwd(),
				});
			},
			// 10 Additional Polyglot Studios + 5 C++ IDE Features (v0.4.0)
			studioBookmarksList: ({ rootPath }) => {
				return { items: store.listBookmarks(rootPath || workspaceRoot || process.cwd()) };
			},
			studioBookmarkSave: ({ item }) => {
				return { items: store.saveBookmark(item) };
			},
			studioBookmarkDelete: ({ rootPath, id }) => {
				return { items: store.deleteBookmark(rootPath || workspaceRoot || process.cwd(), id) };
			},
			studioSnippetsList: ({ rootPath }) => {
				return { items: store.listUserSnippets(rootPath || workspaceRoot || process.cwd()) };
			},
			studioSnippetSave: ({ item }) => {
				return { items: store.saveUserSnippet(item) };
			},
			studioSnippetDelete: ({ rootPath, id }) => {
				return { items: store.deleteUserSnippet(rootPath || workspaceRoot || process.cwd(), id) };
			},
			studioEncodeTransform: ({ input }) => {
				return computeEncodingTransforms(input);
			},
			studioEnvList: ({ rootPath }) => {
				return { files: discoverEnvFiles(rootPath || workspaceRoot || process.cwd()) };
			},
			studioEnvSave: ({ filePath, vars }) => {
				return saveEnvFileVars(filePath, vars);
			},
			studioSysTelemetry: () => {
				return getHostSystemTelemetry();
			},
			studioSysKillPid: ({ pid }) => {
				return killHostProcess(pid);
			},
			studioDockerSnapshot: ({ rootPath }) => {
				return getDockerWorkbenchSnapshot(rootPath || workspaceRoot || process.cwd());
			},
			studioDockerAction: ({ rootPath, args }) => {
				return runDockerCliAction(rootPath || workspaceRoot || process.cwd(), args);
			},
			cppStaticAnalyze: async ({ filePath, rootPath, autoFix }) => {
				const res = await runCppStaticAnalysis({
					filePath,
					workspaceRoot: rootPath || workspaceRoot || process.cwd(),
					autoFix,
				});
				if (res.findings.length > 0) {
					try {
						rpc.send.lspDiagnostics({
							filePath,
							diagnostics: res.findings.map((f) => ({
								line: Math.max(0, f.line - 1),
								col: Math.max(0, f.col - 1),
								endLine: Math.max(0, f.line - 1),
								endCol: Math.max(1, f.col + 12),
								severity: f.severity,
								message: `[${f.tool}:${f.checkId}] ${f.message}`,
								source: f.tool,
							})),
						});
					} catch {}
				}
				return res;
			},
			cppIncludeGraph: ({ filePath, rootPath }) => {
				return analyzeCppIncludeGraph(filePath, rootPath || workspaceRoot || process.cwd());
			},
			cppEnsurePragmaOnce: ({ filePath }) => {
				return ensurePragmaOnceHeader(filePath);
			},
			cppStructLayout: ({ source }) => {
				return { layouts: inspectCppStructLayouts(source) };
			},
			cppScratchpadRun: (params) => {
				return probeAndRunCppScratchpad(params);
			},
			licenseGetStatus: () => {
				return licenseManager.getSnapshot();
			},
			licenseActivate: async (input) => {
				const result = await licenseManager.activateLicense(input);
				const extensionsPayload = extensionManager.setGlobalLicenseMode(
					result.snapshot.mode,
				);
				return { result, extensionsPayload };
			},
			licenseValidate: async () => {
				const result = await licenseManager.validateStoredLicense();
				const extensionsPayload = extensionManager.setGlobalLicenseMode(
					result.snapshot.mode,
				);
				return { result, extensionsPayload };
			},
			licenseRemove: async ({ password }) => {
				const result = await licenseManager.removeLicense(password ?? "");
				const extensionsPayload = extensionManager.setGlobalLicenseMode(
					result.snapshot.mode,
				);
				return { result, extensionsPayload };
			},
			licenseRevealKey: () => {
				return licenseManager.revealLicenseKey();
			},
			cppRunSanitizer: (params) => {
				return runCppWithSanitizer(params);
			},
			cppScanModules: ({ rootPath }) => {
				return { edges: scanCppModuleGraph(rootPath || workspaceRoot || process.cwd()) };
			},
			cppUnwindTemplates: ({ rawStderr }) => {
				return { chains: unwindCppTemplateErrors(rawStderr) };
			},
			cppInspectPackages: ({ rootPath }) => {
				return inspectCppPackages(rootPath || workspaceRoot || process.cwd());
			},
			cppWriteClangTidy: ({ rootPath, preset }) => {
				return { path: writeDotClangTidy(rootPath || workspaceRoot || process.cwd(), preset) };
			},
			studioLspServers: () => {
				return { servers: listDetectedLspServers() };
			},
			studioFormatDocument: ({ filePath, text, rootPath }) => {
				return formatDocumentByLanguage(filePath, text, rootPath || workspaceRoot || undefined);
			},
			studioFileHistoryList: ({ filePath }) => {
				return { revisions: store.listLocalFileRevisions(filePath) };
			},
			studioLogTail: ({ filePath, maxLines, levelFilter }) => {
				return tailAndParseLogFile(filePath, maxLines, levelFilter);
			},
			studioDepsAudit: ({ rootPath }) => {
				return auditWorkspaceDependencies(rootPath || workspaceRoot || process.cwd());
			},
			studioGhCommunitySnapshot: ({ rootPath }) => {
				return getGhCommunitySnapshot(rootPath || workspaceRoot || process.cwd());
			},
			studioSshList: ({ rootPath }) => {
				return { profiles: store.listSshProfiles(rootPath || workspaceRoot || process.cwd()) };
			},
			studioSshSave: ({ profile }) => {
				return { profiles: store.saveSshProfile(profile) };
			},
			studioSshDelete: ({ rootPath, id }) => {
				return { profiles: store.deleteSshProfile(rootPath || workspaceRoot || process.cwd(), id) };
			},
			studioSshRun: (params) => {
				return runSshRemoteCommand(params);
			},
			studioCronList: ({ rootPath }) => {
				return { jobs: store.listCronJobs(rootPath || workspaceRoot || process.cwd()) };
			},
			studioCronSave: ({ job }) => {
				return { jobs: store.saveCronJob(job) };
			},
			studioCronDelete: ({ rootPath, id }) => {
				return { jobs: store.deleteCronJob(rootPath || workspaceRoot || process.cwd(), id) };
			},
			studioCronPreview: ({ expression }) => {
				return { nextRuns: computeNextCronRuns(expression, 8) };
			},
		},
	},
});

const ptyPumpInterval = setInterval(() => {
	for (const [ptyId, term] of ptySessions.entries()) {
		const chunk = term.read();
		if (chunk.length > 0) {
			try {
				rpc.send.ptyOutput({ ptyId, data: chunk });
			} catch {}
		}
		if (!term.isAlive()) {
			term.destroy();
			ptySessions.delete(ptyId);
			try {
				rpc.send.ptyExit({ ptyId });
			} catch {}
		}
	}
}, 16);

function detectBuildChannel(): string {
	const candidates = [
		resolve(import.meta.dir, "../../version.json"),
		resolve(dirname(process.execPath), "../Resources/version.json"),
	];
	for (const candidate of candidates) {
		if (existsSync(candidate)) {
			try {
				const parsed = JSON.parse(readFileSync(candidate, "utf8")) as {
					channel?: string;
				};
				if (parsed.channel) return parsed.channel;
			} catch {}
		}
	}
	return "stable";
}

async function getMainViewUrl(): Promise<string> {
	const channel = detectBuildChannel();
	if (channel === "dev") {
		try {
			await fetch(DEV_SERVER_URL, { method: "HEAD" });
			return DEV_SERVER_URL;
		} catch {
			// Fall back to bundled dist view
		}
	}
	return "views://mainview/index.html";
}

const url = await getMainViewUrl();

mainWindow = new BrowserWindow({
	title: "Longwang — Polyglot Code Studio",
	url,
	rpc,
	titleBarStyle: "hidden",
	frame: {
		width: 1440,
		height: 920,
	},
});

mainWindow.on("close", () => {
	clearInterval(ptyPumpInterval);
	stopGhRunWatch();
	for (const pt of pieceTables.values()) {
		pt.destroy();
	}
	pieceTables.clear();
	for (const pty of ptySessions.values()) {
		pty.destroy();
	}
	ptySessions.clear();
	lspManager.shutdownAll();
});

console.log(`Longwang v${APP_VERSION} started (${getCoreVersion()})`);

// Check GitHub Releases & Licensor heartbeat once on app startup
setTimeout(() => {
	void checkForUpdates().then((res) => {
		if (res.updateAvailable) {
			try {
				rpc.send.updateAvailable(res);
			} catch {}
		}
	});
	void licenseManager.validateStoredLicense().then((res) => {
		const extensionsPayload = extensionManager.setGlobalLicenseMode(
			res.snapshot.mode,
		);
		try {
			rpc.send.licenseUpdated({
				snapshot: res.snapshot,
				extensionsPayload,
			});
		} catch {}
	});
}, 1800);
