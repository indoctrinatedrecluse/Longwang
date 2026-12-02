export interface PolyglotRunResult {
	ok: boolean;
	languageId: string;
	toolUsed: string;
	commandLine: string;
	exitCode: number;
	elapsedMs: number;
	stdout: string;
	stderr: string;
	error?: string;
}

export interface GitFileStatus {
	path: string;
	indexStatus: string;
	worktreeStatus: string;
	staged: boolean;
	unstaged: boolean;
	untracked: boolean;
}

export interface GitCommitEntry {
	hash: string;
	author: string;
	date: string;
	subject: string;
}

export interface GitRepoSummary {
	isRepo: boolean;
	branch: string;
	ahead: number;
	behind: number;
	files: GitFileStatus[];
	recentCommits: GitCommitEntry[];
	error?: string;
}

export interface GdbFrame {
	level: number;
	func: string;
	file: string;
	fullname?: string;
	line: number;
	addr: string;
}

export interface GdbVariable {
	name: string;
	value: string;
	type?: string;
}

export interface GdbBreakpointInfo {
	filePath: string;
	line: number;
	verified: boolean;
	number?: string;
}

export interface DebugSessionState {
	active: boolean;
	paused: boolean;
	gdbPath: string | null;
	binaryPath: string | null;
	currentFile: string | null;
	currentLine: number | null;
	frames: GdbFrame[];
	locals: GdbVariable[];
	consoleOutput: string;
	stopReason?: string;
}

export interface CppAssemblyResult {
	ok: boolean;
	compilerUsed: string;
	optLevel: "-O0" | "-O1" | "-O2" | "-O3";
	mode: "assembly" | "preprocessed";
	output: string;
	elapsedMs: number;
	demangled: boolean;
}

export type CppRunConfigMode = "active-file" | "cmake-target" | "executable";

export interface CppRunConfig {
	id: string;
	workspaceRoot: string;
	name: string;
	mode: CppRunConfigMode;
	targetName?: string;
	executablePath?: string;
	args: string;
	cwd?: string;
	buildConfig: "Debug" | "Release" | "RelWithDebInfo";
	cppStandard: "c++23" | "c++20" | "c++17";
	updatedAt: number;
}
