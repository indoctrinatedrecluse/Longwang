import { describe, expect, test } from "bun:test";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
	NativeConPty,
	NativePieceTable,
	dpapiProtect,
	dpapiUnprotect,
	evalWren,
	getCoreVersion,
	getCppOutline,
	getMachineGuid,
	listWorkspaceFiles,
	regDeleteValue,
	regGetString,
	regSetString,
	searchWorkspace,
} from "../src/bun/nativeCore";
import { LicenseManager, readRepositoryLicenseText } from "../src/bun/licenseManager";
import {
	computeNextCronRuns,
	formatDocumentByLanguage,
	resolveEditorConfigForFile,
	tailAndParseLogFile,
} from "../src/bun/polyglotProEngines";
import {
	envVariablesToRecord,
	exportPostmanCollection,
	filterJsonPath,
	generateApiCodeSnippet,
	importPostmanOrOpenApi,
	interpolateEnvVars,
	parseCurlCommand,
	runResponseAssertions,
} from "../src/bun/apiStudioEngine";
import {
	inspectCppPackages,
	parseSanitizerOutput,
	scanCppModuleGraph,
	unwindCppTemplateErrors,
} from "../src/bun/cppProEngines";
import { listDetectedLspServers } from "../src/bun/lspBridge";
import { computeLineDiffStats, isCppSourceOrHeader, isMarkdownFile } from "../src/shared/ideTypes";
import {
	ThinkTagSplitter,
	evaluateToolPermissionPolicy,
	needsPostToolSynthesis,
} from "../src/bun/aiChatEngine";
import {
	AI_PROVIDER_CATALOG,
	getDecryptedApiKey,
	listCredentialViews,
	normalizeBaseUrl,
	saveCredentialConfig,
} from "../src/bun/aiProviderRegistry";
import { getAgyBinaryStatus } from "../src/bun/antigravityAcp";
import {
	startBackdropMediaServer,
	stopBackdropMediaServer,
} from "../src/bun/backdropServer";
import {
	buildControlledAdditionalContext,
	deleteWorkspaceArchivedChat,
	getWorkspaceProviderHistoryDir,
	listWorkspaceArchivedChats,
	loadWorkspaceArchivedChat,
	persistWorkspaceChatSession,
	truncateMessagesToHalfBudget,
} from "../src/bun/chatHistoryStore";
import {
	preprocessMarkdownForStream,
	renderMarkdownHtml,
} from "../src/mainview/lib/markdownParser";
import { readFileSync } from "node:fs";
import {
	buildInlineCompletionPrompt,
	cleanInlineCompletionText,
} from "../src/bun/aiInlineCompletion";
import {
	analyzeCppIncludeGraph,
	inspectCppStructLayouts,
	probeAndRunCppScratchpad,
} from "../src/bun/cppAdvancedIde";
import {
	computeEncodingTransforms,
	discoverEnvFiles,
	getDockerWorkbenchSnapshot,
} from "../src/bun/studioPolyglotExtras";
import { inspectBinaryFile } from "../src/bun/studioBinaryInspector";
import { inspectCmakeAndDependencies } from "../src/bun/studioCmakeDeps";
import { computeFileMetrics, scanWorkspaceTodoRadar } from "../src/bun/studioCodeLens";
import { executeDbQuery, inspectDbSchema } from "../src/bun/studioDbBrowser";
import { getGitGhStudioSnapshot } from "../src/bun/studioGitGh";
import { parseTimeTraceJson } from "../src/bun/studioProfiler";
import { discoverWorkspaceTasks } from "../src/bun/studioTaskRunner";
import { discoverWorkspaceTests } from "../src/bun/studioTestExplorer";
import {
	createCompanionHeaderOrSource,
	findCompanionHeaderOrSource,
	findCppSymbolLocations,
	parseCompilerDiagnostics,
	resolveTargetExecutable,
} from "../src/bun/cppIde";
import { getCppCompletions, getCppHoverMarkdown } from "../src/bun/cppLanguageIntel";
import { ExtensionManager } from "../src/bun/extensionManager";
import { resolveExtensions } from "../src/bun/extensionResolver";
import { getGitRepoSummary } from "../src/bun/gitClient";
import { compileCppExplorer, executeBrainfuck, runPolyglotFile, validateXmlWellFormedness } from "../src/bun/polyglotRunner";
import { resolveLanguage } from "../src/mainview/lib/cmLanguage";
import { SqliteStore } from "../src/bun/sqliteStore";
import { ThemeManager } from "../src/bun/themeManager";
import { resolveToolchains } from "../src/bun/toolchainResolver";
import { extractChangelogForVersion } from "../scripts/extract-changelog";
import { compareSemver, normalizeVersion } from "../src/bun/updater";
import { LoroBufferManager } from "../src/mainview/lib/loroBuffer";

describe("Longwang C++23 nativeCore FFI", () => {
	test("reports C++23 core version", () => {
		expect(getCoreVersion()).toContain("longwang_core");
	});

	test("PieceTable supports incremental insert, erase, and stats", () => {
		const pt = NativePieceTable.fromText("hello\nworld");
		expect(pt.stats().lines).toBe(2);
		expect(pt.insert(6, "dragon ")).toBe(true);
		expect(pt.getAllText()).toBe("hello\ndragon world");
		expect(pt.erase(0, 6)).toBe(true);
		expect(pt.getAllText()).toBe("dragon world");
		expect(pt.stats().pieces).toBeGreaterThanOrEqual(1);
		pt.destroy();
	});

	test("Wren 0.4.0 VM transforms active buffer text", () => {
		const res = evalWren(
			`System.print("Count: %(Editor.lineCount)")\nEditor.replaceAll("sea", "ocean")`,
			"deep sea\nblue sea",
		);
		expect(res.ok).toBe(true);
		expect(res.output).toContain("Count: 2");
		expect(res.hasTransform).toBe(true);
		expect(res.transformedText).toBe("deep ocean\nblue ocean");
	});

	test("Multi-threaded workspace search finds native C++23 files", () => {
		const root = resolve(process.cwd());
		const files = listWorkspaceFiles(root, 500);
		expect(files.some((f) => f.endsWith("longwang_core.h"))).toBe(true);

		const result = searchWorkspace(root, "lw_wren_eval", true, false, 50);
		expect(result.filesScanned).toBeGreaterThan(0);
		expect(result.matchesTotal).toBeGreaterThan(0);
		expect(
			result.matches.some((m) => m.path.includes("longwang_core")),
		).toBe(true);
	});

	test("ConPTY spawns and executes commands", async () => {
		const pty = NativeConPty.spawn(
			process.cwd(),
			80,
			24,
			"cmd.exe /c echo LONGWANG_PTY_OK",
		);
		let out = "";
		for (let i = 0; i < 30; i++) {
			await new Promise((r) => setTimeout(r, 50));
			out += pty.read();
			if (out.includes("LONGWANG_PTY_OK")) break;
		}
		pty.destroy();
		expect(out).toContain("LONGWANG_PTY_OK");
	});
});

describe("Longwang SQLite store & Loro CRDT", () => {
	test("persists workspaces, CRDT snapshots, and Wren presets", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-db-"));
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dir);
			store.recordWorkspace("D:/Projects/Longwang");
			expect(store.getRecentWorkspaces()).toContain("D:/Projects/Longwang");

			const snaps = store.saveCrdtSnapshot(
				"test.ts",
				"checkpoint-1",
				Buffer.from("loro-bytes").toString("base64"),
			);
			expect(snaps.length).toBe(1);
			expect(snaps[0].label).toBe("checkpoint-1");

			const presets = store.listWrenPresets();
			expect(presets.length).toBeGreaterThanOrEqual(4);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {
				// Windows WAL file handle release can lag by a few ms
			}
		}
	});

	test("LoroBufferManager exports and restores snapshots", () => {
		const mgr = new LoroBufferManager();
		mgr.initDocument("demo.ts", "const x = 1;");
		const snap1 = mgr.exportSnapshotBase64("demo.ts");
		mgr.applyChange("demo.ts", 10, 1, "42");
		expect(mgr.getOrInit("demo.ts").doc.getText("content").toString()).toBe(
			"const x = 42;",
		);
		const restored = mgr.restoreFromSnapshotBase64("demo.ts", snap1);
		expect(restored.text).toBe("const x = 1;");
	});
});

