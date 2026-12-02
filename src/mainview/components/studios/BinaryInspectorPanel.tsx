import { Binary, ChevronLeft, ChevronRight, RefreshCw } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type {
	BinaryFileEntry,
	BinaryInspectionResult,
} from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface BinaryInspectorPanelProps {
	workspaceRoot: string;
}

export default function BinaryInspectorPanel(props: BinaryInspectorPanelProps) {
	const [files, setFiles] = createSignal<BinaryFileEntry[]>([]);
	const [selectedPath, setSelectedPath] = createSignal("");
	const [tab, setTab] = createSignal<"headers" | "symbols" | "disasm" | "hex">("headers");
	const [hexOffset, setHexOffset] = createSignal(0);
	const [report, setReport] = createSignal<BinaryInspectionResult | null>(null);
	const [loading, setLoading] = createSignal(false);

	async function scanBinaries() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioBinList({ rootPath: props.workspaceRoot });
		setFiles(res.files);
		if (res.files.length > 0 && !res.files.some((f) => f.path === selectedPath())) {
			setSelectedPath(res.files[0].path);
			await inspectFile(res.files[0].path, 0, false);
		}
	}

	async function inspectFile(path = selectedPath(), off = hexOffset(), disasm = tab() === "disasm") {
		if (!path) return;
		setLoading(true);
		try {
			setReport(
				await hostRpc.studioBinInspect({
					filePath: path,
					hexOffset: off,
					includeDisasm: disasm,
				}),
			);
		} finally {
			setLoading(false);
		}
	}

	onMount(() => void scanBinaries());
	createEffect(() => {
		void props.workspaceRoot;
		void scanBinaries();
	});

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Binary class="w-3.5 h-3.5" />
							PE / ELF Binary Inspector
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Sections · Imports/Exports · objdump · Hex
						</div>
					</div>
					<button
						type="button"
						onClick={() => void scanBinaries()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Rescan .exe / .dll / .lib"
					>
						<RefreshCw class={`w-3.5 h-3.5 ${loading() ? "animate-spin" : ""}`} />
					</button>
				</div>

				<select
					value={selectedPath()}
					onChange={(e) => {
						setSelectedPath(e.currentTarget.value);
						setHexOffset(0);
						void inspectFile(e.currentTarget.value, 0, tab() === "disasm");
					}}
					class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
				>
					<Show
						when={files().length > 0}
						fallback={<option value="">No .exe / .dll / .lib found</option>}
					>
						<For each={files()}>
							{(f) => (
								<option value={f.path}>
									{f.relPath} ({Math.round(f.sizeBytes / 1024)} KB)
								</option>
							)}
						</For>
					</Show>
				</select>

				<div class="grid grid-cols-4 gap-1 bg-[var(--lw-bg-void)] p-0.5 rounded border border-[var(--lw-border)] text-[10px]">
					<button
						type="button"
						onClick={() => setTab("headers")}
						class={`py-1 rounded font-medium ${tab() === "headers" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						PE
					</button>
					<button
						type="button"
						onClick={() => setTab("symbols")}
						class={`py-1 rounded font-medium ${tab() === "symbols" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						Imp/Exp
					</button>
					<button
						type="button"
						onClick={() => {
							setTab("disasm");
							void inspectFile(selectedPath(), hexOffset(), true);
						}}
						class={`py-1 rounded font-medium ${tab() === "disasm" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						Asm
					</button>
					<button
						type="button"
						onClick={() => setTab("hex")}
						class={`py-1 rounded font-medium ${tab() === "hex" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						Hex
					</button>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5">
				<Show when={report()}>
					{(rep) => (
						<>
							<Show when={tab() === "headers"}>
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1 font-mono-code text-[10.5px]">
									<div>Format: <span class="text-[var(--lw-jade)]">{rep().format}</span></div>
									<div>Machine: <span class="text-[var(--lw-amber)]">{rep().machine}</span></div>
									<Show when={rep().subsystem}>
										<div>Subsystem: {rep().subsystem}</div>
									</Show>
									<Show when={rep().entryPointRva}>
										<div>Entry RVA: {rep().entryPointRva} · Base: {rep().imageBase}</div>
									</Show>
									<div>Size: {rep().fileSize.toLocaleString()} bytes</div>
								</div>

								<div class="space-y-1">
									<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
										Sections ({rep().sections.length})
									</div>
									<For each={rep().sections}>
										{(s) => (
											<div class="px-2 py-1 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] flex items-center justify-between font-mono-code text-[10.5px]">
												<span class="text-[var(--lw-amber)]">{s.name}</span>
												<span class="text-[var(--lw-muted)]">
													{s.virtualAddress} · V:{s.virtualSize}B · Raw:{s.rawSize}B
												</span>
											</div>
										)}
									</For>
								</div>
							</Show>

							<Show when={tab() === "symbols"}>
								<div class="space-y-2">
									<div>
										<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold mb-1">
											Imported DLLs ({rep().imports.length})
										</div>
										<div class="space-y-0.5 max-h-36 overflow-y-auto lw-scroll font-mono-code text-[10.5px]">
											<For each={rep().imports}>
												{(dll) => (
													<div class="px-2 py-0.5 rounded bg-[var(--lw-bg-void)] text-[var(--lw-jade)]">
														{dll}
													</div>
												)}
											</For>
										</div>
									</div>
									<div>
										<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold mb-1">
											Exported Symbols ({rep().exports.length})
										</div>
										<div class="space-y-0.5 max-h-40 overflow-y-auto lw-scroll font-mono-code text-[10.5px]">
											<For each={rep().exports}>
												{(fn) => (
													<div class="px-2 py-0.5 rounded bg-[var(--lw-bg-void)] text-[var(--lw-amber)] truncate">
														{fn}
													</div>
												)}
											</For>
										</div>
									</div>
								</div>
							</Show>

							<Show when={tab() === "disasm"}>
								<pre class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code overflow-x-auto lw-scroll whitespace-pre">
									{rep().disassembly || "Click Asm to disassemble..."}
								</pre>
							</Show>

							<Show when={tab() === "hex"}>
								<div class="space-y-1.5">
									<div class="flex items-center justify-between">
										<span class="font-mono-code text-[10.5px] text-[var(--lw-muted)]">
											Offset 0x{hexOffset().toString(16).padStart(8, "0")}
										</span>
										<div class="flex gap-1">
											<button
												type="button"
												onClick={() => {
													const next = Math.max(0, hexOffset() - 256);
													setHexOffset(next);
													void inspectFile(selectedPath(), next, false);
												}}
												class="p-1 rounded border border-[var(--lw-border)]"
											>
												<ChevronLeft class="w-3 h-3" />
											</button>
											<button
												type="button"
												onClick={() => {
													const next = hexOffset() + 256;
													setHexOffset(next);
													void inspectFile(selectedPath(), next, false);
												}}
												class="p-1 rounded border border-[var(--lw-border)]"
											>
												<ChevronRight class="w-3 h-3" />
											</button>
										</div>
									</div>
									<pre class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code overflow-x-auto lw-scroll">
										{rep().hexPage}
									</pre>
								</div>
							</Show>
						</>
					)}
				</Show>
			</div>
		</div>
	);
}
