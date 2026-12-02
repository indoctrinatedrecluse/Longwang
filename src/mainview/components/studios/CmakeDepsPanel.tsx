import {
	CheckCircle2,
	PackageCheck,
	Play,
	Plus,
	RefreshCw,
	Search,
	Wrench,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type { CmakeDepsSnapshot } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface CmakeDepsPanelProps {
	workspaceRoot: string;
	onOpenFile: (path: string, line?: number, col?: number) => void;
	onToast: (msg: string) => void;
}

export default function CmakeDepsPanel(props: CmakeDepsPanelProps) {
	const [snap, setSnap] = createSignal<CmakeDepsSnapshot | null>(null);
	const [pkgQuery, setPkgQuery] = createSignal("");
	const [actionOutput, setActionOutput] = createSignal("");
	const [busy, setBusy] = createSignal(false);

	async function refresh() {
		if (!props.workspaceRoot) return;
		setSnap(await hostRpc.studioCmakeInspect({ rootPath: props.workspaceRoot }));
	}

	onMount(() => void refresh());
	createEffect(() => {
		void props.workspaceRoot;
		void refresh();
	});

	async function runPresetAction(
		action: "configure-preset" | "build-preset" | "test-preset" | "vcpkg-search" | "vcpkg-install" | "conan-search",
		arg: string,
	) {
		setBusy(true);
		try {
			const res = await hostRpc.studioCmakeAction({
				rootPath: props.workspaceRoot,
				action,
				arg,
			});
			setActionOutput(res.output);
			props.onToast(res.ok ? `${action}: succeeded` : `${action}: failed`);
			await refresh();
		} finally {
			setBusy(false);
		}
	}

	async function generateStarterPresets() {
		const res = await hostRpc.studioCmakeGeneratePresets({
			rootPath: props.workspaceRoot,
		});
		if (res.ok) {
			props.onOpenFile(res.path);
			props.onToast("Generated CMakePresets.json");
			await refresh();
		} else {
			props.onToast(res.error ?? "Failed generating presets");
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<PackageCheck class="w-3.5 h-3.5" />
							CMake Presets &amp; C++ Deps
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Presets · find_package · vcpkg · Conan
						</div>
					</div>
					<button
						type="button"
						onClick={() => void refresh()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Refresh CMake & Packages"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>
				<Show when={!snap()?.hasPresetsJson}>
					<button
						type="button"
						onClick={() => void generateStarterPresets()}
						class="w-full py-1 px-2 rounded bg-[var(--lw-amber)] text-[#120b02] font-semibold text-[11px] flex items-center justify-center gap-1"
					>
						<Plus class="w-3.5 h-3.5" />
						Generate CMakePresets.json (from Host Compilers)
					</button>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-3">
				{/* Compiler & Build Flag Audit */}
				<div class="space-y-1">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold flex items-center gap-1">
						<Wrench class="w-3 h-3 text-[var(--lw-jade)]" />
						<span>Toolchain &amp; Build Audit</span>
					</div>
					<For each={snap()?.presetFlagsAudit ?? []}>
						{(item) => (
							<div class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-2">
								<div class="min-w-0">
									<div class="font-mono-code text-[10.5px] truncate">{item.label}</div>
									<div class="text-[10px] text-[var(--lw-muted)] truncate">{item.detail}</div>
								</div>
								<span
									class={`text-[10px] font-semibold shrink-0 ${
										item.enabled ? "text-[var(--lw-jade)]" : "text-[var(--lw-amber)]"
									}`}
								>
									{item.enabled ? "OK" : "OFF"}
								</span>
							</div>
						)}
					</For>
				</div>

				{/* CMakePresets.json runner */}
				<Show when={(snap()?.presets.length ?? 0) > 0}>
					<div class="space-y-1">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							CMake Presets ({snap()?.presets.length})
						</div>
						<For each={snap()?.presets ?? []}>
							{(p) => (
								<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-2">
									<div class="min-w-0">
										<div class="font-mono-code text-[11px] text-[var(--lw-jade)] truncate">
											[{p.kind}] {p.displayName ?? p.name}
										</div>
										<div class="text-[10px] text-[var(--lw-muted)] truncate">
											{p.generator || p.configurePreset || p.buildType || p.name}
										</div>
									</div>
									<button
										type="button"
										disabled={busy()}
										onClick={() =>
											void runPresetAction(
												p.kind === "configure"
													? "configure-preset"
													: p.kind === "build"
														? "build-preset"
														: "test-preset",
												p.name,
											)
										}
										class="px-2 py-1 rounded border border-[var(--lw-jade)]/60 text-[var(--lw-jade)] text-[10.5px] flex items-center gap-1 shrink-0"
									>
										<Play class="w-3 h-3" />
										Run
									</button>
								</div>
							)}
						</For>
					</div>
				</Show>

				{/* Detected Dependencies */}
				<div class="space-y-1.5">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						Discovered Packages ({snap()?.packages.length ?? 0})
					</div>
					<For each={snap()?.packages ?? []}>
						{(pkg) => (
							<div class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-2">
								<span class="font-mono-code text-[var(--lw-amber)] flex items-center gap-1">
									<CheckCircle2 class="w-3 h-3 text-[var(--lw-jade)]" />
									{pkg.name}
								</span>
								<span class="text-[10px] text-[var(--lw-muted)]">
									{pkg.source}
									{pkg.version ? ` v${pkg.version}` : ""}
								</span>
							</div>
						)}
					</For>

					{/* Live vcpkg / Conan search */}
					<Show when={snap()?.vcpkgPath || snap()?.conanPath}>
						<form
							onSubmit={(e) => {
								e.preventDefault();
								const q = pkgQuery().trim();
								if (!q) return;
								void runPresetAction(
									snap()?.vcpkgPath ? "vcpkg-search" : "conan-search",
									q,
								);
							}}
							class="flex gap-1 pt-1"
						>
							<input
								type="text"
								value={pkgQuery()}
								onInput={(e) => setPkgQuery(e.currentTarget.value)}
								placeholder={
									snap()?.vcpkgPath
										? "Search / install vcpkg pkg (e.g. fmt)"
										: "Search conan pkg..."
								}
								class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] font-mono-code"
							/>
							<button
								type="submit"
								disabled={busy()}
								class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
								title="Search Registry"
							>
								<Search class="w-3.5 h-3.5" />
							</button>
							<Show when={snap()?.vcpkgPath}>
								<button
									type="button"
									disabled={busy() || !pkgQuery().trim()}
									onClick={() => void runPresetAction("vcpkg-install", pkgQuery().trim())}
									class="px-2 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[10.5px]"
								>
									Install
								</button>
							</Show>
						</form>
					</Show>
				</div>

				<Show when={actionOutput()}>
					<pre class="max-h-44 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code whitespace-pre-wrap break-words">
						{actionOutput()}
					</pre>
				</Show>
			</div>
		</div>
	);
}
