# 🐉 Longwang (龍王) — Sovereign Code Studio & C++23 IDE

> *Named after **Lóngwáng (龍王)**, the Dragon King & Dragon God of the Four Seas in Chinese mythology — ruler of the East Sea Crystal Palace (東海水晶宮), abyssal currents, and tempestuous storms.*

🌊 **Longwang** is a modular desktop code editor and **dedicated C/C++23 IDE** forged from two complementary stacks fused over `bun:ffi` and typed Electrobun RPC: a **multi-threaded C++23 native engine** underneath an **Electrobun + Bun + SolidJS + CodeMirror 6 + Loro CRDT** studio.

---

## 🎯 Scope & Philosophy

- ⚡ **Modular Polyglot Code Studio**: Language extensions powered by official CodeMirror 6 / Lezer & Legacy grammars for **C/C++23**, **Rust**, **Go**, **Java**, **C# (.NET)**, **Python**, **TypeScript/JavaScript**, **Elixir**, **Lua**, **HTML**, **CSS**, **JSON**, **SQL**, **YAML**, **Markdown**, **CMake**, **Shell**, **PowerShell**, **TOML**, & **Wren** — with stdio LSP hooks, **Jade Scroll Minimap** (`@replit/codemirror-minimap`), **Mirror Tide Merge Diff** (`@codemirror/merge`), and **East Sea Git SCM** (`Ctrl+Shift+G`).
- 🔥 **First-Class C/C++23 IDE (*Dragon Kiln PRO · 龍窯*)**: Dedicated Workbench Mode (`Polyglot` ↔ `C++23 IDE`) with flashy HUD controls and genuine native C++ tooling:
  - 🛠️ **Auto Compiler & Build Orchestration**: Auto-discovers **MSVC (`vcvars64`)**, **Clang++**, **MinGW/GCC**, **CMake**, **Ninja**, **CTest**, **`clang-format`**, **`clangd`**, and **GDB/LLDB** across `PATH` and common Windows installation directories, supports compiler & C++23/20/17 standard selection, Clean/Release/Debug builds, C++23 scaffolding, and `compile_commands.json` export.
  - 🐞 **GDB/MI Step Debugger (`Shift+F5`)**: Interactive GDB/MI (`--interpreter=mi2`) session with clickable CodeMirror gutter breakpoint orbs, Step Over/Into/Out/Continue, Call Stack frames, Locals, and Watch expression evaluation.
  - 🔬 **Live x64 Assembly & Preprocessor Explorer**: Compiles active C++23 buffers on the fly to Intel x64 Assembly (`-S` / `/FAs`) with `c++filt` symbol demangling, `-O0`–`-O3` optimization switching, preprocessed output (`-E`), and `#include` inspection.
  - 💡 **C++23 IntelliSense & Snippets**: Powered by external `clangd` LSP with an automatic local **C++23 STL / `#include` / symbol completion & hover fallback** engine plus 10+ built-in C++23 snippets.
  - 🩺 **Inline Compiler Diagnostics**: Parses MSVC (`Cxxxx`) and Clang/GCC build diagnostics directly into CodeMirror 6 squiggles and the Problems tab.
  - 🧬 **Native C++23 Symbol Outline & `F12` Go-to-Definition**: `longwang_core.dll` parses `#include`s, namespaces, classes, structs, enums, concepts, macros, and functions across files.
  - 🔄 **Companion Header ↔ Source Switching (`Alt+O`) & Creation**, **`clang-format` (`Shift+Alt+F`)**, & **Polyglot / Binary Runner** (`Ctrl+F5` / ConPTY `pwsh`, `powershell`, `cmd`, Git Bash, MSYS2, Cygwin, WSL).
- 🧩 **Modular Extension Manager, License Gating & Conflict Resolution Engine (`.lwext` & Native `.dll`)**: Cleanly separated **Language**, **General Editor UI**, and **C++ IDE UI** extensions with SQLite-backed **License Tier Gating (`COMMUNITY`/`PRO`)**, deterministic conflict resolution (`user-first` / `native-first` / `builtin-first`) across languages, grammars, UI slots, snippets, commands, and keybindings, plus per-conflict user pin overrides.
- 🎨 **Theme Studio (`.lwtheme`)**: Custom JSON-based `.lwtheme` format with live color-picker customization, syntax token theming, import/export, and 4 built-in mythological palettes.
- 🔄 **GitHub Release Auto-Updater**: Checks GitHub Releases once on startup and manually via `Tools -> Check for Updates...`, rendering the matching `CHANGELOG.md` release notes in Markdown inside a modal updater.
- 🏮 **Chinese Mythology Aesthetic & Backdrop Switcher**: Translucent *Xuánmò* (玄墨) obsidian-jade glass panels over **Still** and **Moving Video** Dragon Palace backdrops (defaults to Still mode; clicking `Still` or `Video` toggles modes or cycles to the next background).

---

## 🧱 Fused Architecture & Stack

