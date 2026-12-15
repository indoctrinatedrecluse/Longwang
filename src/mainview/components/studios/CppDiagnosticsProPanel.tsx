import { AlertTriangle, Boxes, Flame, Package, ShieldAlert, Wrench } from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import { hostRpc } from "../../lib/rpcClient";

export interface CppDiagnosticsProPanelProps {
	workspaceRoot: string;
	activeFile: string | null;
	cppStandard: "c++23" | "c++20" | "c++17";
	preferredCompilerId: string;
	onOpenFile: (path: string, line?: number, col?: number) => void;
	onToast: (msg: string) => void;
}

export default function CppDiagnosticsProPanel(props: CppDiagnosticsProPanelProps) {
	const [tab, setTab] = createSignal<"sanitizers" | "modules" | "templates" | "packages">("sanitizers");
	const [sanRunning, setSanRunning] = createSignal(false);
	const [sanResult, setSanResult] = createSignal<Awaited<ReturnType<typeof hostRpc.cppRunSanitizer>> | null>(null);
	const [moduleEdges, setModuleEdges] = createSignal<Array<{ file: string; exportsModule?: string; imports: string[] }>>([]);
	const [rawTemplateErr, setRawTemplateErr] = createSignal("");
	const [chains, setChains] = createSignal<Array<{ rootMessage: string; steps: Array<{ file: string; line: number; detail: string }> }>>([]);
	const [pkgData, setPkgData] = createSignal<Awaited<ReturnType<typeof hostRpc.cppInspectPackages>> | null>(null);

	async function runSanitizer() {
		if (!props.activeFile) {
			props.onToast("Open a .cpp file first to run sanitizer diagnostics.");
			return;
		}
		setSanRunning(true);
		try {
			const res = await hostRpc.cppRunSanitizer({
				filePath: props.activeFile,
				cppStandard: props.cppStandard,
				preferredCompilerId: props.preferredCompilerId || undefined,
			});
			setSanResult(res);
		} finally {
			setSanRunning(false);
		}
	}

	async function scanModules() {
		const res = await hostRpc.cppScanModules({ rootPath: props.workspaceRoot });
		setModuleEdges(res.edges);
	}

	async function unwindTemplates() {
		if (!rawTemplateErr().trim()) return;
		const res = await hostRpc.cppUnwindTemplates({ rawStderr: rawTemplateErr() });
		setChains(res.chains);
	}

	async function inspectPackages() {
		const res = await hostRpc.cppInspectPackages({ rootPath: props.workspaceRoot });
		setPkgData(res);
	}

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="px-3 py-2 border-b border-[var(--lw-border)] flex items-center justify-between gap-2 shrink-0">
				<div class="flex items-center gap-1.5">
					<ShieldAlert class="w-4 h-4 text-[var(--lw-amber)]" />
					<span class="text-xs font-semibold tracking-wide">C++23 Pro Diagnostics</span>
				</div>
			</div>

			<div class="px-2 py-1.5 border-b border-[var(--lw-border)]/70 flex flex-wrap gap-1 text-[10px] shrink-0">
				<For
					each={[
						["sanitizers", "ASan/UBSan"],
						["modules", "Modules DAG"],
						["templates", "Template Unwind"],
						["packages", "vcpkg/Conan"],
					] as const}
				>
					{([id, label]) => (
						<button
							type="button"
							onClick={() => {
								setTab(id);
								if (id === "modules") void scanModules();
								if (id === "packages") void inspectPackages();
							}}
							class={`px-2 py-0.5 rounded border ${
								tab() === id
									? "border-[var(--lw-amber)] bg-[var(--lw-amber)]/15 text-[var(--lw-amber)] font-semibold"
									: "border-[var(--lw-border)] text-[var(--lw-muted)]"
							}`}
						>
							{label}
						</button>
					)}
				</For>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5 text-xs">
				<Show when={tab() === "sanitizers"}>
					<div class="space-y-2">
						<button
							type="button"
							disabled={sanRunning()}
							onClick={() => void runSanitizer()}
							class="w-full py-1.5 px-2.5 rounded lw-btn-amber flex items-center justify-center gap-1.5 text-xs font-semibold"
						>
							<Flame class="w-3.5 h-3.5" />
							{sanRunning() ? "Compiling & Running with Sanitizers…" : "Compile & Run Active C++ with ASan/UBSan"}
						</button>
						<Show when={sanResult()}>
							{(res) => (
								<div class="rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] p-2 space-y-1.5">
									<div class="flex items-center justify-between text-[11px] font-mono-code">
										<span class={res().ok ? "text-emerald-400 font-semibold" : "text-rose-400 font-semibold"}>
											{res().sanitizerKind.toUpperCase()} · Exit {res().exitCode}
										</span>
									</div>
									<div class="text-[11px] text-[var(--lw-amber)]">{res().summary}</div>
									<Show when={res().frames.length > 0}>
										<div class="space-y-1 pt-1">
											<div class="text-[10px] uppercase text-[var(--lw-muted)]">Decoded Stack Frames</div>
											<For each={res().frames}>
												{(fr) => (
													<button
														type="button"
														onClick={() => {
															if (fr.filePath) props.onOpenFile(fr.filePath, fr.line ?? 1, 1);
														}}
														class="w-full text-left px-2 py-1 rounded bg-[var(--lw-bg-panel)] hover:border-[var(--lw-jade)] border border-[var(--lw-border)] font-mono-code text-[10.5px] truncate"
													>
														#{fr.frameIdx} {fr.fn} ({fr.filePath}:{fr.line})
													</button>
												)}
											</For>
										</div>
									</Show>
									<Show when={res().rawOutput}>
										<pre class="max-h-48 overflow-auto lw-scroll text-[10.5px] font-mono-code whitespace-pre-wrap m-0 pt-1 border-t border-[var(--lw-border)]/50">
											{res().rawOutput}
										</pre>
									</Show>
								</div>
							)}
						</Show>
					</div>
				</Show>

				<Show when={tab() === "modules"}>
					<div class="space-y-2">
						<button type="button" onClick={() => void scanModules()} class="w-full py-1 px-2 rounded lw-btn-theme text-[11px]">
							Rescan C++20/23 Modules (.ixx / .cppm / import)
						</button>
						<Show
							when={moduleEdges().length > 0}
							fallback={<div class="text-[11px] text-[var(--lw-muted)]">No `export module` or `import ...;` statements found in workspace.</div>}
						>
							<For each={moduleEdges()}>
								{(edge) => (
									<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1 text-[11px] font-mono-code">
										<div class="flex items-center gap-1.5 text-[var(--lw-jade)]">
											<Boxes class="w-3.5 h-3.5 shrink-0" />
											<span class="truncate">{edge.file}</span>
										</div>
										<Show when={edge.exportsModule}>
											<div class="text-[var(--lw-amber)]">export module {edge.exportsModule};</div>
										</Show>
										<Show when={edge.imports.length > 0}>
											<div class="text-[10.5px] text-[var(--lw-muted)]">
												imports: {edge.imports.join(", ")}
											</div>
										</Show>
									</div>
								)}
							</For>
						</Show>
					</div>
				</Show>

				<Show when={tab() === "templates"}>
					<div class="space-y-2">
						<textarea
							rows={4}
							value={rawTemplateErr()}
							onInput={(e) => setRawTemplateErr(e.currentTarget.value)}
							placeholder="Paste raw GCC/Clang/MSVC template instantiation error wall here..."
							class="w-full p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code"
						/>
						<button type="button" onClick={() => void unwindTemplates()} class="w-full py-1 px-2 rounded lw-btn-amber text-[11px] font-semibold">
							Unwind Template &amp; Concept Error Chain
						</button>
						<For each={chains()}>
							{(c) => (
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1">
									<div class="font-semibold text-rose-400 text-[11px] flex items-center gap-1">
										<AlertTriangle class="w-3.5 h-3.5 shrink-0" />
										<span>{c.rootMessage}</span>
									</div>
									<For each={c.steps}>
										{(s) => (
											<div class="pl-3 text-[10.5px] font-mono-code text-[var(--lw-muted)]">
												↳ {s.file ? `${s.file}:${s.line} ` : ""}{s.detail}
											</div>
										)}
									</For>
								</div>
							)}
						</For>
					</div>
				</Show>

				<Show when={tab() === "packages"}>
					<div class="space-y-2">
						<div class="flex flex-wrap gap-1.5">
							<button
								type="button"
								onClick={async () => {
									const res = await hostRpc.cppWriteClangTidy({ rootPath: props.workspaceRoot, preset: "modernize" });
									props.onToast(`Generated ${res.path}`);
								}}
								class="px-2 py-1 rounded lw-btn-theme text-[10.5px] flex items-center gap-1"
							>
								<Wrench class="w-3 h-3 text-[var(--lw-jade)]" />
								Write .clang-tidy
							</button>
							<button type="button" onClick={() => void inspectPackages()} class="px-2 py-1 rounded lw-btn-theme text-[10.5px]">
								Refresh vcpkg / Conan
							</button>
						</div>
						<Show when={pkgData()}>
							{(d) => (
								<div class="space-y-1.5 text-[11px] font-mono-code">
									<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-0.5">
										<div>vcpkg: <span class="text-[var(--lw-jade)]">{d().vcpkgExe ?? "Not on PATH"}</span></div>
										<div>conan: <span class="text-[var(--lw-jade)]">{d().conanExe ?? "Not on PATH"}</span></div>
									</div>
									<Show
										when={d().packages.length > 0}
										fallback={<div class="text-[var(--lw-muted)]">No vcpkg.json or conanfile.txt manifests in workspace root.</div>}
									>
										<For each={d().packages}>
											{(p) => (
												<div class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between">
													<span class="flex items-center gap-1.5">
														<Package class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
														<span>{p.name}</span>
													</span>
													<span class="text-[10px] text-[var(--lw-muted)]">{p.manager} · {p.version ?? "latest"}</span>
												</div>
											)}
										</For>
									</Show>
								</div>
							)}
						</Show>
					</div>
				</Show>
			</div>
		</div>
	);
}
