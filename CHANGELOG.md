# Changelog

All notable changes to **Longwang (龍王)** are documented in this file.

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
