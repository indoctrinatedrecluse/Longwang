import {
	AlertTriangle,
	ArrowLeftRight,
	Braces,
	Bug,
	Cpu,
	Eraser,
	FileCode2,
	FilePlus2,
	FlaskConical,
	FolderPlus,
	Hammer,
	Lock,
	Play,
	Plus,
	Save,
	Search,
	Settings2,
	ShieldCheck,
	Sparkles,
	Trash2,
	Wand2,
} from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import type {
	CppAssemblyResult,
	CppRunConfig,
	CppRunConfigMode,
	DebugSessionState,
} from "../../shared/ideTypes";
import type {
	CppSanitizerPreset,
	CppScratchpadResult,
	CppStaticAnalysisResult,
} from "../../shared/studioTypes";
import { hostRpc } from "../lib/rpcClient";
import type {
	CppBuildResult,
	CppOutlineResult,
	CppProjectInfo,
	CppSymbolLocation,
} from "../../shared/rpcSchema";
import CompilerExplorerPanel from "./CompilerExplorerPanel";
import DebuggerPanel from "./DebuggerPanel";

export interface CppKilnPanelProps {
	activeFile: string | null;
	activeText: string;
	activeIsCpp: boolean;
	cppExtensionEnabled: boolean;
	gdbExtensionEnabled: boolean;
	explorerExtensionEnabled: boolean;
	cppInfo: CppProjectInfo | null;
	cppOutline: CppOutlineResult | null;
	cppBuildResult: CppBuildResult | null;
	cppBuilding: boolean;
	preferredCompilerId: string;
	onSelectCompiler: (compilerId: string) => void;
	cppStandard: "c++23" | "c++20" | "c++17";
	onSelectCppStandard: (std: "c++23" | "c++20" | "c++17") => void;
	sanitizerPreset: CppSanitizerPreset;
	onSelectSanitizerPreset: (preset: CppSanitizerPreset) => void;
	onApplyActiveText?: (newText: string) => void;
	debugState: DebugSessionState;
	breakpoints: Array<{ filePath: string; line: number }>;
	runConfigs: CppRunConfig[];
	activeRunConfigId: string;
	onSelectRunConfig: (id: string) => void;
	onSaveRunConfig: (config: CppRunConfig) => Promise<void>;
	onDeleteRunConfig: (id: string) => Promise<void>;
	onUnifiedRun: () => Promise<void>;
	onStartDebug: () => Promise<void>;
	onStartDebugConfig: () => Promise<void>;
	onDebugAction: (
		action: "continue" | "stepOver" | "stepInto" | "stepOut" | "stop",
	) => Promise<void>;
	onDebugEval: (expr: string) => Promise<string>;
	onDebugConsoleCmd: (cmd: string) => Promise<void>;
	onRemoveBreakpoint: (filePath: string, line: number) => void;
	onClearBreakpoints: () => void;
	workspaceRoot: string;
	onExploreCpp: (
		mode: "assembly" | "preprocessed",
		optLevel: "-O0" | "-O1" | "-O2" | "-O3",
	) => Promise<CppAssemblyResult>;
	onOpenExtensionManager: () => void;
	onOpenFile: (path: string, line?: number, col?: number) => void;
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
}

