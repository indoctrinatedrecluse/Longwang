# Changelog

All notable changes to **Longwang (龍王)** are documented in this file.

## [0.6.1] - 2026-12-15

### Added
- **In-Canvas Industry-Grade Diff UI & AI/Antigravity Write Review (`EditorDiffCanvas.tsx`, `AiMessageCards.tsx`, `App.tsx`)**:
  - Built `EditorDiffCanvas` powered by `@codemirror/merge` directly inside the main editor canvas with **Side-by-Side** & **Unified** toggle, **Fold Unchanged** toggle, `+added / -removed` line counters, **Open File**, **Revert**, and **Multi-File Stepper** (`1 / N`).
  - Wired both **Longwang Oracle (BYOK)** and **Antigravity ACP**: clicking any file write row opens its live diff in the editor canvas, and the minimizable **Write & Command Summary** report now includes a **Review** button that launches a full file-by-file multi-diff review session in the editor canvas.
- **File-Type-Aware Right-Click Context Menus (`CodeMirrorPane.tsx`, `EditorTabsBar.tsx`, `Sidebar.tsx`, `ideTypes.ts`)**:
  - Added **Run C/C++ File (Dragon Kiln)** and **Debug C/C++ File (GDB/MI)** context menu actions exclusively on C/C++ source/header files (`.c`, `.cpp`, `.cc`, `.cxx`, `.h`, `.hpp`, `.hxx`, `.ixx`, `.cppm`) across the Editor, Tab bar, and File Explorer.
  - Added **Render Markdown Side-by-Side** context menu action exclusively on Markdown files (`.md`, `.mdx`, `.markdown`), opening a live-synced rendered `MarkdownView` split right inside the editor canvas.
  - Added native themed right-click context menu on the CodeMirror editor surface (`Go to Definition`, `Find References`, `Format Document`, plus file-type actions).
- **Clean Terminal Exit & SSH Directory Listing (`TerminalPanel.tsx`, `InfraOpsStudioPanel.tsx`)**:
  - Running `exit` in any ConPTY shell profile now cleanly closes that terminal tab (switching to an adjacent live tab if open, or cleanly hiding the bottom terminal drawer when the last shell exits).
  - Added **List Remote Dir (`ls -la`)** quick browser action to the SSH/SFTP panel and `Escape` dismissal for Zen Mode / Diff Canvas.

## [0.6.0] - 2026-12-15