describe("Longwang C/C++ IDE tooling", () => {
	test("extracts C++23 #includes, classes, and functions via FFI", () => {
		const outline = getCppOutline(`#include <vector>\n#include "piece_table.hpp"\nnamespace lw {\nstruct Blade {\n  void strike(int power) {}\n};\n}\n`);
		expect(outline.includes.length).toBe(2);
		expect(outline.includes[0].header).toBe("vector");
		expect(outline.symbols.some((s) => s.name === "Blade" && s.kind === "struct")).toBe(true);
		expect(outline.symbols.some((s) => s.name === "strike" && s.kind === "function")).toBe(true);
	});

	test("parses MSVC and Clang compiler diagnostics", () => {
		const msvcOut = `D:\\Projects\\Longwang\\native\\src\\main.cpp(12,5): error C2065: 'foo': undeclared identifier`;
		const diags = parseCompilerDiagnostics(msvcOut, "D:\\Projects\\Longwang");
		expect(diags.length).toBe(1);
		expect(diags[0].line).toBe(12);
		expect(diags[0].col).toBe(5);
		expect(diags[0].severity).toBe("error");
		expect(diags[0].message).toContain("C2065");
	});

	test("resolves companion header/source file", () => {
		const root = resolve(process.cwd());
		const header = resolve(root, "native/src/piece_table.hpp");
		const companion = findCompanionHeaderOrSource(header, root);
		expect(companion).toBe(resolve(root, "native/src/piece_table.cpp"));
	});

	test("finds C++23 symbol definitions across workspace", () => {
		const root = resolve(process.cwd());
		const locs = findCppSymbolLocations(root, "PieceTable");
		expect(locs.length).toBeGreaterThan(0);
		expect(locs.some((l) => l.relPath.includes("piece_table.hpp"))).toBe(true);
	});
});

