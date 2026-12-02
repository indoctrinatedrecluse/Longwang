import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
	CmakeDepsSnapshot,
	CmakePresetEntry,
	CppDependencyPackage,
} from "../shared/studioTypes";
import { inspectCppWorkspace } from "./cppIde";
import { resolveToolchains } from "./toolchainResolver";

function parsePresetsFile(filePath: string): CmakePresetEntry[] {
	if (!existsSync(filePath)) return [];
	const items: CmakePresetEntry[] = [];
	try {
		const raw = JSON.parse(readFileSync(filePath, "utf8"));
		for (const p of raw.configurePresets ?? []) {
			if (!p?.name || p.hidden) continue;
			items.push({
				name: p.name,
				kind: "configure",
				displayName: p.displayName,
				description: p.description,
				generator: p.generator,
				binaryDir: p.binaryDir,
				buildType: p.cacheVariables?.CMAKE_BUILD_TYPE,
				sourceFile: filePath,
			});
		}
		for (const p of raw.buildPresets ?? []) {
			if (!p?.name || p.hidden) continue;
			items.push({
				name: p.name,
				kind: "build",
				displayName: p.displayName,
				description: p.description,
				configurePreset: p.configurePreset,
				sourceFile: filePath,
			});
		}
		for (const p of raw.testPresets ?? []) {
			if (!p?.name || p.hidden) continue;
			items.push({
				name: p.name,
				kind: "test",
				displayName: p.displayName,
				description: p.description,
				configurePreset: p.configurePreset,
				sourceFile: filePath,
			});
		}
	} catch {}
	return items;
}

export function inspectCmakeAndDependencies(rootPath: string): CmakeDepsSnapshot {
	const tc = resolveToolchains();
	const cpp = inspectCppWorkspace(rootPath);
	const cmakeBase = cpp.cmakeRoot ?? rootPath;

	const presetsFile = join(cmakeBase, "CMakePresets.json");
	const userPresetsFile = join(cmakeBase, "CMakeUserPresets.json");
	const presets = [
		...parsePresetsFile(presetsFile),
		...parsePresetsFile(userPresetsFile),
	];

	const packages: CppDependencyPackage[] = [];
	const cmakePathFile = join(cmakeBase, "CMakeLists.txt");
	const cmakeText = existsSync(cmakePathFile) ? readFileSync(cmakePathFile, "utf8") : "";

	if (cmakeText) {
		const fpRe = /\bfind_package\s*\(\s*([A-Za-z0-9_.-]+)([^)]*)\)/g;
		let m: RegExpExecArray | null;
		while ((m = fpRe.exec(cmakeText)) !== null) {
			packages.push({
				name: m[1],
				source: "CMake:find_package",
				detail: m[2].trim() || undefined,
			});
		}
		const fcRe = /\bFetchContent_Declare\s*\(\s*([A-Za-z0-9_.-]+)/g;
		while ((m = fcRe.exec(cmakeText)) !== null) {
			packages.push({
				name: m[1],
				source: "CMake:FetchContent",
			});
		}
	}

	const vcpkgJson = existsSync(join(rootPath, "vcpkg.json"))
		? join(rootPath, "vcpkg.json")
		: existsSync(join(cmakeBase, "vcpkg.json"))
			? join(cmakeBase, "vcpkg.json")
			: null;
	if (vcpkgJson) {
		try {
			const manifest = JSON.parse(readFileSync(vcpkgJson, "utf8"));
			for (const dep of manifest.dependencies ?? []) {
				const name = typeof dep === "string" ? dep : dep?.name;
				if (name) {
					packages.push({
						name,
						source: "vcpkg.json",
						version: typeof dep === "object" ? dep["version>="] : undefined,
					});
				}
			}
		} catch {}
	}

	const conanTxt = existsSync(join(rootPath, "conanfile.txt"))
		? join(rootPath, "conanfile.txt")
		: existsSync(join(rootPath, "conanfile.py"))
			? join(rootPath, "conanfile.py")
			: null;
	if (conanTxt?.endsWith(".txt")) {
		const lines = readFileSync(conanTxt, "utf8").split(/\r?\n/);
		let inRequires = false;
		for (const ln of lines) {
			const t = ln.trim();
			if (t.startsWith("[")) {
				inRequires = t.toLowerCase() === "[requires]";
				continue;
			}
			if (inRequires && t && !t.startsWith("#")) {
				const [pkg, ver] = t.split("/");
				packages.push({ name: pkg, version: ver, source: "conanfile" });
			}
		}
	}

	const presetFlagsAudit = [
		{
			label: "CMAKE_EXPORT_COMPILE_COMMANDS",
			enabled: cpp.hasCompileCommands || /CMAKE_EXPORT_COMPILE_COMMANDS\s+ON/.test(cmakeText),
			detail: cpp.hasCompileCommands
				? "compile_commands.json active for clangd LSP"
				: "Enable for full clangd AST navigation",
		},
		{
			label: "C++23 Standard",
			enabled: /CMAKE_CXX_STANDARD\s+23/.test(cmakeText),
			detail: "Checks CMAKE_CXX_STANDARD 23 in CMakeLists.txt",
		},
		{
			label: "Ninja Generator Ready",
			enabled: Boolean(tc.ninjaPath),
			detail: tc.ninjaPath ?? "Install Ninja for fast parallel builds",
		},
		{
			label: "vcpkg / Conan Integration",
			enabled: Boolean(tc.vcpkgPath || tc.conanPath),
			detail: [tc.vcpkgPath && "vcpkg", tc.conanPath && "conan"].filter(Boolean).join(", ") || "No C++ package manager on host",
		},
	];

	return {
		hasCMakeLists: Boolean(cpp.cmakeRoot),
		hasPresetsJson: existsSync(presetsFile) || existsSync(userPresetsFile),
		presets,
		packages,
		vcpkgPath: tc.vcpkgPath,
		conanPath: tc.conanPath,
		cmakePath: tc.cmakePath,
		ninjaPath: tc.ninjaPath,
		vcpkgManifestPath: vcpkgJson,
		conanFilePath: conanTxt,
		presetFlagsAudit,
	};
}