### Added
- **Text Editor & Workbench QoL Suite (`CodeMirrorPane.tsx`, `editorQolExtensions.ts`, `EditorTabsBar.tsx`, `TerminalPanel.tsx`, `Sidebar.tsx`, `App.tsx`)**:
  - Added **Split Editor Panes** (Side-by-Side `Ctrl+\` and Top/Bottom horizontal split with live synchronized buffers and "Open to Side" tab context action).
  - Added **Sticky Scroll Headers**, **Bracket Pair Colorization**, **Vertical Indentation Guides**, **Inline Color Swatches** (`#hex`, `rgb()`, `hsl()`, `oklch()` with native color picker), **Multi-Cursor shortcuts (`Ctrl+D`, `Ctrl+Shift+L`)**, **Reopen Closed Tab (`Ctrl+Shift+T`)**, **Zen / Focus Mode (`F11` / `Ctrl+Alt+Z`)**, and live **Status Bar Micro-Widgets** (Diagnostic count, Indentation `Spaces/Tabs`, Whitespace toggle, Sticky Scroll toggle, Zoom `%`, multi-cursor count).
  - Upgraded **ConPTY Bottom Panel** with **Multi-Tab Terminal Sessions**, **clickable `file:line:col` output links**, and dedicated **Output** and **Debug Console** tabs.
  - Upgraded **Explorer** with **Fuzzy File Filter**, **Reveal Active File**, **Collapse All**, and **Git Status Badges (`M`/`A`/`U`/`D`)**.
  - Added **`@file` / `@git-diff` quick-mention chips**, **Estimated Token counter**, and **Apply Diff** button (`Diff` on code blocks opening `DiffMergeModal`) in AI Chat & Antigravity ACP.
- **Industry-Grade Postman / Insomnia API Studio (`apiStudioEngine.ts`, `ApiClientPanel.tsx`, `sqliteStore.ts`)**:
  - Upgraded REST/WebSocket scratchpad into **API Studio Pro** with folder-grouped SQLite collections, **Environment Variables (`{{baseUrl}}`, `{{$timestamp}}`, `{{$uuid}}`)**, **Auth Presets (Bearer, Basic, API Key)**, **Query Params**, **GraphQL** & **SSE** stream clients, **Pre/Post Response Test Assertions** (`test`/`expect`/`env.set`), **Collection Runner**, **cURL / Postman v2.1 / OpenAPI 3.x Import & Export**, **JSONPath response filter**, **Response Diff**, and **Codegen** (`curl`, `fetch`, `Python`, `Go`, `C++ libcurl`).
- **C++23 Pro Diagnostics, Sanitizers, Modules, Packages & Universal LSP (`cppProEngines.ts`, `lspBridge.ts`, `CppDiagnosticsProPanel.tsx`)**:
  - Added **ASan/UBSan Runner & Stack Frame Decoder**, **C++20/23 Module Dependency Scanner**, **Template Error Unwinder**, **`.clang-tidy` Preset Writer**, and **vcpkg / Conan Package Manager** studio.
  - Added real JSON-RPC stdio **LSP Bridge** supporting **`clangd`**, **`rust-analyzer`**, **`gopls`**, **`pyright-langserver`**, **`typescript-language-server`**, **`zls`**, **`dart`**, and **`jdtls`**.
- **Polyglot Diagrams, Shaders, SSH/Cron/Logs, Local History, Dependency Audit & GitHub Community Studios (`polyglotProEngines.ts`, `DiagramShaderStudioPanel.tsx`, `InfraOpsStudioPanel.tsx`, `HistoryAuditCommunityPanel.tsx`)**:
  - Added **WebGL2 GLSL Fragment Shader** live canvas + **OpenAPI 3.x** + **Mermaid edge viewer**.
  - Added **SSH / SFTP Profile & Command Runner**, **Cron Schedule Builder & Next-8-Runs Calculator**, and **Structured `.log`/`.jsonl` Tail Viewer**.
  - Added **Per-Save SQLite Local File History Timeline**, **Ecosystem Dependency Audit (`package.json`, `Cargo.toml`, `requirements.txt`, `vcpkg.json`)**, **GitHub PRs / Issues / Gists** viewer, **`.editorconfig` Resolver**, and **Unified Document Formatter**.

## [0.5.1] - 2026-12-02

### Fixed
- **BYOK Agentic Final Response Synthesis Across All Providers (`aiChatEngine.ts`, `App.tsx`)**:
  - Diagnosed and fixed the root cause of missing final answers in **Longwang Oracle (BYOK)** threads (observed with DeepSeek after multi-step repository inspections hit `stepCountIs(16)` on a tool-call step cleanly without generating a closing summary).
  - Raised multi-step tool loop ceiling from `16` to `32` steps, added Windows-aware native tool preference guidance, added `result.text` / `result.reasoningText` fallbacks for providers that buffer final text outside `text-delta`, and added an automatic **tool-free Final Synthesis Pass** whenever `finishReason === "tool-calls"` / `"length"` or no closing summary follows tool calls — ensuring **DeepSeek**, **Google AI Studio (Gemini)**, **OpenRouter**, **Anthropic**, **OpenAI**, **Groq**, **Ollama**, and **Custom** endpoints never drop final answers silently.
  - Handled `"error"` events cleanly in `App.tsx`'s AI/ACP stream listener so failed turns always stop spinning and surface actionable notifications.
- **Permission Modes for BYOK AI Chat & Antigravity ACP (`aiTypes.ts`, `aiChatEngine.ts`, `antigravityAcp.ts`, `AiChatPanel.tsx`, `AntigravityPanel.tsx`)**:
  - Clearly labeled and enforced `Mode: Default (Write Auto · Cmd Ask)`, `Mode: Ask Everything`, `Mode: Read-Only (Inspect Only)`, and `Mode: YOLO (Auto All)` across both **Longwang Oracle (BYOK)** and **Antigravity ACP**, with active visual status tinting for `Read-Only` and `YOLO`.
- **Antigravity ACP Manual Sign-In & CLI Setup Guide Modal (`AntigravityPanel.tsx`, `antigravityAcp.ts`, `Sidebar.tsx`)**:
  - Replaced the unreliable detached `"Sign In with Google"` button with a dedicated **Antigravity ACP Setup & Manual Sign-In Guide** modal (`Setup & Sign-In Guide` + inline **Install `agy` CLI** action when missing), complete with a direct download link (`https://antigravity.google/download`), copyable `agy acp --login` CLI command, one-click execution inside Longwang's built-in ConPTY terminal, executable picker, and Windows `.cmd` login quoting fixes.
- **In-Place Auto-Updater & Installer Upgrade Fix (`native/tools/longwang_sfx.cpp`, `src/bun/updater.ts`, `scripts/package-installer.ps1`)**:
  - Fixed `"Extraction via tar.exe failed (exit 1)"` during in-place upgrades (`v0.5.0` -> `v0.5.1`): removed broken `CreateProcessW` shell redirection (`>nul 2>&1`) on `taskkill`, added targeted Win32 process-tree termination for all processes & WebView2/ConPTY children running inside the install directory, cleared read-only file attributes before extraction, pinned extraction to `%SystemRoot%\System32\tar.exe` (preventing MSYS/Git GNU `tar.exe` conflicts), and added an automatic `PowerShell Expand-Archive -Force` fallback with stderr error diagnostics.
  - Detached the auto-updater installer spawn with ignored stdio handles and unique temp filename fallback on `EBUSY`.

## [0.5.0] - 2026-12-02

### Added
- **Sovereign Licensing & Licensor Server Integration (`licenseManager.ts`, `native/src/longwang_core.cpp`, `LicenseModal.tsx`, `LicenseBadge.tsx`)**:
  - Integrated with `Licensor` REST API (`https://licensor-h5zdysrkqa-uc.a.run.app/api/v1/license/activate`, `/validate`, `/deactivate`) with machine-stable Win32 Hardware ID (`MachineGuid` + host SHA-256 `LW-...`).
  - **Tier Rules**:
    - `ADM-xxxx-xxxx-xxxx` (**ADMIN**): Requires server-assigned username & HWID binding without password verification.
    - `DEV-xxxx-xxxx-xxxx` (**DEV**) & `USER-xxxx-xxxx-xxxx` (**USER**): Full username, password, and HWID verification with seat management.
    - **60-Day Evaluation Trial**: Always active in the absence of a paid license; encrypted start epoch stored persistently in Windows Registry (`HKCU\Software\Longwang\License`).
  - **Encrypted Persistent Win32 Registry Vault & UI Controls**: Native C++23 Win32 DPAPI + Registry helpers persist encrypted license blobs safely across uninstalls, reinstalls, and updates. Added **Help -> License...** modal with masked keys, on-demand **Reveal / Hide** button, **Heartbeat**, **Remove License**, and full **`LICENSE`** agreement display beneath user details.
  - **Ascending Prestige License Badges**: Custom progressive CSS & SVG badges (`TRIAL` -> `USER` -> `DEV` -> `ADMIN`) rendered live in the **Title Bar**, **Status Bar**, and **License Modal**.
- **Seamless Paid Extension Gating & Excluded Core Realms (`extensionManager.ts`, `StudioGate.tsx`, `Sidebar.tsx`, `ExtensionsPanel.tsx`)**:
  - UI Studios & UI IDE extensions (`Git/gh Studio`, `Debug Watch Studio`, `AI Oracle`, `Antigravity ACP`, `Minimap`, `Diff Studio`, and all 20 workbench studios) require a Paid license and unlock/lock **live without reloading** when license state changes.
  - **Excluded from Gating (Always Active in Trial)**: All language packs, syntax grammars, language snippets, **Four Seas ConPTY Terminal**, **Polyglot Runner**, **File Explorer**, **Sea Search**, **Wren**, **Night-Pearl CRDT**, and **Themes**.
- **24+ New Programming, Scientific, Systems & Hardware Languages (`builtinExtensions.ts`, `cmLanguage.ts`, `toolchainResolver.ts`, `polyglotRunner.ts`, `App.tsx`)**:
  - Added full syntax highlighting, snippets, conflict resolution entries, compiler/interpreter detection, and runners for **Zig**, **Swift**, **Dart / Flutter**, **Scala**, **Julia**, **R / RMarkdown**, **Octave / MATLAB**, **Haskell**, **OCaml**, **Erlang**, **Clojure**, **D Language**, **Fortran 90/2003**, **Perl**, **Verilog / SystemVerilog**, **VHDL**, **Assembly (GAS/x86)**, **WebAssembly Text (WAT)**, **XML / SVG / MSBuild**, **Dockerfile**, **Protocol Buffers**, **LaTeX / TeX**, **NSIS**, **Sass**, **Diff / Patch**, and **Brainfuck** (with a built-in Brainfuck VM interpreter & XML well-formedness validator).
  - Added **Command Palette** actions to switch active file syntax highlighting dynamically (`Language: Switch Syntax Highlighting -> ...`), reset auto-detection, execute files via newly detected toolchains, and open **Help -> License**.
- **Proprietary `LICENSE` Agreement (`LICENSE`, `electrobun.config.ts`)**:
  - Added root repository `LICENSE` reserving all rights to Abhishek Mitra (`indoctrinatedrecluse`) © 2026 and requiring written permission from `abmitra1999@gmail.com` for modification, redistribution, or sale, bundled into builds and rendered inside the License modal.

## [0.4.0] - 2026-12-02

### Added
- **Unified C++ Run Configurations & GDB/MI Debugger Upgrades (`cppIde.ts`, `cppDebugger.ts`, `CppKilnPanel.tsx`, `DebuggerPanel.tsx`)**:
  - Added per-workspace SQLite-persisted **Run Configurations** (`active-file`, `cmake-target`, `executable`) with CLI arguments, working directory, build config (`Debug` / `Release` / `RelWithDebInfo`), and C++ standard selection.
  - Added VS Code-style **Unified `Run` (`F5`)** button across the Dragon Kiln HUD, Editor Ribbon, and Command Palette (compiling active files directly or building targets and launching in ConPTY), plus clickable compiler diagnostic jump-links, **Debug Config**, breakpoint **Clear All**, **pinned auto-refreshing Watch expressions**, and raw GDB/MI console input.
- **Optional BYOK Inline Ghost-Text Autocomplete (`aiInlineCompletion.ts`, `inlineGhost.ts`, `CodeMirrorPane.tsx`, `AiChatPanel.tsx`)**:
  - Opt-in inline ghost completion toggle inside the AI Chat header (OFF by default) using the active DPAPI-encrypted BYOK provider and model via Vercel AI SDK (`Tab` to accept, `Esc` to dismiss, `Alt+\` to trigger).
- **Resizable Workbench Panes & Wrap-Safe Responsive Bars (`App.tsx`, `Sidebar.tsx`, `TitleBar.tsx`, `EditorTabsBar.tsx`, `TerminalPanel.tsx`)**:
  - Smooth draggable vertical sidebar resizer (`240px–620px`) and horizontal bottom terminal/problems resizer (`130px–540px`) persisted across restarts, plus `flex-wrap` downward-expanding toolbars with zero overlap or clipping.
- **10 Full Functional UI-Based Studio Extensions (`builtinExtensions.ts`, `toolchainResolver.ts`, `src/bun/studio*.ts`, `src/mainview/components/studios/*`)**:
  - **Git & GitHub CLI (`gh`) Studio** (`longwang.ui-git-gh-studio`): Commit graph, branch/stash manager, PRs/Issues/Releases, and live streaming **`gh run watch`**.
  - **Debugging & Variable Watch Studio Pro** (`longwang.ui-debug-watch-studio`): Multi-thread switching, conditional breakpoints, live process memory hex reader, CPU registers, and `$pc` disassembly.
  - **CTest & Polyglot Test Explorer** (`longwang.ui-test-explorer`): Test discovery & single/suite execution for CTest, Bun Test, Cargo, Go, and Pytest.
  - **CMake Presets & C++ Dependency Studio** (`longwang.ui-cmake-presets`): `CMakePresets.json` generator/runner, toolchain flag audit, `find_package` / `FetchContent` / `vcpkg` / `Conan` integration.
  - **Performance & Build Flame Profiler** (`longwang.ui-perf-profiler`): Clang `-ftime-trace` flamebars, Ninja `.ninja_log` bottleneck analyzer, and iterative micro-benchmarker.
  - **REST / WebSocket API Scratchpad** (`longwang.ui-api-client`): HTTP REST runner with SQLite saved collections and live WebSocket frame console.
  - **SQLite / CSV / DuckDB Data Studio** (`longwang.ui-db-browser`): Workspace database/CSV schema browser, interactive SQL query grid, and CSV/JSON export.
  - **PE / ELF Binary & Hex Inspector** (`longwang.ui-binary-pe-inspector`): Pure-TS PE32/PE32+ header, section, import/export parser + `objdump`/`c++filt` disassembly + paginated hex dump.
  - **Git Blame, Complexity & TODO Radar** (`longwang.ui-code-lens`): Per-line `git blame --line-porcelain` heat view, workspace `TODO`/`FIXME`/`BUG`/`HACK` scanner, and file complexity metrics.
  - **Task Runner & Build Script Matrix** (`longwang.ui-task-runner`): Auto-discovers `package.json`, `.vscode/tasks.json`, `scripts/*.ps1`, CMake, Cargo/Go/Makefile, and SQLite custom tasks runnable in ConPTY.
- **10 General-Purpose (Polyglot) UI Feature Extensions (`builtinExtensions.ts`, `studioPolyglotExtras.ts`, `src/mainview/components/studios/*`)**:
  - **Workspace Bookmarks & Pins Studio** (`longwang.ui-bookmarks-outline`): SQLite-persisted cross-file line bookmarks with labels, notes, filtering, and click-to-jump navigation.
  - **Live Markdown Preview & TOC Studio** (`longwang.ui-markdown-preview`): Sanitized Markdown renderer (`marked` + `DOMPurify`), interactive outline Table of Contents, word/reading-time counters, and HTML export.
  - **Regex Sandbox & Replace Workshop** (`longwang.ui-regex-sandbox`): Interactive JS regex matcher, flag selector, capture group inspector, pattern presets, and one-click replace in active editor.
  - **JSON / YAML / Config Tree Studio** (`longwang.ui-json-yaml-toml`): Live JSON validator, formatter, recursive key sorter, minifier, dot-path query engine, key tree, and YAML converter.
  - **Polyglot Snippet Vault & Templates** (`longwang.ui-snippet-vault`): SQLite custom code snippet library across languages with active buffer capture and one-click editor insertion.
  - **Clipboard Ring & Unified Diff Studio** (`longwang.ui-diff-clipboard`): Rolling clipboard/buffer snapshot ring paired with an inline A/B line-by-line unified diff comparer.
  - **Encoder, Crypto Hash & JWT Tools** (`longwang.ui-hex-encoding`): Real-time Base64, URL, Hex, MD5/SHA-1/SHA-256/SHA-512 crypto hashes, JWT header/payload decoder, Unix Epoch converter, and UUID v4 batch generator.
  - **Workspace `.env` & Secrets Studio** (`longwang.ui-env-secrets`): Discovers `.env*` files, audits missing keys vs `.env.example`, flags duplicate keys, masks/reveals secrets, and saves edits cleanly.
  - **Local Ports & Process Monitor** (`longwang.ui-port-process`): Real host TCP listening socket explorer (`Get-NetTCPConnection`), PID memory/CPU telemetry (`Get-Process`), and direct process termination control.
  - **Docker & Container Workbench** (`longwang.ui-docker-containers`): Detects `docker` / `podman` CLI and `Dockerfile`/Compose files, manages containers & images, tails logs, and opens container shells in ConPTY.
- **5 C++23 IDE Specific Upgrades (`cppAdvancedIde.ts`, `cppIde.ts`, `CppKilnPanel.tsx`, `CompilerExplorerPanel.tsx`)**:
  - **`clang-tidy` / `cppcheck` Static Analyzer Studio**: Runs live static analysis checks (`--fix` supported) with clickable finding jump-links and editor squiggle diagnostics.
  - **Sanitizers & Compiler Optimization Presets**: One-click **ASan + UBSan**, **ThreadSanitizer**, and **Max Optimization (`-O3` / `/O2`)** build/run presets in Dragon Kiln & single-file compilation.
  - **Recursive `#include` Graph & `#pragma once` Auditor**: Traces multi-hop header dependencies, flags include cycles and duplicate `#include`s, and injects missing `#pragma once` header guards.
  - **Struct / Class ABI Memory Layout Estimator**: Inspects field byte offsets, sizes, alignment constraints, padding holes, and tail padding for C++ `struct`/`class` declarations.
  - **C++23 Interactive Scratchpad & Macro Feature Probe**: Compiles/runs standalone C++23 snippets cleanly and probes active compiler support for `__cplusplus`, `__cpp_concepts`, `__cpp_lib_expected`, `__cpp_lib_print`, `__cpp_lib_ranges`, and `__cpp_lib_format`.

## [0.3.0] - 2026-12-01

### Added & Fixed
- **Fluid Video Backdrop Range Streaming & Still Cleanup (`backdropServer.ts`, `BackdropStage.tsx`, `app.css`)**:
  - Added an internal Bun HTTP `127.0.0.1` loopback media server (`startBackdropMediaServer`) serving `.mp4`/`.webm`/`.png`/`.webp` backdrops with full HTTP `206 Partial Content`, `Accept-Ranges: bytes`, and `Content-Range` headers so Edge WebView2 `<video>` playback runs natively without stalling on `views://` or rendering black frames.
  - Key-remounted `<video>` elements with explicit `muted` + `.play()` lifecycle handling across transitions and removed the procedural radial scallop grid overlay that bled geometric circular artifacts into still mode backdrops.
- **Sovereign App Crest, Splash Screen & Windows Installer Wizard (`generate-icon.ps1`, `SplashOverlay.tsx`, `longwang_sfx.cpp`, `longwang_sfx.rc`)**:
  - Generated custom high-resolution imperial Dragon King crest (`longwang-crest.png` & multi-size Vista+ `longwang.ico` embedded in `TitleBar`, `SplashOverlay`, Electrobun executable icon `build.win.icon`, desktop/Start Menu shortcuts, Setup executable, and Windows Apps & Features).
  - Added theme-consistent animated **Longwang Splash Screen** during engine hydration.
  - Upgraded the self-extracting installer into a custom dark-themed **Win32 GUI Setup & Uninstaller Wizard** (`LWSFX02`) with **Installation Directory** browser (`IFileDialog`), **Create Desktop Shortcut**, **Create Start Menu Shortcuts**, **Launch After Install**, and full **Windows Control Panel / Apps & Features (`HKCU\...\Uninstall\Longwang`)** icon & uninstaller registration.
- **Enhanced File Tabs & Navigation (`EditorTabsBar.tsx`, `App.tsx`)**:
  - Added **Tab Pinning**, **HTML5 Drag-and-Drop Tab Reordering**, middle-click tab close, hover scroll arrows, searchable **Open Tabs Switcher (`▼`)**, **Back / Forward Navigation History (`Alt+Left` / `Alt+Right`)**, interactive **File + C++ Symbol Breadcrumb Bar**, **Empty Sanctuary** quick actions, and right-click context menu (`Close`, `Close Others`, `Close to the Right`, `Close Saved`, `Close All`, `Pin/Unpin`, `Copy Full/Relative Path`, `Reveal in Explorer`, `Diff`).
- **Workspace-Isolated Cline-Style Chat History & Context Truncation (`chatHistoryStore.ts`, `AiChatPanel.tsx`, `AntigravityPanel.tsx`)**:
  - Persists conversations isolated per workspace under `%LOCALAPPDATA%\Longwang\<workspace_name>\.Antigravity\` and provider-specific folders (`.openai\`, `.openrouter\`, `.deepseek\`, etc.).
  - Added **History** drawer to view, resume, or delete archived workspace chats, plus **New Chat** auto-archiving of active sessions.
  - Enforces automatic **50% truncation** when history or context length exceeds bounds (`truncateMessagesToHalfBudget`) and provides opt-in **Past Chats Memory** and **File Context** injection capped strictly (`buildControlledAdditionalContext`).

## [0.2.0] - 2026-12-01

### Added
- **Longwang Oracle · BYOK Agentic AI Chat & Encrypted Key Vault (`longwang.ui-ai-oracle`)**:
  - Multi-provider agentic AI chat via Vercel AI SDK supporting **OpenAI**, **OpenRouter**, **DeepSeek**, **Google AI Studio (Gemini)**, **Anthropic**, **Groq**, **Mistral**, **xAI**, **Together AI**, **Ollama**, and **Custom OpenAI-Compatible** providers.
  - **Universal AI Credentials Vault (`AiCredentialsModal`)** encrypting API keys at rest via native C++23 **Win32 DPAPI** (`CryptProtectData` / `CryptUnprotectData` in `longwang_core.dll`), featuring **Show/Reveal Keys**, default + custom URL endpoint overrides per provider, live **Test Connection** latency diagnostics, and dynamic **Available Model Fetching** feeding directly into the chat model dropdown.
  - Real workspace agentic tool suite (`list_files`, `search_workspace`, `read_file`, `cpp_outline`, `write_file`, `run_command`), three execution modes (**Write Auto · Cmd Ask** default, **YOLO / Turbo**, and **Ask Everything**), inline interactive approval cards, minimizable **Reasoning** blocks, and a by-default minimized **Write & Command Summary** accordion at the end of every run.
  - Upgraded `MarkdownView` (`marked` + `DOMPurify`) with unclosed-fence streaming resilience, plain-text fallback, and per-code-block Copy / Insert actions.
- **Dedicated Antigravity ACP Extension (`longwang.ui-antigravity-acp`)**:
  - Native Agent Client Protocol (`@agentclientprotocol/sdk` over `agy acp --stdio`) panel for personal paid Google AI & Business Antigravity subscriptions.
  - Automatic `agy` discovery (`PATH` + fallback directories), persistent manual executable picker (`Select agy.exe...`), step-by-step installation guide when absent, `Sign In with Google (agy acp --login)`, YOLO (`--dangerously-skip-permissions`) / Interactive approval modes, minimizable reasoning, and by-default minimized write/command summaries.
- **Modular Language Extensions & License Gating**:
  - Encapsulated **C/C++23** (`longwang.cpp-dragon-kiln`, Pro tier) plus **Rust**, **Go**, **Java**, **C#/.NET**, **Python**, **TypeScript/JavaScript**, **Elixir**, **Lua**, and **Web/Config** as distinct, conflict-resolved, license-gateable extensions using official CodeMirror/Lezer parsers.
  - Locking or disabling any language extension immediately gates off its syntax highlighting, LSP activation, snippets, and runner execution.
  - Added Category Filters and License Tier/Entitlement activation controls in the Extension Manager, plus SQLite persistence (`extension_licenses`).
- **Polyglot Compiler/Runner & LSP Discovery (`polyglotRunner.ts`, `toolchainResolver.ts`, `lspClient.ts`)**:
  - Auto-detects `cargo`/`rustc`, `go`, `javac`/`java`, `dotnet`, `python`, `bun`/`node`, `elixir`/`mix`, `lua`/`luajit`, `gdb`, `lldb`, `c++filt`, `objdump`, and `git` across `PATH` and fallback directories.
  - Dynamic **Polyglot Runner** (`Ctrl+F5`) bottom tab executes the active file via its winning language extension.
- **General & C++ IDE UI Extensions + Full Dragon Kiln IDE Mode**:
  - **Workbench Mode Switcher** in TitleBar (`Polyglot` <-> `C++23 IDE`) with floating **Dragon Kiln PRO HUD** and sticky active C++ symbol scope readout.
  - **Jade Scroll Minimap** (`@replit/codemirror-minimap`, `Alt+M`), **Mirror Tide Diff Studio** (`@codemirror/merge`, `Alt+D`), **East Sea Git SCM Workbench** (`Ctrl+Shift+G`), **GDB/MI Step Debugger** (`Shift+F5`), and **Compiler Explorer** (`ASM / Inc` tab).
- **Full TUI Terminal Emulator (`@xterm/xterm` + `@xterm/addon-fit`)**:
  - Real VT100/Xterm rendering bound directly to Windows ConPTY with `ResizeObserver` fit and global hotkey pass-through when focused (`ir pmon`, `ir nettop`, `ir edit`, `ir fm`, Vim, etc.).
- **Help -> About & Searchable Documentation Modals (`AboutModal.tsx`, `DocsModal.tsx`)**:
  - Added `Help` menu with product details, author links (**Abhishek Mitra / indoctrinatedrecluse**, Portfolio, GitHub, **Selene**, **IndoctrinatedEdit**), and dynamically searchable documentation covering features, shortcuts, and live telemetry.
- **Workspace Remembrance & Deferred Startup Syntax Parsing**:
  - Added `workspace_sessions` in SQLite remembering open tabs per workspace folder with auto-save and foreign-file cleanup on workspace open, switch, or `File -> Close Workspace Folder`.
  - Deferred initial CodeMirror syntax & diagnostic activation cleanly to eliminate startup false-positive red underlines.
- **Auto Compiler & Terminal Resolution Engine (`toolchainResolver.ts`)**:
  - Scans `PATH` plus common Windows fallback locations (`vswhere`, Visual Studio, LLVM, `C:\MinGW`, MSYS2, Cygwin, TDM-GCC) to resolve **MSVC**, **Clang++**, **MinGW/GCC**, **CMake**, **Ninja**, **CTest**, **`clang-format`**, **`clangd`**, and **GDB/LLDB**.
  - Auto-detects interactive ConPTY shell profiles (**PowerShell 7 `pwsh`**, **Windows PowerShell**, **Command Prompt `cmd.exe`**, **Git Bash**, **MSYS2 Bash**, **Cygwin Bash**, **WSL**) with live switcher.
- **Modular Extension Separation & Conflict Resolution Engine (`extensionResolver.ts`)**:
  - Deterministic conflict resolution across overlapping `capability`, `command`, `snippet`, and `keybinding` contributions with configurable priority strategies and SQLite-persisted per-conflict pins.
- **Enhanced C++23 Language Intelligence & Snippets (`cppLanguageIntel.ts`)**:
  - Local C++23 STL (`<expected>`, `std::print`, `std::jthread`, `std::mdspan`, `std::ranges`, `<flat_map>`), header completion, companion header/source creation, and 10 C++23 IDE snippets.
- **Self-Contained Setup Installer & Auto-Updater Packaging Fix (`longwang_sfx.cpp`, `package-installer.ps1`)**:
  - Fixed Electrobun Windows installer packaging where `Longwang-Setup.exe` (~2 MB stub) had been uploaded without its companion `Longwang-Setup.tar.zst` payload (~98 MB) by wrapping both inside a native Win32 C++23 self-extracting SFX executable (`Longwang-vX.Y.Z-win-x64-Setup.exe`, ~99 MB) alongside the portable zip, enabling seamless in-app Auto-Updater execution.

## [0.1.0] - 2026-12-01

### Highlights
- **Initial Public Release of Longwang (龍王)** — A sovereign polyglot code studio and dedicated **C/C++23 IDE (*Dragon Kiln · 龍窯*)** powered by a fused **C++23 native engine + Electrobun + Bun + SolidJS + CodeMirror 6 + Loro CRDT** architecture.

### Added
- **Native C++23 Core (`longwang_core.dll` via `bun:ffi`)**:
  - Memory-mapped **Piece Table** text buffer (`CreateFileMappingW` / `MapViewOfFile`) with incremental insert/erase and span telemetry.
  - Embedded **Wren 0.4.0** scripting VM (`Wren Oracles`) with live `Editor` buffer bindings.
  - Multi-threaded `std::jthread` workspace file indexer and substring/ECMAScript regex search.
  - Windows **ConPTY** (`CreatePseudoConsole`) interactive PowerShell terminal with ring-buffered I/O.
  - Native C/C++ symbol and `#include` outline extractor (`lw_cpp_outline`).
- **Dragon Kiln (龍窯) C/C++23 IDE**:
  - Automatic Visual Studio / MSVC (`vcvars64`) / CMake / Ninja / CTest / `clang-format` / `clangd` discovery.
  - CMake configure/build/clean runner with automatic `compile_commands.json` export and MSVC/Clang/GCC diagnostic parsing into CodeMirror 6 and the Problems tab.
  - One-click C++23 CMake project scaffolding, single-file compile & run (`F5`), built binary launcher with CLI args, `F12` cross-workspace symbol jump, `Alt+O` header/source switching, and `Shift+Alt+F` `clang-format` formatting.
- **Modular Extension & Theme Ecosystems**:
  - **Extension Manager** supporting built-in packs, user `.lwext.json` manifests, and native C++23 `.dll` plugins (including `dragon_metrics_ext.dll`) with SQLite persistence and an Extension Activity Log.
  - **Imperial Theme Studio (`.lwtheme`)** with 4 built-in Chinese mythology palettes, live color-picker customization across UI chrome, window buttons, menus, and CodeMirror 6 syntax highlighting, plus `.lwtheme` import/export.
- **Workbench, Backdrops & Auto-Updater**:
  - Custom frameless Dragon Titlebar (`titleBarStyle: "hidden"`) with themeable Minimize / Maximize / Close controls and continuous `File / Edit / Forge / Palace / Tools` menubar.
  - Unified Command Palette (`Ctrl+K` / `Ctrl+P`) with `>`, `/`, `@`, and `:` modes.
  - Still-default **East Sea Dragon Palace** backdrop stage with dedicated `Still` and `Video` cycler buttons, opacity controls, and procedural fallback.
  - Loro CRDT (`loro-crdt/base64`) time-travel checkpoints and `bun:sqlite` session persistence.
  - Built-in **Auto-Updater** checking GitHub Releases on startup and via `Tools -> Check for Updates...` with Markdown release-note rendering.