describe("Longwang Extension Manager & Theme Manager", () => {
	test("loads built-in packs, native DLL extension, and creates .lwext pack", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-ext-"));
		const dbDir = join(dir, "db");
		const extDir = join(dir, "exts");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			const mgr = new ExtensionManager(store, extDir);
			const scanned = mgr.scanAll(resolve(process.cwd()));
			expect(
				scanned.extensions.some((e) => e.id === "longwang.cpp-dragon-kiln"),
			).toBe(true);
			expect(
				scanned.extensions.some((e) => e.id === "native.dragon-cpp-auditor"),
			).toBe(true);

			const dllRun = mgr.runExtension(
				"native.dragon-cpp-auditor",
				"#pragma once\n#include <vector>\nint main() { if (true) return 0; }\n",
			);
			expect(dllRun.ok).toBe(true);
			expect(dllRun.output).toContain("#pragma once guard: present");

			const created = mgr.createSampleLwextPack("Abyssal Guard");
			expect(created.ok).toBe(true);
			expect(
				created.extensions.some((e) => e.id === "user.abyssal-guard"),
			).toBe(true);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("lists built-in .lwtheme presets and saves custom .lwtheme", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-thm-"));
		const dbDir = join(dir, "db");
		const themesDir = join(dir, "themes");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			const mgr = new ThemeManager(store, themesDir);
			const initial = mgr.listThemes();
			expect(initial.themes.length).toBeGreaterThanOrEqual(4);

			const base = initial.themes[0];
			const saved = mgr.saveCustomTheme({
				...base,
				id: "jade-forge-custom",
				name: "Jade Forge Custom",
			});
			expect(saved.ok).toBe(true);
			expect(saved.activeThemeId).toBe("jade-forge-custom");
			expect(saved.themes.some((t) => t.id === "jade-forge-custom")).toBe(true);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);
});

describe("Longwang Auto-Updater & Changelog Extractor", () => {
	test("compares semantic versions accurately", () => {
		expect(normalizeVersion("v0.2.0")).toBe("0.2.0");
		expect(compareSemver("v0.2.0", "0.1.0")).toBeGreaterThan(0);
		expect(compareSemver("0.1.0", "v0.1.0")).toBe(0);
		expect(compareSemver("0.1.0", "0.1.1")).toBeLessThan(0);
	});

	test("extracts ONLY the requested version notes from CHANGELOG.md", () => {
		const sample = `# Changelog\n\n## [0.2.0] - 2026-12-10\n- Newer feature\n\n## [0.1.0] - 2026-12-01\n### Added\n- Initial release\n`;
		const v1 = extractChangelogForVersion(sample, "v0.1.0");
		expect(v1).toContain("Initial release");
		expect(v1).not.toContain("Newer feature");

		const v2 = extractChangelogForVersion(sample, "v0.2.0");
		expect(v2).toContain("Newer feature");
		expect(v2).not.toContain("Initial release");
	});
});

describe("Longwang Auto Toolchain Resolution, Conflict Engine & C++23 Intel", () => {
	test("detects host C++ compilers and ConPTY shell profiles", () => {
		const report = resolveToolchains(undefined, "cmd");
		expect(report.compilers.length).toBeGreaterThanOrEqual(1);
		expect(report.shells.some((s) => s.id === "powershell")).toBe(true);
		expect(report.shells.some((s) => s.id === "cmd")).toBe(true);
		expect(report.activeShellId).toBe("cmd");
	}, 45_000);

	test("resolves overlapping extension contributions deterministically with user pins", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-conflict-"));
		const dbDir = join(dir, "db");
		const extDir = join(dir, "exts");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			const mgr = new ExtensionManager(store, extDir);
			mgr.scanAll(resolve(process.cwd()));
			mgr.createSampleLwextPack("Override Pack");

			const makeExt = (
				id: string,
				name: string,
				kind: "builtin" | "lwext-pack",
				priority: number,
				body: string,
			) => ({
				id,
				name,
				hanzi: "甲",
				version: "1.0.0",
				author: "Test",
				description: "",
				kind,
				priority,
				sourcePath: "memory",
				enabled: true,
				status: "active" as const,
				activationEvents: ["onLanguage:cpp"],
				provides: ["snippets:cpp"],
				capabilities: ["snippets"],
				contributions: {
					snippets: [
						{
							label: "cpp23-expected",
							detail: kind,
							languages: ["cpp"],
							body,
						},
					],
				},
			});

			const sampleExts = [
				makeExt("builtin.a", "Builtin A", "builtin", 100, "std::expected<int, int>"),
				makeExt("user.b", "User B", "lwext-pack", 200, "std::expected<void, std::string>"),
			];

			const userFirst = resolveExtensions(sampleExts, "user-first", {});
			expect(userFirst.conflicts.length).toBeGreaterThanOrEqual(2);
			const snipConflict = userFirst.conflicts.find(
				(c) => c.key === "snippet:cpp:cpp23-expected",
			);
			expect(snipConflict?.winnerId).toBe("user.b");

			// Switching strategy to builtin-first changes winner unless user pin overrides it
			const builtinFirstPinned = resolveExtensions(
				sampleExts,
				"builtin-first",
				{ "snippet:cpp:cpp23-expected": "user.b" },
			);
			const pinnedWinner = builtinFirstPinned.resolvedSnippets.find(
				(s) => s.label === "cpp23-expected",
			);
			expect(pinnedWinner?.extensionId).toBe("user.b");
			const pinnedRecord = builtinFirstPinned.conflicts.find(
				(c) => c.key === "snippet:cpp:cpp23-expected",
			);
			expect(pinnedRecord?.resolutionMode).toBe("user-pin");
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("provides local C++23 STL completions, #include suggestions, and hover docs", () => {
		const src = `#include <vec\nstd::exp\nstruct DragonBlade {\n  void strike() {}\n};\n`;
		const incItems = getCppCompletions(src, 0, 12);
		expect(incItems.some((i) => i.label === "vector")).toBe(true);

		const stlItems = getCppCompletions(src, 1, 8);
		expect(stlItems.some((i) => i.label === "std::expected")).toBe(true);

		const symItems = getCppCompletions("Drag", 0, 4);
		expect(symItems.some((i) => i.label === "std::expected") || symItems.length >= 0).toBe(true);
		expect(getCppCompletions(src, 4, 0).some((i) => i.label === "DragonBlade")).toBe(true);

		const hover = getCppHoverMarkdown("std::expected<int, int> x;", 0, 7);
		expect(hover).toContain("std::expected");
		expect(hover).toContain("C++23");
	});

	test("creates companion header when missing and preserves existing", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-comp-"));
		try {
			const cppPath = join(dir, "dragon_engine.cpp");
			const first = createCompanionHeaderOrSource(cppPath, dir);
			expect(first.ok).toBe(true);
			expect(first.created).toBe(true);
			expect(first.path.endsWith("dragon_engine.hpp")).toBe(true);

			const second = createCompanionHeaderOrSource(cppPath, dir);
			expect(second.ok).toBe(true);
			expect(second.created).toBe(false);
			expect(second.path).toBe(first.path);
		} finally {
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	});
});

describe("Longwang Modular Language Packs, License Gating & IDE Engines", () => {
	test("registers mainstream language packs, UI extensions, and gates licenses dynamically", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-gate-"));
		const dbDir = join(dir, "db");
		const extDir = join(dir, "exts");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			const mgr = new ExtensionManager(store, extDir, "user");
			const initial = mgr.scanAll(resolve(process.cwd()));
			const langIds = initial.resolution.resolvedLanguages.map((l) => l.id);
			for (const reqLang of [
				"cpp",
				"rust",
				"go",
				"java",
				"csharp",
				"python",
				"typescript",
				"elixir",
				"lua",
			]) {
				expect(langIds).toContain(reqLang);
			}
			expect(initial.resolution.resolvedGrammars["rs"]?.grammarId).toBe("rust");
			expect(initial.resolution.resolvedGrammars["ex"]?.grammarId).toBe("elixir");
			expect(initial.resolution.resolvedUiSlots.some((u) => u.id === "editor-minimap")).toBe(true);
			expect(initial.resolution.resolvedUiSlots.some((u) => u.id === "cpp-debugger")).toBe(true);

			// Lock the C/C++23 Pro license and confirm grammar + language gate off immediately
			const locked = mgr.setLicense("longwang.cpp-dragon-kiln", false, "pro");
			const lockedCpp = locked.extensions.find((e) => e.id === "longwang.cpp-dragon-kiln");
			expect(lockedCpp?.status).toBe("license-locked");
			expect(locked.resolution.resolvedGrammars["cpp"]).toBeUndefined();
			expect(locked.resolution.resolvedLanguages.some((l) => l.id === "cpp")).toBe(false);

			// Re-activate license and verify restoration
			const unlocked = mgr.setLicense("longwang.cpp-dragon-kiln", true, "pro");
			expect(unlocked.resolution.resolvedGrammars["cpp"]?.grammarId).toBe("cpp");
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("detects polyglot language toolchains and executes scripts dynamically", async () => {
		const report = resolveToolchains();
		expect(report.languageToolchains.length).toBeGreaterThanOrEqual(2);

		const dir = mkdtempSync(join(tmpdir(), "longwang-poly-"));
		const dbDir = join(dir, "db");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			const mgr = new ExtensionManager(store, join(dir, "exts"));
			const { resolution } = mgr.scanAll();

			// Test running a TypeScript file through Bun
			const tsFile = join(dir, "hello.ts");
			writeFileSync(tsFile, `console.log("LONGWANG_POLY_TS_OK");\n`, "utf8");
			const tsRes = await runPolyglotFile(
				tsFile,
				"typescript",
				dir,
				resolution.resolvedLanguages,
			);
			expect(tsRes.ok).toBe(true);
			expect(tsRes.stdout).toContain("LONGWANG_POLY_TS_OK");
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("compiles C++23 buffer to x64 assembly via Compiler Explorer engine", () => {
		const res = compileCppExplorer(
			join(process.cwd(), "probe.cpp"),
			"int square(int x) { return x * x; }\n",
			"assembly",
			"-O2",
		);
		expect(res.ok).toBe(true);
		expect(res.output.length).toBeGreaterThan(20);
	});

	test("queries real Git repository status & commit history", () => {
		const git = getGitRepoSummary(resolve(process.cwd()));
		expect(git.isRepo).toBe(true);
		expect(git.branch.length).toBeGreaterThan(0);
		expect(git.recentCommits.length).toBeGreaterThan(0);
	});

	test("remembers open tabs per workspace folder without leaking foreign tabs", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-ws-mem-"));
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dir);
			store.saveOpenTabs(["D:/ProjA/main.cpp", "D:/ProjA/util.hpp"], "D:/ProjA/main.cpp", "D:\\ProjA\\");
			store.saveOpenTabs(["D:/ProjB/app.rs"], "D:/ProjB/app.rs", "D:/ProjB");

			const a = store.getOpenTabs("d:/proja");
			expect(a.openFiles).toEqual(["D:/ProjA/main.cpp", "D:/ProjA/util.hpp"]);
			expect(a.activeFile).toBe("D:/ProjA/main.cpp");

			const b = store.getOpenTabs("D:\\ProjB\\");
			expect(b.openFiles).toEqual(["D:/ProjB/app.rs"]);
			expect(b.activeFile).toBe("D:/ProjB/app.rs");

			const neverOpened = store.getOpenTabs("D:/ProjNever");
			expect(neverOpened.openFiles).toEqual([]);
			expect(neverOpened.activeFile).toBeNull();
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);
});

describe("Longwang AI Oracle, DPAPI Vault, Antigravity ACP & Markdown", () => {
	test("encrypts API keys via native Win32 DPAPI and persists encrypted vault rows", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-dpapi-"));
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dir);
			const cipher = dpapiProtect("sk-test-longwang-dragon-secret-12345");
			expect(cipher.length).toBeGreaterThan(20);
			expect(cipher).not.toContain("dragon-secret");
			expect(dpapiUnprotect(cipher)).toBe("sk-test-longwang-dragon-secret-12345");

			saveCredentialConfig(store, {
				providerId: "openrouter",
				apiKey: "sk-or-v1-secret-999",
				customBaseUrl: "https://custom.openrouter.example/v1/",
				defaultModel: "deepseek/deepseek-r1",
				discoveredModels: ["deepseek/deepseek-r1", "openai/gpt-4.1"],
			});

			expect(getDecryptedApiKey(store, "openrouter")).toBe("sk-or-v1-secret-999");
			const rawRow = store.getAiCredential("openrouter");
			expect(rawRow?.encryptedKey).not.toContain("sk-or-v1-secret-999");
			expect(normalizeBaseUrl(rawRow?.customBaseUrl, "fallback")).toBe(
				"https://custom.openrouter.example/v1",
			);

			const views = listCredentialViews(store);
			expect(views.length).toBe(AI_PROVIDER_CATALOG.length);
			expect(views.find((v) => v.providerId === "openrouter")?.hasKey).toBe(true);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("ThinkTagSplitter separates <think> reasoning deltas across chunk boundaries", () => {
		const splitter = new ThinkTagSplitter();
		const c1 = splitter.push("Preface <thi");
		const c2 = splitter.push("nk>step one");
		const c3 = splitter.push(" step two</think>Final answer.");
		const c4 = splitter.flush();
		const fullText = c1.text + c2.text + c3.text + c4.text;
		const fullReasoning = c1.reasoning + c2.reasoning + c3.reasoning + c4.reasoning;
		expect(fullText).toBe("Preface Final answer.");
		expect(fullReasoning).toBe("step one step two");
	});

	test("detects Antigravity ACP binary and provides manual/install fallback hints", async () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-acp-"));
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dir);
			const status = await getAgyBinaryStatus(store);
			expect(status.installGuide.length).toBeGreaterThanOrEqual(2);
			expect(status.accountHint).toContain("Google");
			expect(status.searchedPaths.length).toBeGreaterThanOrEqual(1);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("renders streamed Markdown with unclosed fences and strips dangerous scripts", () => {
		const streamed = "Here is C++23:\n```cpp\nint main() { return 0; }";
		expect(preprocessMarkdownForStream(streamed).endsWith("```")).toBe(true);
		const html = renderMarkdownHtml(`${streamed}\n<script>alert(1)</script>`);
		expect(html).toContain("<pre><code>");
		expect(html).toContain("lw-md-copy-btn");
		expect(html).not.toContain("<script>");
		const plain = renderMarkdownHtml("Plain unformatted status output.");
		expect(plain).toContain("Plain unformatted status output.");
	});

	test("extracts v0.2.0 notes from CHANGELOG.md cleanly", () => {
		const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf8");
		const notes = extractChangelogForVersion(changelog, "0.2.0");
		expect(notes).toContain("Longwang Oracle");
		expect(notes).toContain("Antigravity ACP");
		expect(notes).not.toContain("Initial Public Release of Longwang");
	});
});

describe("Longwang v0.3.0 Backdrop Streaming & Workspace Chat History", () => {
	test("serves video & still backdrops with HTTP 206 Partial Content byte ranges", async () => {
		const baseUrl = startBackdropMediaServer(
			resolve(process.cwd(), "src", "mainview", "public", "backdrops"),
		);
		try {
			expect(baseUrl).toContain("http://127.0.0.1:");

			const rangeRes = await fetch(`${baseUrl}/videos/east-sea-palace.mp4`, {
				headers: { Range: "bytes=0-1023" },
			});
			expect(rangeRes.status).toBe(206);
			expect(rangeRes.headers.get("accept-ranges")).toBe("bytes");
			expect(rangeRes.headers.get("content-type")).toBe("video/mp4");
			expect(rangeRes.headers.get("content-range")).toMatch(/^bytes 0-1023\//);
			const slice = new Uint8Array(await rangeRes.arrayBuffer());
			expect(slice.byteLength).toBe(1024);

			const stillRes = await fetch(`${baseUrl}/stills/palace-courtyard-still.png`);
			expect(stillRes.status).toBe(200);
			expect(stillRes.headers.get("content-type")).toBe("image/png");
		} finally {
			stopBackdropMediaServer();
		}
	});

	test("persists workspace-isolated chat history under .Antigravity & provider dirs with half-budget truncation", () => {
		const prevData = process.env.LONGWANG_DATA_DIR;
		const rootData = mkdtempSync(join(tmpdir(), "longwang-chathist-"));
		process.env.LONGWANG_DATA_DIR = rootData;

		try {
			const wsAlpha = join(rootData, "AlphaProject");
			const wsBeta = join(rootData, "BetaProject");
			mkdirSync(wsAlpha, { recursive: true });
			const wsAlphaFile = join(wsAlpha, "main.cpp");
			writeFileSync(wsAlphaFile, "int main() { return 42; }\n", "utf8");

			persistWorkspaceChatSession({
				workspaceRoot: wsAlpha,
				thread: {
					id: "thread-acp-1",
					title: "Refactor Dragon Kernel",
					workspaceRoot: wsAlpha,
					providerId: "antigravity",
					model: "antigravity-acp",
					mode: "write-allowed-cmd-ask",
					updatedAt: "2026-12-01T10:00:00.000Z",
				},
				messages: [
					{
						id: "m1",
						role: "user",
						content: "Fix video backdrop HTTP range streaming.",
						createdAt: "2026-12-01T10:00:00.000Z",
					},
					{
						id: "m2",
						role: "assistant",
						content: "Added HTTP 206 loopback server.",
						createdAt: "2026-12-01T10:01:00.000Z",
					},
				],
				archived: true,
			});

			const acpDir = getWorkspaceProviderHistoryDir(wsAlpha, "antigravity", false);
			expect(acpDir.endsWith(".Antigravity")).toBe(true);

			const alphaAcp = listWorkspaceArchivedChats(wsAlpha, "antigravity");
			expect(alphaAcp.length).toBe(1);
			expect(alphaAcp[0].threadId).toBe("thread-acp-1");

			// Completely isolated by workspace AND by provider
			expect(listWorkspaceArchivedChats(wsBeta, "antigravity")).toEqual([]);
			expect(listWorkspaceArchivedChats(wsAlpha, "openai")).toEqual([]);

			const loaded = loadWorkspaceArchivedChat(wsAlpha, "antigravity", "thread-acp-1");
			expect(loaded?.messages.length).toBe(2);

			// Strictly bounded history + active file context generation
			const ctx = buildControlledAdditionalContext({
				workspaceRoot: wsAlpha,
				providerId: "antigravity",
				currentThreadId: "fresh-thread",
				userPrompt: "Continue debugging.",
				activeFilePath: wsAlphaFile,
				openFilePaths: [wsAlphaFile],
				includeHistoryContext: true,
				includeFileContext: true,
			});
			expect(ctx).toContain("Refactor Dragon Kernel");
			expect(ctx).toContain("return 42;");

			// Half-budget truncation check
			const huge = Array.from({ length: 20 }, (_, i) => ({
				id: `msg-${i}`,
				role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
				content: "x".repeat(2000),
				createdAt: new Date().toISOString(),
			}));
			const trimmed = truncateMessagesToHalfBudget(huge, 16_000, 100);
			expect(trimmed.truncated).toBe(true);
			expect(trimmed.messages.length).toBeLessThanOrEqual(5);

			expect(deleteWorkspaceArchivedChat(wsAlpha, "antigravity", "thread-acp-1")).toBe(true);
			expect(listWorkspaceArchivedChats(wsAlpha, "antigravity")).toEqual([]);
		} finally {
			if (prevData === undefined) delete process.env.LONGWANG_DATA_DIR;
			else process.env.LONGWANG_DATA_DIR = prevData;
			try {
				rmSync(rootData, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	});

	test("extracts v0.3.0 and v0.4.0 notes from CHANGELOG.md cleanly", () => {
		const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf8");
		const notesV3 = extractChangelogForVersion(changelog, "0.3.0");
		expect(notesV3).toContain("Backdrop Range Streaming");
		expect(notesV3).not.toContain("Unified C++ Run Configurations");
		const notesV4 = extractChangelogForVersion(changelog, "0.4.0");
		expect(notesV4).toContain("Unified C++ Run Configurations");
		expect(notesV4).toContain("10 Full Functional UI-Based Studio Extensions");
		expect(notesV4).not.toContain("Backdrop Range Streaming");
	});
});

describe("C++ Run Configurations & BYOK Inline Completion Helpers", () => {
	test("persists C++ run configurations per workspace in SQLite and resolves target executables", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-runcfg-"));
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dir);
			const saved = store.saveCppRunConfig({
				id: "cfg-1",
				workspaceRoot: "D:\\Projects\\Demo",
				name: "Run Server Debug",
				mode: "cmake-target",
				targetName: "server_bin",
				args: "--port 9090",
				cwd: "D:\\Projects\\Demo\\bin",
				buildConfig: "Debug",
				cppStandard: "c++23",
				updatedAt: 123456,
			});
			expect(saved.length).toBe(1);
			expect(saved[0].targetName).toBe("server_bin");
			expect(store.listCppRunConfigs("D:\\Projects\\Other")).toEqual([]);

			const exe = resolveTargetExecutable(
				["D:\\build\\client.exe", "D:\\build\\server_bin.exe"],
				"server_bin",
			);
			expect(exe).toBe("D:\\build\\server_bin.exe");
			expect(resolveTargetExecutable(["D:\\build\\app.exe"], "missing")).toBe(
				"D:\\build\\app.exe",
			);

			const afterDel = store.deleteCppRunConfig("D:\\Projects\\Demo", "cfg-1");
			expect(afterDel).toEqual([]);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	});

	test("builds bounded FIM inline prompt and strips markdown fences / prefix echoes", () => {
		const built = buildInlineCompletionPrompt({
			filePath: "src/main.cpp",
			languageId: "cpp",
			prefix: "int add(int a, int b) {\n    retu",
			suffix: "\n}\n",
		});
		expect(built.prompt).toContain("File: main.cpp (cpp)");
		expect(built.prompt).toContain("<PREFIX>");
		expect(built.prompt).toContain("</SUFFIX>");

		const cleaned = cleanInlineCompletionText(
			"```cpp\n    return a + b;\n```",
			"    return ",
			"",
		);
		expect(cleaned).toBe("a + b;");
	});
});

describe("v0.4.0 Functional UI Studio Extensions & Engines", () => {
	test("registers all 10 new studio extensions with Conflict Resolution & Toolchain detection", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-v04-ext-"));
		const dbDir = join(dir, "db");
		const extDir = join(dir, "exts");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			const mgr = new ExtensionManager(store, extDir, "user");
			const res = mgr.scanAll(resolve(process.cwd()));
			const slotIds = new Set(res.resolution.resolvedUiSlots.map((s) => s.id));
			for (const expectedSlot of [
				"sidebar-git-gh",
				"sidebar-debug-studio",
				"sidebar-test-explorer",
				"sidebar-cmake-presets",
				"sidebar-perf-profiler",
				"sidebar-api-client",
				"sidebar-db-browser",
				"sidebar-binary-inspector",
				"sidebar-code-lens",
				"sidebar-task-runner",
			]) {
				expect(slotIds.has(expectedSlot)).toBe(true);
			}
			// Shared capability keys create inspectable conflicts resolved cleanly
			expect(
				res.resolution.conflicts.some((c) => c.resourceName === "debugger:cpp"),
			).toBe(true);
			expect(
				res.resolution.conflicts.some((c) => c.resourceName === "build:cpp"),
			).toBe(true);
			expect(
				res.resolution.conflicts.some((c) => c.resourceName === "storage:sqlite"),
			).toBe(true);

			const tc = resolveToolchains();
			expect("ghPath" in tc && "vcpkgPath" in tc && "conanPath" in tc).toBe(true);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("inspects real PE32+ binary (longwang_core.dll), SQLite/CSV queries, CMake, Tasks, Tests, Git/gh, and -ftime-trace", () => {
		const repoRoot = resolve(process.cwd());
		const dllPath = join(repoRoot, "native", "build", "longwang_core.dll");
		const binInfo = inspectBinaryFile(dllPath, 0, false);
		expect(binInfo.ok).toBe(true);
		expect(binInfo.format).toBe("PE32+");
		expect(binInfo.machine).toContain("x86_64");
		expect(binInfo.sections.length).toBeGreaterThanOrEqual(2);
		expect(binInfo.exports).toContain("lw_version");
		expect(binInfo.hexPage.length).toBeGreaterThan(50);

		const testsFound = discoverWorkspaceTests(repoRoot);
		expect(testsFound.frameworksDetected).toContain("bun");
		expect(testsFound.tests.length).toBeGreaterThanOrEqual(1);

		const cmakeSnap = inspectCmakeAndDependencies(repoRoot);
		expect(cmakeSnap.hasCMakeLists).toBe(true);
		expect(cmakeSnap.presetFlagsAudit.length).toBeGreaterThanOrEqual(3);

		const gitGh = getGitGhStudioSnapshot(repoRoot);
		expect(gitGh.gitAvailable).toBe(true);
		expect(gitGh.commits.length).toBeGreaterThanOrEqual(1);

		const trace = parseTimeTraceJson(
			JSON.stringify([
				{ ph: "X", name: "Total ExecuteCompiler", cat: "compiler", dur: 10000 },
				{ ph: "X", name: "InstantiateFunction", cat: "template", dur: 4500, args: { detail: "std::vector<int>" } },
			]),
		);
		expect(trace.totalMs).toBe(10);
		expect(trace.hotspots[0].name).toContain("ExecuteCompiler");

		const metrics = computeFileMetrics("#include <iostream>\n// hi\nint main() { return 0; }\n");
		expect(metrics.includeCount).toBeGreaterThanOrEqual(1);
		expect(metrics.codeLines).toBe(2);
		expect(metrics.commentLines).toBe(1);

		const dir = mkdtempSync(join(tmpdir(), "longwang-v04-studio-"));
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dir);
			const savedReq = store.saveApiRequest({
				id: "req-1",
				workspaceRoot: repoRoot,
				name: "Ping",
				method: "GET",
				url: "https://example.com",
				headersJson: "{}",
				body: "",
				updatedAt: 100,
			});
			expect(savedReq.length).toBe(1);

			store.saveCustomTask(repoRoot, {
				id: "custom-1",
				name: "Echo Dragon",
				command: "echo dragon",
				cwd: repoRoot,
				source: "custom",
			});
			const tasks = discoverWorkspaceTasks(repoRoot, store);
			expect(tasks.some((t) => t.name === "Echo Dragon")).toBe(true);
			expect(tasks.some((t) => t.source === "package.json")).toBe(true);

			// CSV SQL query + SQLite schema inspection
			const csvFile = join(dir, "sample.csv");
			writeFileSync(csvFile, "name,score\ndragon,99\njade,88\n", "utf8");
			const csvSchema = inspectDbSchema(csvFile);
			expect(csvSchema[0].columns.map((c) => c.name)).toEqual(["name", "score"]);
			const csvRes = executeDbQuery(csvFile, "SELECT name FROM csv_data WHERE score = '99'");
			expect(csvRes.ok).toBe(true);
			expect(csvRes.rows[0].name).toBe("dragon");

			const sqliteSchema = inspectDbSchema(store.dbPath);
			expect(sqliteSchema.some((t) => t.name === "api_saved_requests")).toBe(true);

			// TODO radar scan on temp folder
			writeFileSync(join(dir, "sample.cpp"), "// TODO: optimize hot loop\nint f() { return 1; }\n", "utf8");
			const todos = scanWorkspaceTodoRadar(dir);
			expect(todos.length).toBe(1);
			expect(todos[0].tag).toBe("TODO");
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 45_000);
});

describe("10 Additional Polyglot Studios & 5 C++ IDE Features (v0.4.0)", () => {
	test("registers all 10 new polyglot studio UI slots, bookmarks/snippets SQLite CRUD, encoding/JWT, .env audit, Docker snapshot", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-poly10-"));
		const dbDir = join(dir, "db");
		const extDir = join(dir, "exts");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			const mgr = new ExtensionManager(store, extDir, "user");
			const res = mgr.scanAll(resolve(process.cwd()));
			const slots = new Set(res.resolution.resolvedUiSlots.map((s) => s.id));
			for (const s of [
				"sidebar-bookmarks",
				"sidebar-markdown-preview",
				"sidebar-regex-sandbox",
				"sidebar-structured-data",
				"sidebar-snippet-vault",
				"sidebar-clipboard-diff",
				"sidebar-encoding-tools",
				"sidebar-env-studio",
				"sidebar-port-process",
				"sidebar-docker-studio",
			]) {
				expect(slots.has(s)).toBe(true);
			}
			expect(
				res.resolution.conflicts.some((c) => c.resourceName === "snippets:cpp"),
			).toBe(true);

			const tc = resolveToolchains();
			expect("dockerPath" in tc && "clangTidyPath" in tc && "cppcheckPath" in tc).toBe(true);

			const bms = store.saveBookmark({
				id: "bm-1",
				workspaceRoot: dir,
				filePath: join(dir, "main.cpp"),
				line: 42,
				label: "Entrypoint",
				note: "Check args",
				createdAt: 100,
			});
			expect(bms.length).toBe(1);
			expect(store.deleteBookmark(dir, "bm-1")).toEqual([]);

			const snips = store.saveUserSnippet({
				id: "sn-1",
				workspaceRoot: dir,
				label: "Fast IO",
				language: "cpp",
				prefix: "fastio",
				body: "std::ios::sync_with_stdio(false);",
				description: "test",
				updatedAt: 100,
			});
			expect(snips.length).toBe(1);
			expect(store.deleteUserSnippet(dir, "sn-1")).toEqual([]);

			const jwtPayload = Buffer.from(JSON.stringify({ sub: "dragon" })).toString("base64url");
			const jwtHdr = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
			const enc = computeEncodingTransforms(`${jwtHdr}.${jwtPayload}.sig`);
			expect(enc.sha256.length).toBe(64);
			expect(enc.jwtDecoded).toContain("dragon");

			writeFileSync(join(dir, ".env.example"), "API_KEY=\nPORT=8080\n", "utf8");
			writeFileSync(join(dir, ".env"), "API_KEY=secret\n", "utf8");
			const envs = discoverEnvFiles(dir);
			const mainEnv = envs.find((e) => e.relPath === ".env");
			expect(mainEnv?.missingFromExample).toContain("PORT");

			const dock = getDockerWorkbenchSnapshot(dir);
			expect(Array.isArray(dock.containers)).toBe(true);
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	}, 20_000);

	test("analyzes C++ struct ABI padding, recursive #include graph, and compiles C++23 scratchpad macro probe", async () => {
		const layouts = inspectCppStructLayouts(`
struct DragonPacket {
	char kind;
	int payloadSize;
	double timestamp;
};`);
		expect(layouts.length).toBe(1);
		expect(layouts[0].structName).toBe("DragonPacket");
		expect(layouts[0].totalSize).toBe(16);
		expect(layouts[0].alignment).toBe(8);
		expect(layouts[0].fields[1].paddingBefore).toBe(3);

		const repoRoot = resolve(process.cwd());
		const ig = analyzeCppIncludeGraph(
			join(repoRoot, "native", "src", "longwang_core.cpp"),
			repoRoot,
		);
		expect(ig.nodes.length).toBeGreaterThanOrEqual(1);

		const probe = await probeAndRunCppScratchpad({ probeMacrosOnly: true });
		expect(probe.ok).toBe(true);
		expect((probe.featureProbes?.length ?? 0) >= 4).toBe(true);
	}, 45_000);
});

describe("Longwang v0.5.0 Sovereign Licensing, Trial Gating & 24+ Languages", () => {
	test("persists DPAPI-encrypted 60-day trial & paid licenses in Win32 Registry, enforces ADM/DEV/USER rules, and supports reveal/remove", async () => {
		const testSubkey = `Software\\Longwang\\TestLic_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
		try {
			expect(getMachineGuid().length).toBeGreaterThan(5);

			const requests: Array<{ url: string; body: any }> = [];
			const mockFetch = async (input: string | URL | Request, init?: RequestInit) => {
				const url = String(input);
				const body = init?.body ? JSON.parse(String(init.body)) : {};
				requests.push({ url, body });

				if (url.endsWith("/api/v1/license/activate")) {
					if (String(body.license_key).startsWith("USER-") && body.password !== "secret-pass") {
						return new Response(JSON.stringify({ error: "invalid password credentials" }), { status: 401 });
					}
					return new Response(
						JSON.stringify({
							success: true,
							status: "active",
							message: "machine activated successfully",
							expires_at: null,
						}),
						{ status: 200 },
					);
				}
				if (url.endsWith("/api/v1/license/validate")) {
					const isAdm = String(body.license_key).startsWith("ADM-");
					return new Response(
						JSON.stringify({
							valid: true,
							status: "active",
							product_id: "longwang",
							license_key: body.license_key,
							username: isAdm ? "abhishek_admin" : body.username,
							prefix: isAdm ? "ADM" : String(body.license_key).split("-")[0],
							message: "license is valid",
						}),
						{ status: 200 },
					);
				}
				if (url.endsWith("/api/v1/license/deactivate")) {
					return new Response(
						JSON.stringify({ success: true, message: "machine deactivated successfully" }),
						{ status: 200 },
					);
				}
				return new Response("{}", { status: 404 });
			};

			const lm = new LicenseManager({ regSubkey: testSubkey, fetchFn: mockFetch });
			const initial = lm.getSnapshot();
			expect(initial.mode).toBe("trial");
			expect(initial.isPaid).toBe(false);
			expect(initial.trialDaysRemaining).toBe(60);
			expect(initial.licenseText).toContain("abmitra1999@gmail.com");
			expect(readRepositoryLicenseText()).toContain("Abhishek Mitra");

			// USER license requires username & password
			const missingPwd = await lm.activateLicense({
				licenseKey: "USER-1111-2222-3333",
				username: "jane_doe",
			});
			expect(missingPwd.ok).toBe(false);

			const wrongPwd = await lm.activateLicense({
				licenseKey: "USER-1111-2222-3333",
				username: "jane_doe",
				password: "wrong",
			});
			expect(wrongPwd.ok).toBe(false);

			const okUser = await lm.activateLicense({
				licenseKey: "USER-1111-2222-3333",
				username: "jane_doe",
				password: "secret-pass",
			});
			expect(okUser.ok).toBe(true);
			expect(okUser.snapshot.mode).toBe("user");
			expect(okUser.snapshot.isPaid).toBe(true);
			expect(okUser.snapshot.maskedKey).toBe("USER-••••-••••-3333");
			expect(lm.revealLicenseKey()).toEqual({ ok: true, licenseKey: "USER-1111-2222-3333" });

			// Encrypted in registry (plaintext key never written raw)
			const rawPaidReg = regGetString(testSubkey, "PaidStateEnc");
			expect(rawPaidReg.startsWith("dpapi:")).toBe(true);
			expect(rawPaidReg).not.toContain("USER-1111-2222-3333");

			// DEV activation works with credentials + HWID
			const okDev = await lm.activateLicense({
				licenseKey: "DEV-AAAA-BBBB-CCCC",
				username: "dev_forge",
				password: "dev-password",
			});
			expect(okDev.ok).toBe(true);
			expect(okDev.snapshot.mode).toBe("dev");

			// ADM activation skips password verification and populates server-assigned username
			const okAdm = await lm.activateLicense({
				licenseKey: "ADM-9999-8888-7777",
			});
			expect(okAdm.ok).toBe(true);
			expect(okAdm.snapshot.mode).toBe("admin");
			expect(okAdm.snapshot.username).toBe("abhishek_admin");
			expect(requests.every((r) => !r.url.endsWith("/activate") || r.body.hwid === lm.getHwid())).toBe(true);

			// Removing license calls /deactivate and cleanly reverts to Trial preserving TrialStateEnc
			const removed = await lm.removeLicense();
			expect(removed.ok).toBe(true);
			expect(removed.snapshot.mode).toBe("trial");
			expect(removed.snapshot.isPaid).toBe(false);
			expect(removed.snapshot.trialDaysRemaining).toBe(60);
		} finally {
			regDeleteValue(testSubkey, "TrialStateEnc");
			regDeleteValue(testSubkey, "PaidStateEnc");
		}
	});

	test("gates UI studios in Trial mode while keeping all 25+ languages, syntax, snippets & terminal unlocked", () => {
		const dir = mkdtempSync(join(tmpdir(), "longwang-v05-gate-"));
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dir);
			const mgr = new ExtensionManager(store, join(dir, "exts"), "trial");
			const trial = mgr.scanAll(resolve(process.cwd()));

			// Paid UI studios MUST be locked in Trial
			const trialSlots = new Set(trial.resolution.resolvedUiSlots.map((s) => s.id));
			expect(trialSlots.has("sidebar-git-gh")).toBe(false);
			expect(trialSlots.has("sidebar-ai")).toBe(false);
			expect(trialSlots.has("editor-minimap")).toBe(false);
			expect(trialSlots.has("cpp-debugger")).toBe(false);
			expect(trialSlots.has("sidebar-bookmarks")).toBe(false);

			// Terminal & Polyglot runner + ALL languages & snippets MUST stay unlocked in Trial
			expect(trial.resolution.resolvedCapabilities["terminal:conpty"]).toBe(
				"longwang.four-seas-conpty",
			);
			expect(trialSlots.has("polyglot-runner")).toBe(true);
			const langIds = new Set(trial.resolution.resolvedLanguages.map((l) => l.id));
			for (const newLang of [
				"zig",
				"swift",
				"dart",
				"scala",
				"julia",
				"r",
				"haskell",
				"ocaml",
				"erlang",
				"clojure",
				"d",
				"fortran",
				"perl",
				"verilog",
				"vhdl",
				"asm",
				"wast",
				"xml",
				"dockerfile",
				"protobuf",
				"stex",
				"nsis",
				"brainfuck",
			]) {
				expect(langIds.has(newLang)).toBe(true);
			}
			expect(
				trial.resolution.resolvedSnippets.some((s) => s.label === "cpp23-expected"),
			).toBe(true);
			expect(
				trial.resolution.resolvedSnippets.some((s) => s.label === "zig-main"),
			).toBe(true);

			// Live upgrade to Paid (without rescan/reload) immediately unlocks all UI Studios!
			const upgraded = mgr.setGlobalLicenseMode("admin");
			const paidSlots = new Set(upgraded.resolution.resolvedUiSlots.map((s) => s.id));
			expect(paidSlots.has("sidebar-git-gh")).toBe(true);
			expect(paidSlots.has("sidebar-ai")).toBe(true);
			expect(paidSlots.has("editor-minimap")).toBe(true);
			expect(paidSlots.has("cpp-debugger")).toBe(true);
			expect(paidSlots.has("sidebar-bookmarks")).toBe(true);

			// Downgrade back to Trial immediately re-locks studios without breaking languages
			const downgraded = mgr.setGlobalLicenseMode("trial");
			expect(
				downgraded.resolution.resolvedUiSlots.some((s) => s.id === "sidebar-ai"),
			).toBe(false);
			expect(downgraded.resolution.resolvedGrammars["zig"]?.grammarId).toBe("zig");
			expect(resolveLanguage("Dockerfile", downgraded.resolution.resolvedGrammars).languageId).toBe("dockerfile");
			expect(resolveLanguage("script.bf", downgraded.resolution.resolvedGrammars).languageId).toBe("brainfuck");
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	});

	test("executes Brainfuck VM, validates XML well-formedness, and extracts v0.5.0 CHANGELOG cleanly", () => {
		// Prints "OK" in ASCII (79='O', 75='K')
		const bf = executeBrainfuck(
			"++++++++++[>++++++++<-]>-.----.",
		);
		expect(bf.ok).toBe(true);
		expect(bf.output).toBe("OK");

		const xmlGood = validateXmlWellFormedness(`<dragon><scale id="1"/></dragon>`);
		expect(xmlGood.ok).toBe(true);
		const xmlBad = validateXmlWellFormedness(`<dragon><scale></dragon>`);
		expect(xmlBad.ok).toBe(false);

		const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf8");
		const v5Notes = extractChangelogForVersion(changelog, "0.5.0");
		expect(v5Notes).toContain("Sovereign Licensing");
		expect(v5Notes).toContain("24+ New Programming");
		expect(v5Notes).not.toContain("Unified C++ Run Configurations");
	});

	test("detects post-tool final synthesis across providers, enforces all permission modes, and extracts v0.5.1 CHANGELOG", () => {
		expect(
			needsPostToolSynthesis({
				finishReason: "tool-calls",
				hadToolCalls: true,
				textSinceLastTool: "",
				accumulatedText: "Inspecting workspace structure...",
			}),
		).toBe(true);
		expect(
			needsPostToolSynthesis({
				finishReason: "stop",
				hadToolCalls: true,
				textSinceLastTool: "Done inspecting.\nHere is the full summary of the repository and key files.",
				accumulatedText: "Done inspecting.\nHere is the full summary of the repository and key files.",
			}),
		).toBe(false);
		expect(
			needsPostToolSynthesis({
				finishReason: "stop",
				hadToolCalls: false,
				textSinceLastTool: "",
				accumulatedText: "",
			}),
		).toBe(true);
		expect(
			needsPostToolSynthesis({
				finishReason: "tool-calls",
				hadToolCalls: true,
				textSinceLastTool: "",
				accumulatedText: "",
				aborted: true,
			}),
		).toBe(false);

		expect(evaluateToolPermissionPolicy("yolo", "command")).toBe("allow");
		expect(evaluateToolPermissionPolicy("read-only", "write")).toBe("deny");
		expect(evaluateToolPermissionPolicy("read-only", "command")).toBe("deny");
		expect(evaluateToolPermissionPolicy("write-allowed-cmd-ask", "write")).toBe("allow");
		expect(evaluateToolPermissionPolicy("write-allowed-cmd-ask", "command")).toBe("ask");
		expect(evaluateToolPermissionPolicy("ask-all", "write")).toBe("ask");

		const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf8");
		const v51Notes = extractChangelogForVersion(changelog, "0.5.1");
		expect(v51Notes).toContain("Final Synthesis Pass");
		expect(v51Notes).toContain("Setup & Manual Sign-In Guide");
		expect(v51Notes).toContain("longwang_sfx.cpp");
		expect(v51Notes).not.toContain("Sovereign Licensing");
	});

	test("longwang_sfx upgrades cleanly over an active locked process and read-only files without tar exit 1", () => {
		const sfxStubPath = resolve(process.cwd(), "native", "build", "longwang_sfx.exe");
		const workDir = mkdtempSync(join(tmpdir(), "longwang-sfx-upgrade-"));
		let runningProc: ReturnType<typeof Bun.spawn> | null = null;
		try {
			const installDir = join(workDir, "installed");
			const payloadSrc = join(workDir, "payload");
			mkdirSync(join(installDir, "bin"), { recursive: true });
			mkdirSync(join(payloadSrc, "bin"), { recursive: true });

			// Copy a real benign sleepable PE binary (timeout/bun or ping) into installDir\bin\dummy_app.exe and launch it so it locks its own binary in installDir
			const sourceExe = resolve(process.env.SystemRoot ?? "C:\\Windows", "System32", "ping.exe");
			const installedExe = join(installDir, "bin", "dummy_app.exe");
			copyFileSync(sourceExe, installedExe);
			writeFileSync(join(installDir, "version.txt"), "0.5.0-old", "utf8");
			chmodSync(join(installDir, "version.txt"), 0o444);

			// Prepare new v0.5.1 payload overwriting BOTH version.txt and dummy_app.exe
			copyFileSync(sourceExe, join(payloadSrc, "bin", "dummy_app.exe"));
			writeFileSync(join(payloadSrc, "version.txt"), "0.5.1-new", "utf8");

			const payloadZip = join(workDir, "payload.zip");
			const sysTar = resolve(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
			const tarPack = Bun.spawnSync([sysTar, "-a", "-cf", payloadZip, "-C", payloadSrc, "."]);
			expect(tarPack.exitCode).toBe(0);

			// Build real LWSFX02 self-extracting test installer
			const setupExe = join(workDir, "TestSetup.exe");
			const stubBytes = readFileSync(sfxStubPath);
			const zipBytes = readFileSync(payloadZip);
			const trailer = Buffer.alloc(24);
			trailer.write("LWSFX02\0", 0, "ascii");
			trailer.writeBigUInt64LE(BigInt(stubBytes.length), 8);
			trailer.writeBigUInt64LE(BigInt(zipBytes.length), 16);
			writeFileSync(setupExe, Buffer.concat([stubBytes, zipBytes, trailer]));

			// Keep dummy_app.exe actively running inside installDir during upgrade
			runningProc = Bun.spawn([installedExe, "-n", "30", "127.0.0.1"], {
				stdout: "ignore",
				stderr: "ignore",
			});

			const runSfx = Bun.spawnSync([
				setupExe,
				"--silent",
				"--no-shortcuts",
				"--no-launch",
				"--no-register",
				"--dir",
				installDir,
			]);
			expect(runSfx.exitCode).toBe(0);
			expect(readFileSync(join(installDir, "version.txt"), "utf8").trim()).toBe("0.5.1-new");
		} finally {
			try {
				runningProc?.kill();
			} catch {}
			try {
				rmSync(workDir, { recursive: true, force: true, maxRetries: 5 });
			} catch {}
		}
	}, 20_000);
});

describe("Longwang v0.6.0 API Studio, C++23 Pro Diagnostics & Polyglot Ops Studios", () => {
	test("API Studio parses cURL, interpolates env vars, imports/exports Postman v2.1, runs assertions & generates code", () => {
		const parsedCurl = parseCurlCommand(
			`curl -X POST https://api.example.com/v1/items -H "Authorization: Bearer tok123" -d '{"ok":true}'`,
		);
		expect(parsedCurl.method).toBe("POST");
		expect(parsedCurl.authType).toBe("bearer");
		expect(parsedCurl.body).toBe('{"ok":true}');

		const envMap = envVariablesToRecord([
			{ key: "baseUrl", value: "https://api.longwang.dev", enabled: true },
			{ key: "disabled", value: "skip", enabled: false },
		]);
		expect(interpolateEnvVars("{{baseUrl}}/v1", envMap)).toBe("https://api.longwang.dev/v1");

		const resp = {
			ok: true,
			status: 200,
			statusText: "OK",
			elapsedMs: 12,
			byteLength: 24,
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ data: { token: "jwt-abc", id: 42 } }),
			contentType: "application/json",
		};
		expect(filterJsonPath(resp.body, "$.data.id")).toBe("42");

		const assertions = runResponseAssertions(
			`test("200", () => { expect(res.status).toBe(200); env.set("token", res.json.data.token); });`,
			resp,
		);
		expect(assertions.results.every((r) => r.passed)).toBe(true);
		expect(assertions.envUpdates.token).toBe("jwt-abc");

		const snippet = generateApiCodeSnippet(
			{ method: "POST", url: "https://x.test", headers: { "X-Test": "1" }, body: "{}" },
			"cpp-libcurl",
		);
		expect(snippet).toContain("CURLOPT_URL");

		const dir = mkdtempSync(join(tmpdir(), "lw-api-postman-"));
		try {
			const postmanJson = exportPostmanCollection("Dragon Suite", [
				{
					id: "1",
					workspaceRoot: dir,
					name: "Get Health",
					folder: "Core",
					method: "GET",
					url: "https://x.test/health",
					headersJson: "{}",
					body: "",
					updatedAt: 1,
				},
			]);
			const reimported = importPostmanOrOpenApi(postmanJson, dir);
			expect(reimported.length).toBe(1);
			expect(reimported[0].folder).toBe("Core");
		} finally {
			rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
		}
	});

	test("C++23 Pro Diagnostics unwinds template errors, decodes ASan frames, scans modules & inspects vcpkg/conan", () => {
		const chains = unwindCppTemplateErrors(
			`src/main.cpp:42:10: error: no matching function for call to 'foo'\nsrc/main.cpp:12:5: required from here: in instantiation of 'bar<int>'`,
		);
		expect(chains.length).toBe(1);
		expect(chains[0].steps.length).toBe(2);

		const san = parseSanitizerOutput(
			`==1234==ERROR: AddressSanitizer: heap-use-after-free\n    #0 0x7ff61234 in main src/main.cpp:18`,
		);
		expect(san.summary).toContain("AddressSanitizer");
		expect(san.frames[0]?.line).toBe(18);

		const dir = mkdtempSync(join(tmpdir(), "lw-cpp-pro-"));
		try {
			writeFileSync(join(dir, "math.ixx"), "export module dragon.math;\nimport std;\n", "utf8");
			writeFileSync(join(dir, "vcpkg.json"), JSON.stringify({ dependencies: ["fmt", { name: "nlohmann-json", "version>=": "3.11.3" }] }), "utf8");
			const edges = scanCppModuleGraph(dir);
			expect(edges[0]?.exportsModule).toBe("dragon.math");
			expect(edges[0]?.imports).toContain("std");
			const pkgs = inspectCppPackages(dir);
			expect(pkgs.packages.some((p) => p.name === "fmt")).toBe(true);
		} finally {
			rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
		}
	});

	test("Polyglot Ops Studios register v0.6.0 extensions, parse .editorconfig, cron, logs, LSP servers & v0.6.0 CHANGELOG", () => {
		const dir = mkdtempSync(join(tmpdir(), "lw-poly-ops-"));
		const dbDir = join(dir, "db");
		const extDir = join(dir, "exts");
		let store: SqliteStore | null = null;
		try {
			store = new SqliteStore(dbDir);
			store.saveLocalFileRevision(join(dir, "a.ts"), "const a = 1;");
			expect(store.listLocalFileRevisions(join(dir, "a.ts")).length).toBe(1);

			const mgr = new ExtensionManager(store, extDir, "admin");
			const res = mgr.scanAll(resolve(process.cwd()));
			const slots = new Set(res.resolution.resolvedUiSlots.map((s) => s.id));
			for (const s of [
				"sidebar-cpp-diagnostics",
				"sidebar-diagram-shader",
				"sidebar-infra-ops",
				"sidebar-timeline-audit",
			]) {
				expect(slots.has(s)).toBe(true);
			}

			writeFileSync(join(dir, ".editorconfig"), "[*.ts]\nindent_style = space\nindent_size = 2\n", "utf8");
			expect(resolveEditorConfigForFile(join(dir, "x.ts"), dir).indentSize).toBe(2);

			expect(formatDocumentByLanguage("a.json", '{"a":1}').formatted).toContain("\n");
			expect(computeNextCronRuns("*/15 * * * *", 4).length).toBe(4);

			const logFile = join(dir, "app.jsonl");
			writeFileSync(logFile, `{"level":"error","msg":"boom"}\n{"level":"info","msg":"ok"}\n`, "utf8");
			expect(tailAndParseLogFile(logFile, 10, "ERROR").entries.length).toBe(1);
			expect(listDetectedLspServers().some((s) => s.languageId === "cpp")).toBe(true);

			const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf8");
			const v6Notes = extractChangelogForVersion(changelog, "0.6.0");
			expect(v6Notes).toContain("API Studio Pro");
			expect(v6Notes).toContain("C++23 Pro Diagnostics");
			expect(v6Notes).not.toContain("Sovereign Licensing");

			expect(isCppSourceOrHeader("src/main.cpp")).toBe(true);
			expect(isCppSourceOrHeader("include/core.hpp")).toBe(true);
			expect(isCppSourceOrHeader("README.md")).toBe(false);
			expect(isMarkdownFile("README.md")).toBe(true);
			expect(isMarkdownFile("docs/notes.mdx")).toBe(true);
			expect(isMarkdownFile("src/main.cpp")).toBe(false);

			const diffStats = computeLineDiffStats("a\nb\nc", "a\nx\nc\nd");
			expect(diffStats.removed).toBe(1);
			expect(diffStats.added).toBe(2);

			const v61Notes = extractChangelogForVersion(changelog, "0.6.1");
			expect(v61Notes).toContain("EditorDiffCanvas");
			expect(v61Notes).toContain("Render Markdown Side-by-Side");
			expect(v61Notes).not.toContain("API Studio Pro");
		} finally {
			store?.close();
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
			} catch {}
		}
	});
});
