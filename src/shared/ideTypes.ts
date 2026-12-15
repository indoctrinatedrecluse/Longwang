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

export function isCppSourceOrHeader(filePath: string | null | undefined): boolean {
	if (!filePath) return false;
	return /\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx|ixx|cppm)$/i.test(filePath.trim());
}

export function isMarkdownFile(filePath: string | null | undefined): boolean {
	if (!filePath) return false;
	return /\.(?:md|mdx|markdown)$/i.test(filePath.trim());
}

export function computeLineDiffStats(before: string, after: string): { added: number; removed: number } {
	const a = (before ?? "").split(/\r?\n/);
	const b = (after ?? "").split(/\r?\n/);
	const setA = new Map<string, number>();
	for (const line of a) setA.set(line, (setA.get(line) ?? 0) + 1);
	let common = 0;
	for (const line of b) {
		const cnt = setA.get(line) ?? 0;
		if (cnt > 0) {
			common++;
			setA.set(line, cnt - 1);
		}
	}
	return {
		removed: Math.max(0, a.length - common),
		added: Math.max(0, b.length - common),
	};
}
