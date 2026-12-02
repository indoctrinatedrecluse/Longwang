import { AlertTriangle, Eye, EyeOff, Plus, RefreshCw, Save, ShieldCheck, Trash2 } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type { EnvFileSnapshot } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface EnvSecretsPanelProps {
	workspaceRoot: string;
	onToast: (msg: string) => void;
}

export default function EnvSecretsPanel(props: EnvSecretsPanelProps) {
	const [files, setFiles] = createSignal<EnvFileSnapshot[]>([]);
	const [selectedPath, setSelectedPath] = createSignal("");
	const [editRows, setEditRows] = createSignal<Array<{ key: string; value: string }>>([]);
	const [reveal, setReveal] = createSignal(false);

	async function loadEnvFiles() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioEnvList({ rootPath: props.workspaceRoot });
		setFiles(res.files);
		const target =
			res.files.find((f) => f.filePath === selectedPath()) ?? res.files[0];
		if (target) {
			setSelectedPath(target.filePath);
			setEditRows(target.vars.map((v) => ({ key: v.key, value: v.value })));
		} else {
			setSelectedPath("");
			setEditRows([]);
		}
	}

	onMount(() => void loadEnvFiles());
	createEffect(() => {
		void props.workspaceRoot;
		void loadEnvFiles();
	});

	const currentSnapshot = () =>
		files().find((f) => f.filePath === selectedPath()) ?? null;

	async function handleSave() {
		if (!selectedPath()) return;
		const res = await hostRpc.studioEnvSave({
			filePath: selectedPath(),
			vars: editRows(),
		});
		if (res.ok) {
			props.onToast(`Saved ${currentSnapshot()?.relPath}`);
			await loadEnvFiles();
		} else {
			props.onToast(res.error ?? "Save failed");
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<ShieldCheck class="w-3.5 h-3.5" />
							Workspace .env Studio ({files().length})
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Secret Masking · .env.example Diff · Key Editor
						</div>
					</div>
					<div class="flex gap-1">
						<button
							type="button"
							onClick={() => setReveal((v) => !v)}
							class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)]"
							title={reveal() ? "Mask values" : "Reveal values"}
						>
							{reveal() ? <EyeOff class="w-3.5 h-3.5" /> : <Eye class="w-3.5 h-3.5" />}
						</button>
						<button
							type="button"
							onClick={() => void loadEnvFiles()}
							class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
							title="Rescan .env files"
						>
							<RefreshCw class="w-3.5 h-3.5" />
						</button>
					</div>
				</div>

				<Show when={files().length > 0}>
					<select
						value={selectedPath()}
						onChange={(e) => {
							const p = e.currentTarget.value;
							setSelectedPath(p);
							const snap = files().find((f) => f.filePath === p);
							setEditRows(snap ? snap.vars.map((v) => ({ key: v.key, value: v.value })) : []);
						}}
						class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
					>
						<For each={files()}>
							{(f) => <option value={f.filePath}>{f.relPath}</option>}
						</For>
					</select>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5">
				<Show
					when={currentSnapshot()}
					fallback={
						<div class="p-3 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] text-[var(--lw-muted)] space-y-2">
							<p>No <code>.env*</code> files detected in this workspace.</p>
							<button
								type="button"
								onClick={() =>
									void hostRpc
										.studioEnvSave({
											filePath: `${props.workspaceRoot}\\.env`,
											vars: [{ key: "LONGWANG_ENV", value: "development" }],
										})
										.then(() => loadEnvFiles())
								}
								class="px-2.5 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold"
							>
								Create .env
							</button>
						</div>
					}
				>
					{(snap) => (
						<>
							<Show when={snap().missingFromExample.length > 0}>
								<div class="p-2 rounded border border-[var(--lw-amber)]/50 bg-[color-mix(in_srgb,var(--lw-amber)_10%,var(--lw-bg-void))] text-[10.5px] space-y-1">
									<div class="flex items-center gap-1 font-semibold text-[var(--lw-amber)]">
										<AlertTriangle class="w-3.5 h-3.5" />
										<span>Missing vs .env.example:</span>
									</div>
									<div class="font-mono-code break-all">
										{snap().missingFromExample.join(", ")}
									</div>
								</div>
							</Show>

							<Show when={snap().duplicateKeys.length > 0}>
								<div class="p-2 rounded border border-rose-500/40 bg-rose-500/10 text-[10.5px] text-rose-300 font-mono-code">
									Duplicate keys: {snap().duplicateKeys.join(", ")}
								</div>
							</Show>

							<div class="space-y-1.5">
								<For each={editRows()}>
									{(row, idx) => (
										<div class="flex items-center gap-1">
											<input
												type="text"
												value={row.key}
												onInput={(e) => {
													const val = e.currentTarget.value;
													setEditRows((p) =>
														p.map((r, i) => (i === idx() ? { ...r, key: val } : r)),
													);
												}}
												class="w-2/5 px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px] text-[var(--lw-amber)]"
											/>
											<input
												type={reveal() ? "text" : "password"}
												value={row.value}
												onInput={(e) => {
													const val = e.currentTarget.value;
													setEditRows((p) =>
														p.map((r, i) => (i === idx() ? { ...r, value: val } : r)),
													);
												}}
												class="flex-1 min-w-0 px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px]"
											/>
											<button
												type="button"
												onClick={() =>
													setEditRows((p) => p.filter((_, i) => i !== idx()))
												}
												class="p-1 text-[var(--lw-muted)] hover:text-rose-400"
											>
												<Trash2 class="w-3 h-3" />
											</button>
										</div>
									)}
								</For>
							</div>

							<div class="flex gap-1.5 pt-1">
								<button
									type="button"
									onClick={() =>
										setEditRows((p) => [...p, { key: "NEW_VAR", value: "" }])
									}
									class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] flex items-center gap-1 text-[11px]"
								>
									<Plus class="w-3 h-3" />
									Add Key
								</button>
								<button
									type="button"
									onClick={() => void handleSave()}
									class="flex-1 py-1 px-2 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center justify-center gap-1 text-[11px]"
								>
									<Save class="w-3 h-3" />
									Save {snap().relPath}
								</button>
							</div>
						</>
					)}
				</Show>
			</div>
		</div>
	);
}