export function generateStarterCmakePresets(rootPath: string): {
	ok: boolean;
	path: string;
	error?: string;
} {
	const cpp = inspectCppWorkspace(rootPath);
	const targetDir = cpp.cmakeRoot ?? rootPath;
	const outPath = join(targetDir, "CMakePresets.json");
	const tc = resolveToolchains();
	const comp = tc.compilers[0];
	const generator = tc.ninjaPath ? "Ninja" : "Visual Studio 17 2022";

	const payload = {
		version: 6,
		cmakeMinimumRequired: { major: 3, minor: 24, patch: 0 },
		configurePresets: [
			{
				name: "longwang-debug",
				displayName: "Longwang Debug (C++23)",
				generator,
				binaryDir: "${sourceDir}/build",
				cacheVariables: {
					CMAKE_BUILD_TYPE: "Debug",
					CMAKE_CXX_STANDARD: "23",
					CMAKE_EXPORT_COMPILE_COMMANDS: "ON",
					...(comp && comp.kind !== "msvc"
						? { CMAKE_CXX_COMPILER: comp.cxxPath }
						: {}),
				},
			},
			{
				name: "longwang-release",
				displayName: "Longwang Release (O2/O3)",
				inherits: "longwang-debug",
				cacheVariables: {
					CMAKE_BUILD_TYPE: "Release",
				},
			},
		],
		buildPresets: [
			{ name: "build-debug", configurePreset: "longwang-debug" },
			{ name: "build-release", configurePreset: "longwang-release" },
		],
		testPresets: [
			{ name: "test-debug", configurePreset: "longwang-debug", output: { outputOnFailure: true } },
		],
	};

	try {
		writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
		return { ok: true, path: outPath };
	} catch (err) {
		return { ok: false, path: outPath, error: String(err) };
	}
}

export async function runCmakePresetOrPkgAction(params: {
	rootPath: string;
	action: "configure-preset" | "build-preset" | "test-preset" | "vcpkg-search" | "vcpkg-install" | "conan-search";
	arg: string;
}): Promise<{ ok: boolean; output: string }> {
	const tc = resolveToolchains();
	const cpp = inspectCppWorkspace(params.rootPath);
	const cwd = cpp.cmakeRoot ?? params.rootPath;

	let cmd: string[] = [];
	if (params.action === "configure-preset") {
		if (!tc.cmakePath) return { ok: false, output: "cmake.exe not found." };
		cmd = [tc.cmakePath, "--preset", params.arg];
	} else if (params.action === "build-preset") {
		if (!tc.cmakePath) return { ok: false, output: "cmake.exe not found." };
		cmd = [tc.cmakePath, "--build", "--preset", params.arg];
	} else if (params.action === "test-preset") {
		if (!tc.ctestPath) return { ok: false, output: "ctest.exe not found." };
		cmd = [tc.ctestPath, "--preset", params.arg];
	} else if (params.action === "vcpkg-search") {
		if (!tc.vcpkgPath) return { ok: false, output: "vcpkg.exe not detected." };
		cmd = [tc.vcpkgPath, "search", params.arg];
	} else if (params.action === "vcpkg-install") {
		if (!tc.vcpkgPath) return { ok: false, output: "vcpkg.exe not detected." };
		cmd = [tc.vcpkgPath, "install", params.arg];
	} else if (params.action === "conan-search") {
		if (!tc.conanPath) return { ok: false, output: "conan.exe not detected." };
		cmd = [tc.conanPath, "search", params.arg];
	}

	const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return { ok: code === 0, output: `${out}\n${err}`.trim() };
}