```
┌─────────────────────────────────────────────────────────────────────────┐
│ 🎨 UI Layer (WebView2 via Electrobun)                                   │
│  • SolidJS (Fine-grained signals) + Tailwind CSS v4 + .lwtheme Engine   │
│  • CodeMirror 6 + Lezer + Snippets + Loro CRDT (Time-travel snapshots)  │
│  • Still / Video Dragon Palace Backdrop Stage (Stills default + Cycles)  │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Typed AES-GCM Electrobun RPC
┌───────────────────────────────▼─────────────────────────────────────────┐
│ ⚡ Host & Orchestration Runtime (Bun 1.4.5 + Electrobun 2.0.7)          │
│  • bun:sqlite (Workspaces, Open Tabs, Extensions, Themes, CRDT Pearls)  │
│  • Extension Manager (.lwext packs + dynamic native .dll plugins)       │
│  • Theme Manager (.lwtheme loader/forge) + JSON-RPC 2.0 Stdio LSP       │
│  • C/C++ IDE Runner (CMake, Ninja, CTest, MSVC, clang-format, F12)      │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Zero-Copy C ABI (bun:ffi)
┌───────────────────────────────▼─────────────────────────────────────────┐
│ 🐉 Native Core (C++23 / MSVC / CMake -> longwang_core.dll + *.dll)      │
│  • Memory-Mapped Piece Table Buffer (O(1) file mapping + piece spans)   │
│  • Embedded Wren 0.4.0 VM (Live Editor buffer macro scripting)          │
│  • std::jthread Parallel Workspace Search & File Indexer                │
│  • Windows ConPTY Pseudo-Terminal + C/C++ Outline Lexer                 │
└─────────────────────────────────────────────────────────────────────────┘
```

| Layer | Technology | Role |
| :--- | :--- | :--- |
| 🖥️ **Desktop Shell** | **Electrobun 2.0.7 + Bun 1.4.5** | Native WebView2 windowing, encrypted IPC, & FFI host |
| 💎 **Frontend UI** | **SolidJS + Tailwind CSS v4 + Lucide** | Zero-VDOM reactive workbench & Chinese-mythology styling |
| ✍️ **Editor Core** | **CodeMirror 6 + Lezer** | Polyglot incremental parsing, folding, snippets, & lint |
| 🧩 **Extensions** | **`.lwext.json` + Native C++23 `.dll`** | Modular packs, snippets, Wren hooks, & FFI DLL plugins |
| 🎨 **Theming** | **`.lwtheme` Engine** | Custom UI + syntax palette format with live color forge |
| 🕰️ **History / CRDT** | **Loro CRDT (`loro-crdt/base64`)** | Content-addressable document ops & time-travel checkpoints |
| 🗄️ **Local Store** | **`bun:sqlite`** | Persistent sessions, recent realms, extensions, & snapshots |
| 🔩 **Native Engine** | **C++23 (`longwang_core.dll`)** | Piece Table, multi-threaded search, C++ outline, & ConPTY |
| 🪶 **Macro VM** | **Wren 0.4.0** | Embedded class-based scripting with live `Editor` bindings |

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` / `F1` | ⌘ Open Unified Command Palette (`>`, `/`, `@`, `:`) |
| `Ctrl+P` | 🔍 Quick Open workspace file |
| `Ctrl+G` | 🎯 Go to Line (`:Col`) |
| `Ctrl+Shift+O` | 🧬 Jump to Symbol in File (`@`) |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | 📑 Cycle Open Tabs |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+W` | 📄 New File / Open File / Close Tab |
| `Ctrl+S` / `Ctrl+Shift+S` | 💾 Save active buffer / Save all dirty buffers |
| `Ctrl+Shift+B` | 🔨 Build CMake C/C++ project |
| `F5` | 🚀 Compile & Run active C/C++ file |
| `F12` | 🧭 Go to C/C++ Symbol Definition across workspace |
| `Alt+O` | 🔄 Switch between C/C++ header and source |
| `Shift+Alt+F` | 🪄 Format C/C++ file with `clang-format` |
| `Alt+Z` | ↩️ Toggle Word Wrap |
| `Ctrl+=` / `Ctrl+-` | 🔎 Adjust Editor Font Size |
| `Ctrl+Shift+F` | 🔎 Open C++23 Multi-Threaded Workspace Search |
| `Ctrl+,` / `Ctrl+Shift+X` | 🎨 Theme Studio Modal / 🧩 Extension Manager Modal |
| `Ctrl+B` / `Ctrl+\`` | 🗂️ Toggle Sidebar / 🐚 Toggle Four Seas ConPTY Terminal |

---

## 🎬 Backdrop Media Placement

- **Alternative High-Resolution Stills** (`.png` / `.webp`) → `src/mainview/public/backdrops/stills/`
  - `palace-courtyard-still.png`, `pearl-sanctum-still.png`, `imperial-scroll-still.png`, `coral-bastion-still.png`
- **Moving Cinematic Video Realms** (`.mp4` / `.webm`) → `src/mainview/public/backdrops/videos/`
  - `east-sea-palace.mp4`, `abyssal-dragon-coil.mp4`, `storm-tide-throne.mp4`, `jade-lantern-trench.mp4`

---

## 🚀 Building & Running

```powershell
# Compile C++23 longwang_core.dll, dragon_metrics_ext.dll & run CTest
bun run build:native

# Run Bun FFI, ConPTY, C++ IDE, Extension Manager, Theme Manager & Loro tests
bun test

# Launch Longwang in development mode
bun run dev

# Launch Longwang with Vite HMR
bun run dev:hmr

# Build production bundle
bun run build
```