export default function CppKilnPanel(props: CppKilnPanelProps) {
	const [kilnTab, setKilnTab] = createSignal<"build" | "debug" | "explore" | "tidy">("build");
	const [tidyResult, setTidyResult] = createSignal<CppStaticAnalysisResult | null>(null);
	const [tidyBusy, setTidyBusy] = createSignal(false);
	const [scratchCode, setScratchCode] = createSignal(
		`#include <iostream>\n#include <vector>\n\nint main() {\n\tstd::vector<int> v{1, 2, 3};\n\tstd::cout << "Dragon C++23 size=" << v.size() << "\\n";\n\treturn 0;\n}`,
	);
	const [scratchResult, setScratchResult] = createSignal<CppScratchpadResult | null>(null);
	const [scratchBusy, setScratchBusy] = createSignal(false);

	async function runStaticAnalysis(autoFix = false) {
		if (!props.activeFile || !props.activeIsCpp) return;
		setTidyBusy(true);
		try {
			const res = await hostRpc.cppStaticAnalyze({
				filePath: props.activeFile,
				rootPath: props.workspaceRoot,
				autoFix,
			});
			setTidyResult(res);
		} finally {
			setTidyBusy(false);
		}
	}

	async function runScratchpad(probeMacrosOnly: boolean) {
		setScratchBusy(true);
		try {
			const res = await hostRpc.cppScratchpadRun({
				code: scratchCode(),
				probeMacrosOnly,
				cppStandard: props.cppStandard,
				sanitizerPreset: props.sanitizerPreset,
				preferredCompilerId: props.preferredCompilerId || undefined,
			});
			setScratchResult(res);
		} finally {
			setScratchBusy(false);
		}
	}
	const [buildConfig, setBuildConfig] = createSignal<
		"Debug" | "Release" | "RelWithDebInfo"
	>("Release");
	const [selectedTarget, setSelectedTarget] = createSignal("");
	const [exeArgs, setExeArgs] = createSignal("");
	const [scaffoldName, setScaffoldName] = createSignal("dragon_app");
	const [symbolQuery, setSymbolQuery] = createSignal("");
	const [symbolResults, setSymbolResults] = createSignal<CppSymbolLocation[]>([]);
	const [editingConfig, setEditingConfig] = createSignal(false);
	const [draftId, setDraftId] = createSignal("");
	const [draftName, setDraftName] = createSignal("Debug Target");
	const [draftMode, setDraftMode] = createSignal<CppRunConfigMode>("cmake-target");
	const [draftTarget, setDraftTarget] = createSignal("");
	const [draftExe, setDraftExe] = createSignal("");
	const [draftArgs, setDraftArgs] = createSignal("");
	const [draftCwd, setDraftCwd] = createSignal("");
	const [draftBuildConfig, setDraftBuildConfig] = createSignal<
		"Debug" | "Release" | "RelWithDebInfo"
	>("Debug");

	const activeRunConfig = () =>
		props.runConfigs.find((c) => c.id === props.activeRunConfigId) ?? null;

	function openConfigEditor(existing?: CppRunConfig | null) {
		if (existing) {
			setDraftId(existing.id);
			setDraftName(existing.name);
			setDraftMode(existing.mode);
			setDraftTarget(existing.targetName ?? "");
			setDraftExe(existing.executablePath ?? "");
			setDraftArgs(existing.args ?? "");
			setDraftCwd(existing.cwd ?? "");
			setDraftBuildConfig(existing.buildConfig);
		} else {
			setDraftId("");
			const defTarget = props.cppInfo?.targets[0] ?? "";
			setDraftMode(props.cppInfo?.hasCMake ? "cmake-target" : "active-file");
			setDraftName(defTarget ? `Run ${defTarget}` : "Active C++ File");
			setDraftTarget(defTarget);
			setDraftExe(props.cppInfo?.executables[0] ?? "");
			setDraftArgs("");
			setDraftCwd("");
			setDraftBuildConfig("Debug");
		}
		setEditingConfig(true);
	}

	async function handleSaveConfigForm(e: Event) {
		e.preventDefault();
		if (!props.workspaceRoot) return;
		const id = draftId() || crypto.randomUUID();
		await props.onSaveRunConfig({
			id,
			workspaceRoot: props.workspaceRoot,
			name: draftName().trim() || "Custom C++ Run",
			mode: draftMode(),
			targetName: draftTarget().trim() || undefined,
			executablePath: draftExe().trim() || undefined,
			args: draftArgs(),
			cwd: draftCwd().trim() || undefined,
			buildConfig: draftBuildConfig(),
			cppStandard: props.cppStandard,
			updatedAt: Date.now(),
		});
		props.onSelectRunConfig(id);
		setEditingConfig(false);
	}

	async function handleSymbolSearch(e: Event) {
		e.preventDefault();
		if (!symbolQuery().trim()) return;
		const res = await props.onSearchCppSymbol(symbolQuery().trim());
		setSymbolResults(res);
	}

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2.5">
				<div class="flex items-center justify-between">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
							Dragon Kiln · C/C++23 IDE
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							CMake · MSVC/Ninja · CTest · Outline
						</div>
					</div>
					<Show when={props.activeIsCpp}>
						<div class="flex items-center gap-1">
							<button
								type="button"
								title="Switch Header/Source (Alt+O)"
								onClick={() => void props.onCppSwitchCompanion()}
								class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-text)]"
							>
								<ArrowLeftRight class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="Create Companion Header/Source (.hpp/.cpp)"
								onClick={() => void props.onCppCreateCompanion()}
								class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)]"
							>
								<FilePlus2 class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="Format with clang-format (Shift+Alt+F)"
								onClick={() => void props.onCppFormat()}
								class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-jade)]"
							>
								<Wand2 class="w-3.5 h-3.5" />
							</button>
						</div>
					</Show>
				</div>

				{/* Toolchain Badges & Compiler/Standard Selector */}
				<Show when={props.cppInfo}>
					{(info) => {
						const activeComp = () =>
							info().toolchain.compilers.find(
								(c) =>
									c.id ===
									(props.preferredCompilerId ||
										info().toolchain.activeCompilerId),
							) ?? info().toolchain.compilers[0];
						return (
							<div class="space-y-1.5">
								<div class="flex flex-wrap gap-1 text-[10px] font-mono-code">
									<span
										title={activeComp()?.cxxPath ?? "No compiler found"}
										class={`px-1.5 py-0.5 rounded border ${
											info().toolchain.compilers.length > 0
												? "border-[var(--lw-jade)]/40 text-[var(--lw-jade)]"
												: "border-[var(--lw-cinnabar)]/40 text-[var(--lw-cinnabar)]"
										}`}
									>
										{activeComp()?.name ?? "No C++ Compiler"}
									</span>
									<span
										class={`px-1.5 py-0.5 rounded border ${
											info().hasCMake
												? "border-[var(--lw-jade)]/40 text-[var(--lw-jade)]"
												: "border-[var(--lw-border)] text-[var(--lw-muted)]"
										}`}
									>
										{info().hasCMake ? "CMake" : "No CMake"}
									</span>
									<span
										class={`px-1.5 py-0.5 rounded border ${
											info().toolchain.clangFormatPath
												? "border-[var(--lw-jade)]/40 text-[var(--lw-jade)]"
												: "border-[var(--lw-border)] text-[var(--lw-muted)]"
										}`}
									>
										{info().toolchain.clangFormatPath
											? "clang-format"
											: "No fmt"}
									</span>
									<span
										class={`px-1.5 py-0.5 rounded border ${
											info().toolchain.clangdPath
												? "border-[var(--lw-jade)]/40 text-[var(--lw-jade)]"
												: "border-[var(--lw-amber)]/40 text-[var(--lw-amber)]"
										}`}
									>
										{info().toolchain.clangdPath
											? "clangd LSP"
											: "C++23 Intel"}
									</span>
								</div>

								<div class="grid grid-cols-3 gap-1.5">
									<select
										aria-label="C++ Compiler Toolchain"
										value={
											props.preferredCompilerId ||
											info().toolchain.activeCompilerId ||
											""
										}
										onChange={(e) =>
											props.onSelectCompiler(e.currentTarget.value)
										}
										class="col-span-2 px-1.5 py-1 text-[11px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
									>
										<Show
											when={info().toolchain.compilers.length > 0}
											fallback={<option value="">No Compiler Detected</option>}
										>
											<For each={info().toolchain.compilers}>
												{(comp) => (
													<option value={comp.id}>
														{comp.name} ({comp.source}
														{comp.version ? ` · ${comp.version}` : ""})
													</option>
												)}
											</For>
										</Show>
									</select>
									<select
										aria-label="C++ Language Standard"
										value={props.cppStandard}
										onChange={(e) =>
											props.onSelectCppStandard(
												e.currentTarget.value as "c++23" | "c++20" | "c++17",
											)
										}
										class="px-1.5 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-jade)]"
									>
										<option value="c++23">C++23</option>
										<option value="c++20">C++20</option>
										<option value="c++17">C++17</option>
									</select>
								</div>
								<div class="flex items-center gap-1.5">
									<span class="text-[10px] text-[var(--lw-muted)] shrink-0">
										Sanitizer / Opt:
									</span>
									<select
										aria-label="C++ Sanitizer and Optimization Preset"
										value={props.sanitizerPreset}
										onChange={(e) =>
											props.onSelectSanitizerPreset(
												e.currentTarget.value as CppSanitizerPreset,
											)
										}
										class="flex-1 min-w-0 px-1.5 py-1 text-[10.5px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-amber)]"
									>
										<option value="none">Standard (Default)</option>
										<option value="asan-ubsan">ASan + UBSan (-fsanitize=address)</option>
										<option value="tsan">ThreadSanitizer (-fsanitize=thread)</option>
										<option value="perf-o3">Max Optimization (-O3 / O2)</option>
									</select>
								</div>
							</div>
						);
					}}
				</Show>

				{/* Scaffold CMake C++23 Project when no CMakeLists.txt exists */}
				<Show when={props.cppInfo && !props.cppInfo.hasCMake}>
					<div class="p-2 rounded border border-[var(--lw-amber)]/35 bg-[var(--lw-bg-void)] space-y-1.5">
						<div class="text-[11px] font-medium text-[var(--lw-amber)]">
							No CMakeLists.txt detected
						</div>
						<div class="flex gap-1.5">
							<input
								type="text"
								value={scaffoldName()}
								onInput={(e) => setScaffoldName(e.currentTarget.value)}
								placeholder="project_name"
								aria-label="New C++23 CMake project name"
								class="flex-1 min-w-0 px-2 py-1 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
							/>
							<button
								type="button"
								onClick={() => void props.onCppScaffold(scaffoldName())}
								class="px-2 py-1 text-xs rounded bg-[var(--lw-amber)] text-[#120b02] font-semibold flex items-center gap-1"
							>
								<FolderPlus class="w-3 h-3" />
								Init C++23
							</button>
						</div>
					</div>
				</Show>

				{/* Build Config & Target Controls */}
				<Show when={props.cppInfo?.hasCMake}>
					<div class="grid grid-cols-2 gap-1.5">
						<select
							aria-label="CMake Build Configuration"
							value={buildConfig()}
							onChange={(e) =>
								setBuildConfig(
									e.currentTarget.value as "Debug" | "Release" | "RelWithDebInfo",
								)
							}
							class="px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
						>
							<option value="Release">Release</option>
							<option value="Debug">Debug</option>
							<option value="RelWithDebInfo">RelWithDebInfo</option>
						</select>
						<select
							aria-label="CMake Target"
							value={selectedTarget()}
							onChange={(e) => setSelectedTarget(e.currentTarget.value)}
							class="px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
						>
							<option value="">All Targets</option>
							<For each={props.cppInfo?.targets ?? []}>
								{(t) => <option value={t}>{t}</option>}
							</For>
						</select>
					</div>
				</Show>

				<div class="flex flex-wrap gap-1.5">
					<button
						type="button"
						disabled={props.cppBuilding || (!activeRunConfig() && !props.activeIsCpp)}
						onClick={() => void props.onUnifiedRun()}
						class="flex-1 min-w-[110px] flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-[var(--lw-jade)] text-[#041014] text-xs font-semibold hover:opacity-90 disabled:opacity-45"
					>
						<Play class="w-3.5 h-3.5 shrink-0" />
						<span class="truncate">
							{activeRunConfig() ? `Run: ${activeRunConfig()!.name}` : "Run Active File"}
						</span>
					</button>
					<Show when={props.cppInfo?.hasCMake}>
						<button
							type="button"
							disabled={props.cppBuilding}
							onClick={() =>
								void props.onCppBuild(
									buildConfig(),
									selectedTarget() || undefined,
								)
							}
							class="flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-[var(--lw-amber)] text-[#120b02] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
						>
							<Hammer class="w-3.5 h-3.5" />
							{props.cppBuilding ? "Forging..." : "Build"}
						</button>
						<button
							type="button"
							title="Clean CMake Artifacts"
							disabled={props.cppBuilding}
							onClick={() => void props.onCppClean()}
							class="px-2 py-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-cinnabar)] text-xs"
						>
							<Eraser class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							disabled={props.cppBuilding}
							onClick={() => void props.onCppTest()}
							class="flex items-center justify-center gap-1 px-2.5 py-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-xs"
						>
							<FlaskConical class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
							CTest
						</button>
					</Show>
					<Show when={props.activeIsCpp && activeRunConfig()}>
						<button
							type="button"
							title="Compile & Run Active Single C++ File"
							disabled={props.cppBuilding}
							onClick={() => void props.onCppRunSingle()}
							class="flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-[var(--lw-jade)]/50 bg-[color-mix(in_srgb,var(--lw-jade)_14%,transparent)] text-[var(--lw-jade)] text-xs font-medium hover:opacity-90 disabled:opacity-50"
						>
							<Play class="w-3.5 h-3.5" />
							File
						</button>
					</Show>
				</div>

				{/* Run Configuration Selector & Drawer */}
				<div class="space-y-1.5 pt-0.5">
					<div class="flex items-center gap-1 min-w-0">
						<select
							aria-label="C++ Run Configuration"
							value={props.activeRunConfigId}
							onChange={(e) => props.onSelectRunConfig(e.currentTarget.value)}
							class="flex-1 min-w-0 px-2 py-1 text-[11px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
						>
							<option value="">Auto: Active C++ File (F5)</option>
							<For each={props.runConfigs}>
								{(cfg) => (
									<option value={cfg.id}>
										{cfg.name} ({cfg.mode === "cmake-target" ? cfg.targetName || cfg.buildConfig : cfg.mode})
									</option>
								)}
							</For>
						</select>
						<button
							type="button"
							title="New Run Configuration"
							onClick={() => openConfigEditor(null)}
							class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-jade)] shrink-0"
						>
							<Plus class="w-3.5 h-3.5" />
						</button>
						<Show when={activeRunConfig()}>
							<button
								type="button"
								title="Edit Run Configuration"
								onClick={() => openConfigEditor(activeRunConfig())}
								class="p-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)] shrink-0"
							>
								<Settings2 class="w-3.5 h-3.5" />
							</button>
							<button
								type="button"
								title="Delete Run Configuration"
								onClick={() => void props.onDeleteRunConfig(activeRunConfig()!.id)}
								class="p-1 rounded border border-[var(--lw-border)] hover:border-rose-400 text-[var(--lw-muted)] hover:text-rose-400 shrink-0"
							>
								<Trash2 class="w-3.5 h-3.5" />
							</button>
						</Show>
					</div>

					<Show when={editingConfig()}>
						<form
							onSubmit={handleSaveConfigForm}
							class="p-2 rounded border border-[var(--lw-border-accent)] bg-[var(--lw-bg-void)] space-y-1.5 text-[11px]"
						>
							<div class="flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
								<span>{draftId() ? "Edit Run Config" : "New Run Config"}</span>
								<button
									type="button"
									onClick={() => setEditingConfig(false)}
									class="text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
								>
									Cancel
								</button>
							</div>
							<input
								type="text"
								value={draftName()}
								onInput={(e) => setDraftName(e.currentTarget.value)}
								placeholder="Config name..."
								class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
							/>
							<div class="grid grid-cols-2 gap-1">
								<select
									value={draftMode()}
									onChange={(e) =>
										setDraftMode(e.currentTarget.value as CppRunConfigMode)
									}
									class="px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
								>
									<option value="cmake-target">CMake Target</option>
									<option value="active-file">Active C++ File</option>
									<option value="executable">Custom .exe</option>
								</select>
								<select
									value={draftBuildConfig()}
									onChange={(e) =>
										setDraftBuildConfig(
											e.currentTarget.value as "Debug" | "Release" | "RelWithDebInfo",
										)
									}
									class="px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
								>
									<option value="Debug">Debug</option>
									<option value="Release">Release</option>
									<option value="RelWithDebInfo">RelWithDebInfo</option>
								</select>
							</div>
							<Show when={draftMode() === "cmake-target"}>
								<input
									type="text"
									value={draftTarget()}
									onInput={(e) => setDraftTarget(e.currentTarget.value)}
									placeholder={`CMake target (${props.cppInfo?.targets[0] ?? "all"})`}
									class="w-full px-2 py-1 font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
								/>
							</Show>
							<Show when={draftMode() === "executable"}>
								<input
									type="text"
									value={draftExe()}
									onInput={(e) => setDraftExe(e.currentTarget.value)}
									placeholder="Path to executable (.exe)..."
									class="w-full px-2 py-1 font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
								/>
							</Show>
							<input
								type="text"
								value={draftArgs()}
								onInput={(e) => setDraftArgs(e.currentTarget.value)}
								placeholder="CLI args (e.g. --port 8080)..."
								class="w-full px-2 py-1 font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
							/>
							<input
								type="text"
								value={draftCwd()}
								onInput={(e) => setDraftCwd(e.currentTarget.value)}
								placeholder="Working dir (blank = workspace root)"
								class="w-full px-2 py-1 font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
							/>
							<button
								type="submit"
								class="w-full py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center justify-center gap-1"
							>
								<Save class="w-3 h-3" />
								Save Configuration
							</button>
						</form>
					</Show>
				</div>

				<Show when={props.cppInfo && !props.cppInfo.hasClangFormatConfig}>
					<button
						type="button"
						onClick={() => void props.onWriteClangFormat("LLVM")}
						class="w-full py-1 px-2 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[11px] text-[var(--lw-muted)] hover:text-[var(--lw-text)] flex items-center justify-center gap-1"
					>
						<FileCode2 class="w-3 h-3" />
						Create .clang-format (LLVM C++23)
					</button>
				</Show>
			</div>

			{/* Sub-tab Strip & Scrollable C++ IDE Body */}
			<div class="grid grid-cols-4 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-medium">
				<button
					type="button"
					onClick={() => setKilnTab("build")}
					class={`py-1.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
						kilnTab() === "build"
							? "border-[var(--lw-amber)] text-[var(--lw-amber)]"
							: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					}`}
				>
					<Hammer class="w-3 h-3" />
					<span>Build</span>
				</button>
				<button
					type="button"
					onClick={() => setKilnTab("debug")}
					class={`py-1.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
						kilnTab() === "debug"
							? "border-[var(--lw-jade)] text-[var(--lw-jade)]"
							: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					}`}
				>
					<Bug class="w-3 h-3" />
					<span>Debug</span>
				</button>
				<button
					type="button"
					onClick={() => setKilnTab("explore")}
					class={`py-1.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
						kilnTab() === "explore"
							? "border-[var(--lw-jade)] text-[var(--lw-jade)]"
							: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					}`}
				>
					<Cpu class="w-3 h-3" />
					<span>ASM/ABI</span>
				</button>
				<button
					type="button"
					onClick={() => setKilnTab("tidy")}
					class={`py-1.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
						kilnTab() === "tidy"
							? "border-[var(--lw-amber)] text-[var(--lw-amber)]"
							: "border-transparent text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					}`}
				>
					<ShieldCheck class="w-3 h-3" />
					<span>Tidy/23</span>
				</button>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-3">
				<Show when={!props.cppExtensionEnabled}>
					<div class="p-2.5 rounded border border-[var(--lw-amber)]/50 bg-[color-mix(in_srgb,var(--lw-amber)_10%,var(--lw-bg-void))] space-y-1.5 text-xs">
						<div class="flex items-center gap-1.5 font-semibold text-[var(--lw-amber)]">
							<Lock class="w-3.5 h-3.5" />
							<span>C/C++23 Language Extension Disabled/Locked</span>
						</div>
						<p class="text-[11px] text-[var(--lw-muted)]">
							Syntax highlighting, local STL IntelliSense, and C++ compilation are gated by <code>longwang.cpp-dragon-kiln</code>.
						</p>
						<button
							type="button"
							onClick={props.onOpenExtensionManager}
							class="px-2.5 py-1 rounded bg-[var(--lw-amber)] text-[#140802] text-[11px] font-semibold"
						>
							Enable / Unlock in Extension Manager
						</button>
					</div>
				</Show>

				<Show when={kilnTab() === "debug"}>
					<Show
						when={props.gdbExtensionEnabled}
						fallback={
							<div class="p-2.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1.5 text-[11px] text-[var(--lw-muted)]">
								<div class="font-semibold text-[var(--lw-text)]">GDB Debugger UI Extension Disabled</div>
								<p>Enable <code>longwang.ui-cpp-gdb-debugger</code> in Extension Manager.</p>
								<button
									type="button"
									onClick={props.onOpenExtensionManager}
									class="px-2 py-1 rounded border border-[var(--lw-jade)] text-[var(--lw-jade)]"
								>
									Open Extension Manager
								</button>
							</div>
						}
					>
						<DebuggerPanel
							state={props.debugState}
							activeFile={props.activeFile}
							activeRunConfig={activeRunConfig()}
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
						/>
					</Show>
				</Show>

				<Show when={kilnTab() === "explore"}>
					<Show
						when={props.explorerExtensionEnabled}
						fallback={
							<div class="p-2.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1.5 text-[11px] text-[var(--lw-muted)]">
								<div class="font-semibold text-[var(--lw-text)]">ASM Explorer UI Extension Disabled</div>
								<p>Enable <code>longwang.ui-cpp-compiler-explorer</code> in Extension Manager.</p>
							</div>
						}
					>
						<CompilerExplorerPanel
							workspaceRoot={props.workspaceRoot}
							activeFile={props.activeFile}
							activeText={props.activeText}
							activeIsCpp={props.activeIsCpp}
							cppOutline={props.cppOutline}
							onOpenFile={props.onOpenFile}
							onApplyActiveText={props.onApplyActiveText}
							onExplore={props.onExploreCpp}
						/>
					</Show>
				</Show>

				<Show when={kilnTab() === "tidy"}>
					<div class="space-y-3 text-xs">
						{/* clang-tidy / cppcheck Static Analysis */}
						<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
							<div class="text-[10px] uppercase tracking-wider font-semibold text-[var(--lw-amber)] flex items-center gap-1">
								<ShieldCheck class="w-3.5 h-3.5" />
								Static Analyzer (clang-tidy / cppcheck)
							</div>
							<div class="flex gap-1.5">
								<button
									type="button"
									disabled={tidyBusy() || !props.activeIsCpp}
									onClick={() => void runStaticAnalysis(false)}
									class="flex-1 py-1 px-2 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px] disabled:opacity-45"
								>
									{tidyBusy() ? "Analyzing..." : "Analyze Active File"}
								</button>
								<button
									type="button"
									disabled={tidyBusy() || !props.activeIsCpp}
									onClick={() => void runStaticAnalysis(true)}
									class="py-1 px-2 rounded border border-[var(--lw-amber)] text-[var(--lw-amber)] text-[11px] disabled:opacity-45"
									title="Apply clang-tidy --fix"
								>
									--fix
								</button>
							</div>
							<Show when={tidyResult()}>
								{(res) => (
									<div class="space-y-1.5">
										<div class="text-[10px] font-mono-code text-[var(--lw-muted)]">
											Tool: {res().toolUsed} · {res().findings.length} findings ({res().elapsedMs}ms)
										</div>
										<For each={res().findings}>
											{(f) => (
												<button
													type="button"
													onClick={() => props.onOpenFile(f.filePath, f.line, f.col)}
													class="w-full text-left p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] hover:border-[var(--lw-amber)] text-[10.5px] font-mono-code"
												>
													<div class="text-[var(--lw-amber)]">
														[{f.checkId}] L{f.line}:{f.col}
													</div>
													<div class="text-[var(--lw-text)]">{f.message}</div>
												</button>
											)}
										</For>
										<Show when={res().findings.length === 0 && res().rawOutput}>
											<pre class="max-h-28 overflow-y-auto lw-scroll p-1.5 rounded bg-[var(--lw-bg-panel)] text-[10px] font-mono-code whitespace-pre-wrap">
												{res().rawOutput}
											</pre>
										</Show>
									</div>
								)}
							</Show>
						</div>

						{/* C++23 Interactive Scratchpad & Macro Feature Probe */}
						<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
							<div class="flex items-center justify-between">
								<span class="text-[10px] uppercase tracking-wider font-semibold text-[var(--lw-jade)] flex items-center gap-1">
									<Sparkles class="w-3.5 h-3.5" />
									C++23 Scratchpad &amp; Feature Probe
								</span>
								<button
									type="button"
									disabled={scratchBusy()}
									onClick={() => void runScratchpad(true)}
									class="px-2 py-0.5 rounded border border-[var(--lw-amber)] text-[var(--lw-amber)] text-[10px]"
								>
									Probe C++23 Macros
								</button>
							</div>
							<textarea
								rows={5}
								value={scratchCode()}
								onInput={(e) => setScratchCode(e.currentTarget.value)}
								class="w-full p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] font-mono-code text-[10.5px]"
							/>
							<button
								type="button"
								disabled={scratchBusy()}
								onClick={() => void runScratchpad(false)}
								class="w-full py-1 px-2 rounded bg-[var(--lw-amber)] text-[#120b02] font-semibold text-[11px] flex items-center justify-center gap-1"
							>
								<Play class="w-3 h-3" />
								{scratchBusy() ? "Running..." : `Run Scratchpad (${props.cppStandard})`}
							</button>
							<Show when={scratchResult()}>
								{(sr) => (
									<div class="space-y-1.5">
										<div class="text-[10px] font-mono-code text-[var(--lw-muted)]">
											{sr().compilerUsed} · exit {sr().exitCode} · {sr().elapsedMs}ms
										</div>
										<Show when={sr().featureProbes}>
											{(probes) => (
												<div class="space-y-0.5 font-mono-code text-[10px]">
													<For each={probes()}>
														{(p) => (
															<div class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)] flex items-center justify-between">
																<span class="text-[var(--lw-amber)]">{p.macro}</span>
																<span class={p.supported ? "text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}>
																	{p.value}
																</span>
															</div>
														)}
													</For>
												</div>
											)}
										</Show>
										<Show when={sr().stdout || sr().stderr}>
											<pre class="max-h-32 overflow-y-auto lw-scroll p-1.5 rounded bg-[var(--lw-bg-panel)] text-[10px] font-mono-code whitespace-pre-wrap">
												{[sr().stdout, sr().stderr].filter(Boolean).join("\n")}
											</pre>
										</Show>
									</div>
								)}
							</Show>
						</div>
					</div>
				</Show>

				<Show when={kilnTab() === "build"}>
				{/* Cross-Workspace Symbol Finder (F12 engine) */}
				<form onSubmit={handleSymbolSearch} class="space-y-1.5">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						Workspace Symbol Jump (F12)
					</div>
					<div class="flex gap-1">
						<input
							type="text"
							value={symbolQuery()}
							onInput={(e) => setSymbolQuery(e.currentTarget.value)}
							placeholder="Find class, struct, fn..."
							aria-label="Find C++ symbol"
							class="flex-1 min-w-0 px-2 py-1 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
						/>
						<button
							type="submit"
							class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-xs"
						>
							<Search class="w-3.5 h-3.5" />
						</button>
					</div>
					<Show when={symbolResults().length > 0}>
						<div class="space-y-0.5 max-h-28 overflow-y-auto lw-scroll">
							<For each={symbolResults()}>
								{(loc) => (
									<button
										type="button"
										onClick={() => props.onOpenFile(loc.filePath, loc.line, 1)}
										class="w-full flex items-center justify-between px-2 py-1 rounded hover:bg-[var(--lw-bg-elevated)] text-[11px] font-mono-code"
									>
										<span class="truncate text-[var(--lw-jade)]">
											{loc.name}
										</span>
										<span class="text-[var(--lw-muted)] shrink-0 ml-1">
											{loc.relPath.split("/").pop()}:{loc.line}
										</span>
									</button>
								)}
							</For>
						</div>
					</Show>
				</form>

				{/* Built Binaries Launcher */}
				<Show when={(props.cppInfo?.executables.length ?? 0) > 0}>
					<div class="space-y-1.5">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Built Binaries (ConPTY)
						</div>
						<input
							type="text"
							value={exeArgs()}
							onInput={(e) => setExeArgs(e.currentTarget.value)}
							placeholder="CLI arguments (optional)..."
							aria-label="Executable CLI arguments"
							class="w-full px-2 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
						/>
						<div class="space-y-1">
							<For each={props.cppInfo?.executables ?? []}>
								{(exe) => (
									<button
										type="button"
										onClick={() =>
											void props.onRunExecutableInPty(exe, exeArgs())
										}
										class="w-full flex items-center justify-between gap-2 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] hover:border-[var(--lw-jade)] text-xs font-mono-code"
									>
										<span class="truncate">{exe.split(/[/\\]/).pop()}</span>
										<Play class="w-3 h-3 text-[var(--lw-jade)] shrink-0" />
									</button>
								)}
							</For>
						</div>
					</div>
				</Show>

				{/* Active File Outline */}
				<Show when={props.activeIsCpp && props.cppOutline}>
					{(outline) => (
						<div class="space-y-2">
							<div class="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
								<Braces class="w-3 h-3 text-[var(--lw-jade)]" />
								<span>C++23 Symbols ({outline().symbols.length})</span>
							</div>
							<div class="space-y-0.5 max-h-44 overflow-y-auto lw-scroll">
								<For each={outline().symbols}>
									{(sym) => (
										<button
											type="button"
											onClick={() =>
												props.activeFile &&
												props.onOpenFile(props.activeFile, sym.line, 1)
											}
											class="w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded hover:bg-[var(--lw-bg-elevated)] text-left text-xs"
										>
											<span class="flex items-center gap-1.5 min-w-0">
												<span class="text-[9px] uppercase font-mono-code px-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] text-[var(--lw-amber)] shrink-0">
													{sym.kind.slice(0, 3)}
												</span>
												<span class="truncate font-mono-code text-[var(--lw-text)]">
													{sym.name}
												</span>
											</span>
											<span class="text-[10px] text-[var(--lw-muted)] shrink-0">
												:{sym.line}
											</span>
										</button>
									)}
								</For>
							</div>

							<Show when={outline().includes.length > 0}>
								<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold pt-1">
									#Includes ({outline().includes.length})
								</div>
								<div class="space-y-0.5 max-h-28 overflow-y-auto lw-scroll">
									<For each={outline().includes}>
										{(inc) => (
											<button
												type="button"
												onClick={() =>
													props.activeFile &&
													props.onOpenFile(props.activeFile, inc.line, 1)
												}
												class="w-full flex items-center justify-between px-2 py-0.5 rounded hover:bg-[var(--lw-bg-elevated)] text-[11px] font-mono-code text-[var(--lw-muted)]"
											>
												<span class="truncate">
													{inc.system ? `<${inc.header}>` : `"${inc.header}"`}
												</span>
												<span>:{inc.line}</span>
											</button>
										)}
									</For>
								</div>
							</Show>
						</div>
					)}
				</Show>

				{/* Build / CTest / Single-File Diagnostics & Output */}
				<Show when={props.cppBuildResult}>
					{(res) => (
						<div class="space-y-1.5">
							<div class="flex items-center justify-between text-[11px] font-mono-code">
								<span
									class={
										res().ok
											? "text-[var(--lw-jade)] font-semibold"
											: "text-rose-400 font-semibold"
									}
								>
									{res().ok ? "BUILD SUCCEEDED" : `FAILED (exit ${res().exitCode})`}
								</span>
								<span class="text-[var(--lw-muted)]">{res().elapsedMs}ms</span>
							</div>
							<Show when={res().diagnostics.length > 0}>
								<div class="space-y-1 max-h-36 overflow-y-auto lw-scroll">
									<div class="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
										<AlertTriangle class="w-3 h-3" />
										<span>Diagnostics ({res().diagnostics.length})</span>
									</div>
									<For each={res().diagnostics}>
										{(d) => (
											<button
												type="button"
												onClick={() => props.onOpenFile(d.filePath, d.line, d.col)}
												class="w-full text-left px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] hover:border-[var(--lw-amber)] text-[10.5px] font-mono-code space-y-0.5"
											>
												<div class="flex items-center justify-between gap-2">
													<span
														class={
															d.severity === "error"
																? "text-rose-400 font-semibold"
																: "text-[var(--lw-amber)] font-semibold"
														}
													>
														{d.severity.toUpperCase()}
													</span>
													<span class="text-[var(--lw-muted)] truncate">
														{d.filePath.split(/[/\\]/).pop()}:{d.line}:{d.col}
													</span>
												</div>
												<div class="text-[var(--lw-text)] line-clamp-2">
													{d.message}
												</div>
											</button>
										)}
									</For>
								</div>
							</Show>
							<pre class="max-h-44 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code whitespace-pre-wrap break-words text-[var(--lw-text)]">
								{res().output}
							</pre>
						</div>
					)}
				</Show>
				</Show>
			</div>
		</div>
	);
}
