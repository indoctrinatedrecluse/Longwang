# 🐉 Longwang (龍王) — Sovereign Code Studio & C++23 IDE

> *Named after **Lóngwáng (龍王)**, the Dragon King & Dragon God of the Four Seas in Chinese mythology — ruler of the East Sea Crystal Palace (東海水晶宮), abyssal currents, and tempestuous storms.*

🌊 **Longwang (`v0.6.1`)** is a modular desktop code studio and **dedicated C/C++23 IDE** forged from two complementary stacks fused over `bun:ffi` and typed Electrobun RPC: a **multi-threaded C++23 native engine** underneath an **Electrobun + Bun + SolidJS + CodeMirror 6 + Loro CRDT** workbench.

---

## 🎯 Scope & Philosophy

- ⚡ **Modular Polyglot Code Studio & Editor QoL**:
  - **35+ Language Packs & Grammars**: Official CodeMirror 6 / Lezer & Legacy modes for **C/C++23**, **Rust**, **Go**, **Java**, **C# (.NET)**, **Python**, **TypeScript/JavaScript**, **Elixir**, **Lua**, **Zig**, **Swift**, **Dart/Flutter**, **Scala**, **Julia**, **R**, **Octave/MATLAB**, **Haskell**, **OCaml**, **Erlang**, **Clojure**, **D**, **Fortran**, **Perl**, **Verilog/SystemVerilog**, **VHDL**, **Assembly (GAS/x86)**, **WebAssembly Text (WAT)**, **XML/SVG**, **Dockerfile**, **Protobuf**, **LaTeX**, **NSIS**, **Sass**, **Diff/Patch**, **Brainfuck (built-in VM)**, HTML/CSS/JSON/SQL/YAML/Markdown/CMake/Shell/PowerShell/TOML/Kotlin/Ruby/Wren, plus dynamic **Command Palette syntax switching**.
  - **Rich Editor Surface**: Vertical & Horizontal **Split Editor Panes** (`Ctrl+\`), **Sticky Scroll Headers**, **Bracket Pair Colorization**, **Vertical Indentation Guides**, **Inline Color Swatches** (`#hex`, `rgb()`, `hsl()`, `oklch()` with live color picker), **Multi-Cursor (`Ctrl+D`, `Ctrl+Shift+L`)**, **Reopen Closed Tab (`Ctrl+Shift+T`)**, **Zen Mode (`F11`)**, **Jade Scroll Minimap**, **In-Canvas Industry Diff UI** (`@codemirror/merge` Side-by-Side & Unified), `.editorconfig` resolution, and **Unified Formatting** (`clang-format`, `rustfmt`, `gofmt`, `ruff`, `biome`, `prettier`).
  - **File-Type-Aware Right-Click Context Menus**: Run/Debug actions appear exclusively on C/C++ files across the Editor, Tab Bar, and Explorer; **Render Markdown Side-by-Side** appears exclusively on `.md`/`.mdx` files (opening a live-synced rendered Markdown preview in the editor canvas).
  - **Multi-Tab ConPTY Terminal**: VT100 ConPTY supporting `pwsh`, `powershell`, `cmd`, Git Bash, MSYS2, Cygwin & WSL, clickable `file:line:col` output links, dedicated **Problems / Polyglot Runner / Output / Debug Console** tabs, and clean tab/panel exit on `exit`.
- 🔥 **First-Class C/C++23 IDE (*Dragon Kiln PRO · 龍窯*)**:
  - 🛠️ **Auto Compiler, Run Configs & Build Orchestration**: Auto-discovers **MSVC (`vcvars64`)**, **Clang++**, **MinGW/GCC**, **CMake**, **Ninja**, **CTest**, **`clang-format`**, **`clangd`**, and **GDB/LLDB**; supports per-workspace SQLite **Run Configurations (`F5`)**, `Debug`/`Release`/`RelWithDebInfo`, C++23/20/17 selection, scaffolding, and `compile_commands.json` generation.
  - 🐞 **GDB/MI Step Debugger & Watch Studio (`Shift+F5`)**: Interactive `--interpreter=mi2` session with gutter breakpoint orbs, conditional breakpoints, Step Over/Into/Out/Continue, Call Stack, Locals, Memory Hex Reader, CPU Registers, Disassembly & raw GDB console.
  - 🛡️ **C++23 Pro Diagnostics & Compiler Explorer**: **ASan/UBSan runner & crash stack decoder**, **C++20/23 Module Dependency DAG**, **Template & Concept Error Unwinder**, **`.clang-tidy` Preset Writer**, **vcpkg / Conan package manager**, **x64 Assembly Explorer** (`-S` / `/FAs` + `c++filt`), **Struct ABI Padding**, **`#include` Graph**, and **`-ftime-trace` / Ninja Profiler**.
  - 💡 **Universal LSP & C++23 IntelliSense**: Stdio JSON-RPC LSP client bridging **`clangd`**, **`rust-analyzer`**, **`gopls`**, **`pyright-langserver`**, **`typescript-language-server`**, **`zls`**, **`dart`**, and **`jdtls`** (`F12` Go-to-Definition, `Shift+F12` References, `F2` Rename), backed by a local C++23 STL/header completion & hover engine.
- 🤖 **Agentic AI Studios (`Longwang Oracle · BYOK` & `Antigravity ACP`)**:
  - **11 BYOK Providers** (OpenAI, OpenRouter, DeepSeek, Google Gemini, Anthropic, Groq, Mistral, xAI, Together, Ollama, Custom) with **Win32 DPAPI Encrypted Key Vault**, tool-free **Final Synthesis Recovery**, optional **FIM Ghost Autocomplete**, `@file`/`@git-diff` mentions, workspace-isolated history, and **Default / Ask Everything / Read-Only / YOLO** modes.
  - **Antigravity ACP (`agy acp --stdio`)** with an interactive **Setup & Manual Sign-In Guide** modal (`agy acp --login` in ConPTY).
  - **In-Canvas AI Diff Review**: Clicking any file write in BYOK AI Chat or Antigravity ACP opens a live diff in the editor canvas; clicking **Review** on the run summary report opens a multi-file diff review session with revert support.
- 🧰 **Polyglot UI Studios & DevOps Workbench**:
  - **API Studio Pro**: Postman/Insomnia-grade HTTP, GraphQL, WebSocket & SSE client with folder collections, Environment Variables (`{{var}}`), Auth presets (Bearer/Basic/API Key), pre/post-response `expect` test scripts, Collection Runner, cURL/Postman v2.1/OpenAPI 3.x import/export, JSONPath filter, Response Diff & multi-language Codegen (`curl`, `fetch`, `Python`, `Go`, `C++ libcurl`).
  - **SCM, Data, Infra & Diagnostics**: **Git & `gh` Studio + PR/Issues/Gists**, **SQLite/CSV/DuckDB Browser**, **PE/ELF Binary Inspector**, **Docker/Podman Workbench**, **WebGL2 GLSL Shader / OpenAPI / Mermaid Studio**, **SSH / Cron / Log Tail Ops**, **Per-Save SQLite Local File History**, **Ecosystem Dependency Audit**, **Test Explorer**, **Regex Sandbox**, **JSON/YAML/TOML Tree**, **Bookmarks**, **Snippet Vault**, **Clipboard Ring**, **Crypto/JWT Tools**, **`.env` Studio**, and **Local Ports Monitor**.
- 🔐 **Sovereign Licensing, Extension Manager & Conflict Resolution**:
  - **60-Day Evaluation Trial + Paid Tiers (`USER`, `DEV`, `ADMIN`)** integrated with Licensor (`ADM` username/HWID; `DEV`/`USER` username/password/HWID), persisted in Win32 Registry + DPAPI across updates, with live UI studio unlock/lock without reloads (language packs, syntax, snippets & terminal always remain unlocked) and root `LICENSE` integration.
  - Deterministic extension conflict resolution (`user-first` / `native-first` / `builtin-first`) across `.lwext` packs & native `.dll` plugins.
- 🎨 **Theme Studio (`.lwtheme`), Auto-Updater & Dragon Palace Backdrops**:
  - Custom `.lwtheme` UI + syntax palette forge, GitHub Release auto-updater (`longwang_sfx.exe` self-extracting installer with targeted process cleanup & System32 `tar.exe` / PowerShell fallback), and **Still / Video** Dragon Palace backdrops.

---

## 🧱 Fused Architecture & Stack

```
┌─────────────────────────────────────────────────────────────────────────┐
│ 🎨 UI Layer (WebView2 via Electrobun)                                   │
│  • SolidJS (Fine-grained signals) + Tailwind CSS v4 + .lwtheme Engine   │
│  • CodeMirror 6 + @codemirror/merge + Split Panes + Sticky Scroll       │
│  • 25+ Polyglot / C++23 / API / Ops / AI Studios + Backdrop Stage       │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Typed AES-GCM Electrobun RPC
┌───────────────────────────────▼─────────────────────────────────────────┐
│ ⚡ Host & Orchestration Runtime (Bun 1.4.5 + Electrobun 2.0.7)          │
│  • bun:sqlite (Workspaces, Tabs, API Collections, File History, CRDT)   │
│  • AI Chat Engine (Vercel AI SDK), Antigravity ACP & Universal LSP      │
│  • Sovereign License Manager, Extension Conflict Engine & API Studio    │
│  • C++23 Kiln Orchestrator (CMake, Ninja, CTest, GDB/MI, Sanitizers)    │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Zero-Copy C ABI (bun:ffi)
┌───────────────────────────────▼─────────────────────────────────────────┐
│ 🐉 Native Core & Installer (C++23 / MSVC / CMake -> longwang_core.dll)  │
│  • Memory-Mapped Piece Table Buffer + Embedded Wren 0.4.0 VM            │
│  • std::jthread Parallel Search + C++ Outline + Windows ConPTY          │
│  • Win32 DPAPI Encryption, Registry Vault & LWSFX02 GUI Setup Wizard    │
└─────────────────────────────────────────────────────────────────────────┘
```

| Layer | Technology | Role |
| :--- | :--- | :--- |
| 🖥️ **Desktop Shell** | **Electrobun 2.0.7 + Bun 1.4.5** | Native WebView2 windowing, encrypted IPC, & FFI host |
| 💎 **Frontend UI** | **SolidJS + Tailwind CSS v4 + Lucide** | Zero-VDOM reactive workbench & Chinese-mythology styling |
| ✍️ **Editor Core** | **CodeMirror 6 + Lezer + Merge** | 35+ languages, split panes, sticky scroll, swatches, & diffs |
| 🤖 **AI & Protocols** | **Vercel AI SDK + ACP + Stdio LSP** | BYOK 11-provider agent, Antigravity ACP, & `clangd`/polyglot LSP |
| 🌐 **API & Ops** | **API Studio Pro + `gh` + SSH + Docker** | Postman-grade HTTP/GQL/WS/SSE, containers, & remote ops |
| 🧩 **Extensions** | **`.lwext.json` + Native C++23 `.dll`** | Conflict-resolved packs, license-gated studios, & DLL plugins |
| 🎨 **Theming** | **`.lwtheme` Engine** | Custom UI + syntax palette format with live color forge |
| 🕰️ **History / CRDT** | **Loro CRDT + SQLite Local History** | Time-travel pearls & automatic per-save file revisions |
| 🗄️ **Local Store** | **`bun:sqlite` + Win32 DPAPI / Registry** | Persistent state, API/SSH/Cron stores, & encrypted credentials |
| 🔩 **Native Engine** | **C++23 (`longwang_core.dll` & `sfx`)** | Piece Table, Wren 0.4.0, Search, ConPTY, DPAPI, & GUI Setup |

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` / `F1` | ⌘ Open Unified Command Palette (`>`, `/`, `@`, `:`) |
| `Ctrl+P` | 🔍 Quick Open workspace file |
| `Ctrl+G` | 🎯 Go to Line (`:Col`) |
| `Ctrl+Shift+O` | 🧬 Jump to Symbol in File (`@`) |
| `Ctrl+\` | ◫ Split Editor Side-by-Side |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | 📑 Cycle Open Tabs |
| `Ctrl+Shift+T` | ↩️ Reopen Closed Tab |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+W` | 📄 New File / Open File / Close Tab |
| `Ctrl+S` / `Ctrl+Shift+S` | 💾 Save active buffer / Save all dirty buffers |
| `Ctrl+D` / `Ctrl+Shift+L` | ✨ Select Next Occurrence / Select All Occurrences (Multi-Cursor) |
| `Ctrl+Shift+B` | 🔨 Build CMake C/C++ project |
| `F5` / `Shift+F5` | 🚀 Unified C++ Run / 🐞 Start GDB/MI Debugger |
| `Ctrl+F5` | ⚡ Run Active File via Polyglot Engine |
| `F12` / `Shift+F12` / `F2` | 🧭 Go to Definition / Find References / Rename Symbol |
| `Alt+O` | 🔄 Switch between C/C++ header and source |
| `Shift+Alt+F` | 🪄 Format active document (`clang-format`, `rustfmt`, `prettier`, etc.) |
| `Alt+Z` / `Alt+M` / `Alt+D` | ↩️ Word Wrap / 🗺️ Minimap / 🪞 Diff Modal |
| `F11` / `Ctrl+Alt+Z` | 🧘 Toggle Zen / Focus Mode |
| `Ctrl+=` / `Ctrl+-` | 🔎 Adjust Editor Font Size |
| `Ctrl+Shift+F` / `Ctrl+Shift+G` | 🔎 C++23 Workspace Search / 🌿 Git SCM |
| `Ctrl+Shift+I` / `Ctrl+Shift+A` | 🤖 Longwang Oracle (BYOK) / 🛰️ Antigravity ACP |
| `Ctrl+,` / `Ctrl+Shift+X` | 🎨 Theme Studio Modal / 🧩 Extension Manager Modal |
| `Ctrl+B` / `Ctrl+\`` | 🗂️ Toggle Sidebar / 🐚 Toggle Four Seas ConPTY Terminal |

---

## 🚀 Building & Running

```powershell
# Compile C++23 longwang_core.dll, dragon_metrics_ext.dll, longwang_sfx.exe & run CTest
bun run build:native

# Run TypeScript check & full Bun integration test suite
bun x tsc --noEmit
bun test

# Run full local verification pipeline (Native + CTest + tsc + bun test + Vite + Electrobun)
powershell -ExecutionPolicy Bypass -File scripts/run.ps1 -Mode build-only -RunTests

# Launch Longwang in development mode (or with Vite HMR)
bun run dev
bun run dev:hmr

# Build production bundle & package Windows Setup.exe + portable.zip
bun run build
powershell -ExecutionPolicy Bypass -File scripts/package-installer.ps1 -Tag v0.6.1
```
