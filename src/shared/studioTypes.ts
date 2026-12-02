// Shared types for Longwang's 10 Built-in Functional UI Studios

export interface GitCommitNode {
	hash: string;
	parents: string[];
	author: string;
	date: string;
	refs: string[];
	subject: string;
}

export interface GitBranchItem {
	name: string;
	current: boolean;
	remote: boolean;
	upstream?: string;
}

export interface GitStashItem {
	ref: string;
	message: string;
}

export interface GhWorkflowRun {
	databaseId: number;
	displayTitle: string;
	workflowName: string;
	status: string;
	conclusion: string;
	headBranch: string;
	event: string;
	createdAt: string;
	url: string;
}

export interface GhPrItem {
	number: number;
	title: string;
	state: string;
	headRefName: string;
	author: string;
	url: string;
	isDraft: boolean;
	reviewDecision?: string;
}

export interface GhIssueItem {
	number: number;
	title: string;
	state: string;
	author: string;
	labels: string[];
	url: string;
}

export interface GhReleaseItem {
	tagName: string;
	name: string;
	isPrerelease: boolean;
	publishedAt: string;
	url: string;
}

export interface GitGhStudioSnapshot {
	gitAvailable: boolean;
	ghPath: string | null;
	ghAuthenticated: boolean;
	ghRepoSlug: string | null;
	commits: GitCommitNode[];
	branches: GitBranchItem[];
	stashes: GitStashItem[];
	tags: string[];
	runs: GhWorkflowRun[];
	prs: GhPrItem[];
	issues: GhIssueItem[];
	releases: GhReleaseItem[];
	error?: string;
}

export interface GhRunWatchEvent {
	runId: number;
	line: string;
	finished: boolean;
	ok?: boolean;
}

// ---------------------------------------------------------------------------
// Test Explorer
// ---------------------------------------------------------------------------
export type TestFrameworkId = "ctest" | "bun" | "cargo" | "go" | "pytest";

export interface DiscoveredTestCase {
	id: string;
	name: string;
	suite: string;
	framework: TestFrameworkId;
	filePath?: string;
	line?: number;
	status: "idle" | "running" | "passed" | "failed" | "skipped";
	durationMs?: number;
	output?: string;
}

export interface TestSuiteDiscoveryResult {
	frameworksDetected: TestFrameworkId[];
	tests: DiscoveredTestCase[];
}

export interface TestExecutionResult {
	ok: boolean;
	exitCode: number;
	elapsedMs: number;
	output: string;
	passedCount: number;
	failedCount: number;
	results: Array<{
		id: string;
		status: "passed" | "failed" | "skipped";
		durationMs?: number;
		output?: string;
	}>;
}

// ---------------------------------------------------------------------------
// CMake Presets & C++ Dependency Inspector
// ---------------------------------------------------------------------------
export interface CmakePresetEntry {
	name: string;
	kind: "configure" | "build" | "test";
	displayName?: string;
	description?: string;
	generator?: string;
	binaryDir?: string;
	configurePreset?: string;
	buildType?: string;
	sourceFile: string;
}

export interface CppDependencyPackage {
	name: string;
	source: "CMake:find_package" | "CMake:FetchContent" | "vcpkg.json" | "conanfile" | "vcpkg-installed";
	version?: string;
	detail?: string;
}

export interface CmakeDepsSnapshot {
	hasCMakeLists: boolean;
	hasPresetsJson: boolean;
	presets: CmakePresetEntry[];
	packages: CppDependencyPackage[];
	vcpkgPath: string | null;
	conanPath: string | null;
	cmakePath: string | null;
	ninjaPath: string | null;
	vcpkgManifestPath: string | null;
	conanFilePath: string | null;
	presetFlagsAudit: Array<{ label: string; enabled: boolean; detail: string }>;
}

// ---------------------------------------------------------------------------
// Performance & Build Profiler
// ---------------------------------------------------------------------------
export interface FlameHotspot {
	name: string;
	category: string;
	totalMs: number;
	count: number;
	pct: number;
	detail?: string;
}

