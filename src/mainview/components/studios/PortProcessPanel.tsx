import { Cpu, Network, RefreshCw, Skull } from "lucide-solid";
import { For, Show, createSignal, onMount } from "solid-js";
import type { SystemTelemetrySnapshot } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface PortProcessPanelProps {
	onToast: (msg: string) => void;
}

export default function PortProcessPanel(props: PortProcessPanelProps) {
	const [snap, setSnap] = createSignal<SystemTelemetrySnapshot | null>(null);
	const [tab, setTab] = createSignal<"ports" | "procs">("ports");
	const [filter, setFilter] = createSignal("");
	const [loading, setLoading] = createSignal(false);

	async function refresh() {
		setLoading(true);
		try {
			setSnap(await hostRpc.studioSysTelemetry());
		} finally {
			setLoading(false);
		}
	}

	onMount(() => void refresh());

	async function handleKill(pid: number, name: string) {
		const res = await hostRpc.studioSysKillPid({ pid });
		props.onToast(res.ok ? `Terminated ${name} (PID ${pid})` : (res.error ?? "Kill failed"));
		await refresh();
	}

	const q = () => filter().trim().toLowerCase();

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Cpu class="w-3.5 h-3.5" />
							Local Ports &amp; Process Monitor
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Listening Sockets · Top Memory/CPU PIDs
						</div>
					</div>
					<button
						type="button"
						onClick={() => void refresh()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Refresh System Telemetry"
					>
						<RefreshCw class={`w-3.5 h-3.5 ${loading() ? "animate-spin" : ""}`} />
					</button>
				</div>

				<div class="grid grid-cols-2 gap-1 bg-[var(--lw-bg-void)] p-0.5 rounded border border-[var(--lw-border)] text-[10.5px]">
					<button
						type="button"
						onClick={() => setTab("ports")}
						class={`py-1 rounded font-medium ${tab() === "ports" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						TCP Ports ({snap()?.ports.length ?? 0})
					</button>
					<button
						type="button"
						onClick={() => setTab("procs")}
						class={`py-1 rounded font-medium ${tab() === "procs" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						Processes ({snap()?.processes.length ?? 0})
					</button>
				</div>

				<input
					type="search"
					value={filter()}
					onInput={(e) => setFilter(e.currentTarget.value)}
					placeholder="Filter port, PID, or process..."
					class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
				/>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-1.5">
				<Show when={tab() === "ports"}>
					<For
						each={(snap()?.ports ?? []).filter(
							(p) =>
								!q() ||
								String(p.localPort).includes(q()) ||
								p.processName.toLowerCase().includes(q()) ||
								String(p.pid).includes(q()),
						)}
					>
						{(p) => (
							<div class="px-2 py-1.5 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] flex items-center justify-between gap-2 font-mono-code text-[10.5px]">
								<div class="min-w-0">
									<div class="flex items-center gap-1.5">
										<Network class="w-3 h-3 text-[var(--lw-jade)] shrink-0" />
										<span class="text-[var(--lw-jade)] font-semibold">:{p.localPort}</span>
										<span class="truncate text-[var(--lw-text)]">{p.processName}</span>
									</div>
									<div class="text-[10px] text-[var(--lw-muted)]">
										{p.localAddress} · PID {p.pid}
									</div>
								</div>
								<button
									type="button"
									onClick={() => void handleKill(p.pid, p.processName)}
									class="p-1 rounded border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 shrink-0"
									title={`Kill PID ${p.pid}`}
								>
									<Skull class="w-3 h-3" />
								</button>
							</div>
						)}
					</For>
				</Show>

				<Show when={tab() === "procs"}>
					<For
						each={(snap()?.processes ?? []).filter(
							(pr) =>
								!q() ||
								pr.name.toLowerCase().includes(q()) ||
								String(pr.pid).includes(q()),
						)}
					>
						{(pr) => (
							<div class="px-2 py-1.5 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] flex items-center justify-between gap-2 font-mono-code text-[10.5px]">
								<div class="min-w-0">
									<div class="truncate text-[var(--lw-amber)] font-medium">{pr.name}</div>
									<div class="text-[10px] text-[var(--lw-muted)]">
										PID {pr.pid} · {pr.memoryMb} MB · CPU {pr.cpuSeconds}s
									</div>
								</div>
								<button
									type="button"
									onClick={() => void handleKill(pr.pid, pr.name)}
									class="p-1 rounded border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 shrink-0"
									title={`Kill PID ${pr.pid}`}
								>
									<Skull class="w-3 h-3" />
								</button>
							</div>
						)}
					</For>
				</Show>
			</div>
		</div>
	);
}
