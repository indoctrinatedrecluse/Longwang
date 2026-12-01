# 🐉 Longwang (龍王) — Sovereign Code Studio & C++23 IDE

> *Named after **Lóngwáng (龍王)**, the Dragon King & Dragon God of the Four Seas in Chinese mythology — ruler of the East Sea Crystal Palace (東海水晶宮), abyssal currents, and tempestuous storms.*

🌊 **Longwang** is a modular desktop code editor and **dedicated C/C++23 IDE** forged from two complementary stacks fused over `bun:ffi` and typed Electrobun RPC: a **multi-threaded C++23 native engine** underneath an **Electrobun + Bun + SolidJS + CodeMirror 6 + Loro CRDT** studio.

---

## 🎯 Scope & Philosophy

- ⚡ **Polyglot Text & Code Editor**: Crisp editing across TypeScript, JavaScript, Python, Rust, SQL, JSON, YAML, HTML, CSS, Markdown, and Wren via **CodeMirror 6** + **Lezer** incremental grammars + stdio **LSP** integration, breadcrumbs, word-wrap (`Alt+Z`), font zoom, and Go-to-Line (`Ctrl+G`).
- 🔥 **First-Class C/C++23 IDE (*Dragon Kiln · 龍窯*)**: Specialised C/C++ tooling turning Longwang into a complete native C/C++ workbench:
  - 🛠️ **Auto Compiler & Build Orchestration**: Auto-discovers **MSVC (`vcvars64`)**, **Clang++**, **MinGW/GCC**, **CMake**, **Ninja**, **CTest**, **`clang-format`**, and **`clangd`** across `PATH` and common Windows installation directories, supports compiler & C++23/20/17 standard selection, Clean/Release/Debug builds, C++23 scaffolding, and `compile_commands.json` export.
  - 💡 **C++23 IntelliSense & Snippets**: Powered by external `clangd` LSP with an automatic local **C++23 STL / `#include` / symbol completion & hover fallback** engine plus 10 built-in C++23 snippets.
  - 🩺 **Inline Compiler Diagnostics**: Parses MSVC (`Cxxxx`) and Clang/GCC build diagnostics directly into CodeMirror 6 squiggles and the Problems tab.
  - 🧬 **Native C++23 Symbol Outline & `F12` Go-to-Definition**: `longwang_core.dll` parses `#include`s, namespaces, classes, structs, enums, concepts, macros, and functions across files.
  - 🔄 **Companion Header ↔ Source Switching (`Alt+O`) & Creation**, **`clang-format` (`Shift+Alt+F`)**, & **Built Binary Launcher** into multi-shell ConPTY (`pwsh`, `powershell`, `cmd`, Git Bash, MSYS2, Cygwin, WSL).
- 🧩 **Modular Extension Manager & Conflict Resolution Engine (`.lwext` & Native `.dll`)**: Cleanly separated packs (`cpp-dragon-kiln`, `cpp-snippets-pro`, `polyglot-snippets`, `wren-oracles`, `night-pearl-crdt`, `four-seas-conpty`), `.lwext.json` manifests, and native `.dll` plugins with deterministic conflict resolution (`user-first` / `native-first` / `builtin-first`), per-conflict user pin overrides in SQLite, and live Command Palette / snippet injection.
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