export interface ProfilerResult {
	ok: boolean;
	mode: "clang-ftime-trace" | "ninja-log" | "micro-bench";
	totalMs: number;
	hotspots: FlameHotspot[];
	summary: string;
	rawLog?: string;
	benchStats?: {
		iterations: number;
		minMs: number;
		meanMs: number;
		medianMs: number;
		p95Ms: number;
		maxMs: number;
	};
}

// ---------------------------------------------------------------------------
// REST / API Scratchpad
// ---------------------------------------------------------------------------
export interface ApiSavedRequest {
	id: string;
	workspaceRoot: string;
	name: string;
	method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";
	url: string;
	headersJson: string;
	body: string;
	updatedAt: number;
}

export interface ApiHttpResponse {
	ok: boolean;
	status: number;
	statusText: string;
	elapsedMs: number;
	byteLength: number;
	headers: Record<string, string>;
	body: string;
	contentType: string;
	error?: string;
}

// ---------------------------------------------------------------------------
// SQLite / CSV Data Browser
// ---------------------------------------------------------------------------
export interface DbDataSourceItem {
	path: string;
	relPath: string;
	kind: "sqlite" | "csv" | "tsv" | "duckdb";
	sizeBytes: number;
}

export interface DbTableSchema {
	name: string;
	kind: "table" | "view" | "csv";
	rowCount?: number;
	columns: Array<{ name: string; type: string; pk?: boolean; notnull?: boolean }>;
}

export interface DbQueryResult {
	ok: boolean;
	columns: string[];
	rows: Array<Record<string, unknown>>;
	rowCount: number;
	elapsedMs: number;
	message?: string;
	error?: string;
}

// ---------------------------------------------------------------------------
// PE / ELF Binary Inspector
// ---------------------------------------------------------------------------
export interface BinaryFileEntry {
	path: string;
	relPath: string;
	sizeBytes: number;
	ext: string;
}

export interface PeSectionInfo {
	name: string;
	virtualAddress: string;
	virtualSize: number;
	rawSize: number;
	characteristics: string;
}

export interface BinaryInspectionResult {
	ok: boolean;
	filePath: string;
	fileSize: number;
	format: "PE32+" | "PE32" | "ELF" | "COFF/Archive" | "Unknown";
	machine: string;
	subsystem?: string;
	entryPointRva?: string;
	imageBase?: string;
	timestamp?: string;
	sections: PeSectionInfo[];
	imports: string[];
	exports: string[];
	disassembly?: string;
	hexPage: string;
	hexOffset: number;
	error?: string;
}

// ---------------------------------------------------------------------------
// Code Lens, Git Blame & TODO Radar
// ---------------------------------------------------------------------------
export interface GitBlameLineInfo {
	line: number;
	hash: string;
	author: string;
	date: string;
	summary: string;
	code: string;
}

export interface TodoRadarItem {
	filePath: string;
	relPath: string;
	line: number;
	tag: "TODO" | "FIXME" | "HACK" | "BUG" | "NOTE" | "XXX";
	text: string;
}

export interface FileComplexityMetrics {
	totalLines: number;
	codeLines: number;
	commentLines: number;
	blankLines: number;
	includeCount: number;
	symbolCount: number;
}

// ---------------------------------------------------------------------------
// Task Runner & Build Script Matrix
// ---------------------------------------------------------------------------
export type TaskSourceKind =
	| "package.json"
	| "cmake"
	| "powershell"
	| "vscode-tasks"
	| "cargo"
	| "go"
	| "makefile"
	| "custom";

export interface WorkspaceTaskItem {
	id: string;
	name: string;
	command: string;
	cwd: string;
	source: TaskSourceKind;
	detail?: string;
}

// ---------------------------------------------------------------------------
// Debug Studio Pro Extended Types
// ---------------------------------------------------------------------------
export interface GdbThreadInfo {
	id: string;
	targetId: string;
	name?: string;
	frameFunc?: string;
	state: string;
	current: boolean;
}

export interface GdbRegisterEntry {
	number: number;
	name: string;
	value: string;
}

export interface GdbDisasmLine {
	address: string;
	funcName?: string;
	offset?: number;
	inst: string;
}
