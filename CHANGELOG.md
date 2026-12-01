# Changelog

All notable changes to **Longwang (龍王)** are documented in this file.

## [Unreleased]

### Added
- **Modular Language Extensions & License Gating**:
  - Encapsulated **C/C++23** (`longwang.cpp-dragon-kiln`, Pro tier) plus **Rust**, **Go**, **Java**, **C#/.NET**, **Python**, **TypeScript/JavaScript**, **Elixir**, **Lua**, and **Web/Config** (`HTML/CSS/JSON/SQL/YAML/Markdown/CMake/Shell/PowerShell/TOML`) as distinct, conflict-resolved, license-gateable extensions using official CodeMirror/Lezer parsers (`@codemirror/lang-cpp`, `@codemirror/lang-rust`, `@codemirror/lang-go`, `@codemirror/lang-java`, `@replit/codemirror-lang-csharp`, `@codemirror/lang-python`, `@codemirror/lang-javascript`, `codemirror-lang-elixir`, `@codemirror/legacy-modes`).
  - Locking or disabling any language extension immediately gates off its syntax highlighting, LSP activation, snippets, and runner execution.
  - Added Category Filters and License Tier/Entitlement activation controls in the Extension Manager, plus SQLite persistence (`extension_licenses`).
- **Polyglot Compiler/Runner & LSP Discovery (`polyglotRunner.ts`, `toolchainResolver.ts`, `lspClient.ts`)**:
  - Auto-detects `cargo`/`rustc`, `go`, `javac`/`java`, `dotnet`, `python`, `bun`/`node`, `elixir`/`mix`, `lua`/`luajit`, `gdb`, `lldb`, `c++filt`, `objdump`, and `git` across `PATH` and fallback directories.
  - Dynamic **Polyglot Runner** (`Ctrl+F5`) bottom tab executes the active file via its winning language extension.
- **General & C++ IDE UI Extensions + Full Dragon Kiln IDE Mode**:
  - **Workbench Mode Switcher** in TitleBar (`Polyglot` <-> `C++23 IDE`) with floating **Dragon Kiln PRO HUD** and sticky active C++ symbol scope readout.
  - **Jade Scroll Minimap** (`@replit/codemirror-minimap`) overlay extension (`Alt+M`).
  - **Mirror Tide Diff Studio** (`@codemirror/merge`) side-by-side modal (`Alt+D`) comparing active buffers against Disk, Git `HEAD`, or Loro Pearl Snapshots.
  - **East Sea Git SCM Workbench** (`Ctrl+Shift+G`) with live `git status`, staging/unstaging, commits, diff launch, commit log, and status bar branch badge (`gitClient.ts`).
  - **GDB/MI Step Debugger** (`Shift+F5`, `cppDebugger.ts`, `debugGutter.ts`) with clickable CodeMirror breakpoint orbs, `Continue`/`Step Over`/`Step Into`/`Step Out`, call stack frames, locals, watch expression evaluator, and MI console.
  - **Compiler Explorer** (`ASM / Inc` tab) compiling active C++23 buffers to Intel x64 Assembly (`-S -masm=intel` / MSVC `/FAs`) or Preprocessed source with `c++filt` symbol demangling and `#include` inspection.
- **Full TUI Terminal Emulator (`@xterm/xterm` + `@xterm/addon-fit`)**:
  - Replaced plain text terminal view with real VT100/Xterm rendering bound directly to Windows ConPTY with `ResizeObserver` fit and global hotkey pass-through when focused, enabling full interactive TUI navigation/saving/exiting in `ir pmon`, `ir nettop`, `ir edit`, `ir fm`, Vim, etc.
- **Help -> About & Searchable Documentation Modals (`AboutModal.tsx`, `DocsModal.tsx`)**:
  - Added `Help` menu with product details, author links (**Abhishek Mitra / indoctrinatedrecluse**, Portfolio, GitHub, **Selene**, **IndoctrinatedEdit**), and dynamically searchable documentation covering features, shortcuts, and live telemetry.
- **Workspace Remembrance & Deferred Startup Syntax Parsing**:
  - Added `workspace_sessions` in SQLite remembering open tabs per workspace folder, plus automatic dirty-buffer saving and foreign-workspace file cleanup on workspace open, switch, or `File -> Close Workspace Folder`.
  - Deferred initial CodeMirror syntax & diagnostic activation briefly on launch/open and removed false underline styling from `tags.invalid` so files never flash red underlines while parsing.

## [0.2.0] - 2026-12-01

### Added
- **Auto Compiler & Terminal Resolution Engine (`toolchainResolver.ts`)**:
  - Scans `PATH` plus common Windows fallback locations (`vswhere`, Visual Studio, LLVM, `C:\MinGW`, MSYS2, Cygwin, TDM-GCC) to resolve **MSVC (`vcvars64`)**, **Clang++ (`clang++`)**, **MinGW/GCC (`g++`)**, **CMake**, **Ninja**, **CTest**, **`clang-format`**, **`clangd`**, and **GDB/LLDB** with version telemetry.
  - Auto-detects interactive ConPTY shell profiles (**PowerShell 7 `pwsh`**, **Windows PowerShell**, **Command Prompt `cmd.exe`**, **Git Bash**, **MSYS2 Bash**, **Cygwin Bash**, **WSL**) and exposes a live Shell Profile switcher in the terminal bar and Command Palette.
  - Added C++ compiler selector (`MSVC` / `Clang++` / `MinGW g++`) and C++ standard selector (`C++23` / `C++20` / `C++17`) inside Dragon Kiln.
- **Modular Extension Separation & Conflict Resolution Engine (`extensionResolver.ts`)**:
  - Separated built-in extension packs cleanly (`cpp-dragon-kiln`, `cpp-snippets-pro`, `polyglot-snippets`, `wren-oracles`, `night-pearl-crdt`, `four-seas-conpty`) alongside `.lwext.json` and native `.dll` plugins (`dragon_metrics_ext.dll`).
  - Deterministic conflict resolution across overlapping `capability`, `command`, `snippet`, and `keybinding` contributions with configurable priority strategies (`user-first`, `native-first`, `builtin-first`) and SQLite-persisted per-conflict user pin overrides in the Extension Manager & Modal.
  - Conflict-resolved extension commands and snippets now populate the Unified Command Palette and CodeMirror 6 autocomplete dynamically.
- **Enhanced C++23 Language Intelligence & Snippets (`cppLanguageIntel.ts`)**:
  - Local C++23 STL (`<expected>`, `std::print`, `std::jthread`, `std::mdspan`, `std::ranges`, `<flat_map>`), `#include <...>` / `"..."` header completion, and live workspace/buffer hover documentation fallback whenever `clangd` is absent.
  - Added 10 C++23 IDE snippets (`cpp23-expected`, `cpp23-print`, `cpp23-jthread`, `cpp23-concept`, `cpp23-rule5`, `cpp23-raii`, `cpp23-namespace`, `cpp23-bench`, `cpp23-cmake`, etc.) and companion `.hpp` / `.cpp` creation (`Create Companion Header/Source`).
- **Full Feature Wiring**:
  - Wired inline **Save Wren Preset** directly to `bun:sqlite` inside the Wren Oracles sidebar.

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
