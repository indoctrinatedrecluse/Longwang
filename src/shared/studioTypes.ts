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
// Postman / Insomnia Grade API Studio
// ---------------------------------------------------------------------------
export interface ApiSavedRequest {
	id: string;
	workspaceRoot: string;
	name: string;
	folder?: string;
	method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";
	url: string;
	headersJson: string;
	body: string;
	queryParamsJson?: string;
	authType?: "none" | "bearer" | "basic" | "apikey";
	authConfigJson?: string;
	bodyMode?: "none" | "json" | "raw" | "urlencoded" | "graphql";
	graphqlVarsJson?: string;
	testScript?: string;
	updatedAt: number;
}

export interface ApiEnvVariable {
	key: string;
	value: string;
	secret?: boolean;
	enabled: boolean;
}

export interface ApiEnvironmentRecord {
	id: string;
	workspaceRoot: string;
	name: string;
	variables: ApiEnvVariable[];
	updatedAt: number;
}

export interface ApiTestAssertionResult {
	name: string;
	passed: boolean;
	message?: string;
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
	resolvedUrl?: string;
	testResults?: ApiTestAssertionResult[];
	updatedEnvVars?: Record<string, string>;
	error?: string;
}

export interface ApiCollectionRunResult {
	total: number;
	passed: number;
	failed: number;
	items: Array<{
		id: string;
		name: string;
		method: string;
		status: number;
		elapsedMs: number;
		ok: boolean;
		testResults: ApiTestAssertionResult[];
		error?: string;
	}>;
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

// ---------------------------------------------------------------------------
// 10 Additional General-Purpose (Polyglot) UI Studios (v0.4.0)
// ---------------------------------------------------------------------------
export interface EditorBookmarkItem {
	id: string;
	workspaceRoot: string;
	filePath: string;
	line: number;
	label: string;
	note: string;
	createdAt: number;
}

export interface UserSnippetItem {
	id: string;
	workspaceRoot: string;
	label: string;
	language: string;
	prefix: string;
	body: string;
	description: string;
	updatedAt: number;
}

export interface EncodingTransformResult {
	base64Encode: string;
	base64Decode: string;
	urlEncode: string;
	urlDecode: string;
	hexEncode: string;
	htmlEscape: string;
	md5: string;
	sha1: string;
	sha256: string;
	sha512: string;
	jwtDecoded?: string;
}

export interface EnvVarRow {
	key: string;
	value: string;
	line: number;
	missingInEnv?: boolean;
}

export interface EnvFileSnapshot {
	filePath: string;
	relPath: string;
	vars: EnvVarRow[];
	missingFromExample: string[];
	duplicateKeys: string[];
}

export interface HostPortEntry {
	localAddress: string;
	localPort: number;
	state: string;
	pid: number;
	processName: string;
}

export interface HostProcessEntry {
	pid: number;
	name: string;
	cpuSeconds: number;
	memoryMb: number;
}

export interface SystemTelemetrySnapshot {
	ports: HostPortEntry[];
	processes: HostProcessEntry[];
	error?: string;
}

export interface DockerContainerItem {
	id: string;
	name: string;
	image: string;
	status: string;
	state: string;
	ports: string;
}

export interface DockerImageItem {
	id: string;
	repository: string;
	tag: string;
	size: string;
}

export interface DockerWorkbenchSnapshot {
	dockerPath: string | null;
	daemonRunning: boolean;
	composeFiles: string[];
	dockerfiles: string[];
	containers: DockerContainerItem[];
	images: DockerImageItem[];
	error?: string;
}

// ---------------------------------------------------------------------------
// 5 C++ IDE Advanced Features (v0.4.0)
// ---------------------------------------------------------------------------
export type CppSanitizerPreset =
	| "none"
	| "asan-ubsan"
	| "tsan"
	| "perf-o3";

export interface CppStaticFinding {
	tool: "clang-tidy" | "cppcheck";
	filePath: string;
	line: number;
	col: number;
	severity: "error" | "warning" | "info";
	checkId: string;
	message: string;
}

export interface CppStaticAnalysisResult {
	ok: boolean;
	toolUsed: string;
	elapsedMs: number;
	findings: CppStaticFinding[];
	rawOutput: string;
}

export interface CppIncludeNode {
	header: string;
	resolvedPath: string | null;
	system: boolean;
	depth: number;
	line: number;
	cycle?: boolean;
	hasHeaderGuard?: boolean;
}

export interface CppIncludeGraphResult {
	rootFile: string;
	rootHasPragmaOnce: boolean;
	duplicateIncludes: string[];
	nodes: CppIncludeNode[];
}

export interface CppStructFieldLayout {
	name: string;
	typeName: string;
	offset: number;
	size: number;
	align: number;
	paddingBefore: number;
}

export interface CppStructLayout {
	structName: string;
	totalSize: number;
	alignment: number;
	tailPadding: number;
	source: "compiler" | "abi-model";
	fields: CppStructFieldLayout[];
}

export interface CppFeatureProbeItem {
	macro: string;
	label: string;
	value: string;
	supported: boolean;
}

export interface CppScratchpadResult {
	ok: boolean;
	compilerUsed: string;
	exitCode: number;
	elapsedMs: number;
	stdout: string;
	stderr: string;
	featureProbes?: CppFeatureProbeItem[];
}
