export type CompilerKind = "msvc" | "clang" | "mingw";

export interface ResolvedCompiler {
	id: string;
	kind: CompilerKind;
	name: string;
	cxxPath: string;
	cPath: string | null;
	vcvarsPath?: string | null;
	source: "PATH" | "vswhere" | "fallback-dir";
	version: string;
}

export interface ResolvedShell {
	id: string;
	name: string;
	executablePath: string;
	args: string[];
	commandLine: string;
	source: "PATH" | "fallback-dir";
}

export interface ResolvedLanguageToolchain {
	languageId: string;
	toolId: string;
	name: string;
	executablePath: string;
	source: "PATH" | "vswhere" | "fallback-dir";
	version: string;
}

export interface ToolchainResolutionReport {
	compilers: ResolvedCompiler[];
	activeCompilerId: string;
	shells: ResolvedShell[];
	activeShellId: string;
	cmakePath: string | null;
	ninjaPath: string | null;
	ctestPath: string | null;
	makePath: string | null;
	clangdPath: string | null;
	clangFormatPath: string | null;
	gdbPath: string | null;
	lldbPath: string | null;
	cppfiltPath: string | null;
	objdumpPath: string | null;
	dumpbinPath: string | null;
	gitPath: string | null;
	ghPath: string | null;
	vcpkgPath: string | null;
	conanPath: string | null;
	duckdbPath: string | null;
	sqlite3Path: string | null;
	clangPath: string | null;
	clangTidyPath: string | null;
	cppcheckPath: string | null;
	dockerPath: string | null;
	languageToolchains: ResolvedLanguageToolchain[];
	searchedPaths: string[];
}
