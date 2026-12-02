import { Container, Play, RefreshCw, Square, Terminal } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type { DockerWorkbenchSnapshot } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface DockerWorkbenchPanelProps {
	workspaceRoot: string;
	onRunInTerminal: (command: string, cwd: string) => Promise<void>;
	onToast: (msg: string) => void;
}

export default function DockerWorkbenchPanel(props: DockerWorkbenchPanelProps) {
	const [snap, setSnap] = createSignal<DockerWorkbenchSnapshot | null>(null);
	const [logsOut, setLogsOut] = createSignal("");
	const [busy, setBusy] = createSignal(false);

	async function refresh() {
		if (!props.workspaceRoot) return;
		setSnap(await hostRpc.studioDockerSnapshot({ rootPath: props.workspaceRoot }));
	}

	onMount(() => void refresh());
	createEffect(() => {
		void props.workspaceRoot;
		void refresh();
	});

	async function runAction(args: string[], toastMsg?: string) {
		setBusy(true);
		try {
			const res = await hostRpc.studioDockerAction({
				rootPath: props.workspaceRoot,
				args,
			});
			setLogsOut(res.output);
			props.onToast(res.ok && toastMsg ? toastMsg : res.output.split("\n")[0]);
			await refresh();
		} finally {
			setBusy(false);
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Container class="w-3.5 h-3.5" />
							Docker &amp; Container Studio
						</div>
						<div class="text-[11px] font-mono-code text-[var(--lw-muted)]">
							{snap()?.dockerPath
								? snap()?.daemonRunning
									? "Daemon Running"
									: "Daemon Stopped"
								: "Docker Not Found"}
						</div>
					</div>
					<button
						type="button"
						onClick={() => void refresh()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Refresh Containers"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>

				<Show when={(snap()?.composeFiles.length ?? 0) > 0 && snap()?.daemonRunning}>
					<div class="flex gap-1">
						<button
							type="button"
							disabled={busy()}
							onClick={() => void runAction(["compose", "up", "-d"], "Compose started")}
							class="flex-1 py-1 px-2 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px]"
						>
							Compose Up -d
						</button>
						<button
							type="button"
							disabled={busy()}
							onClick={() => void runAction(["compose", "down"], "Compose stopped")}
							class="py-1 px-2 rounded border border-rose-500/40 text-rose-400 text-[11px]"
						>
							Down
						</button>
					</div>
				</Show>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5">
				<Show when={!snap()?.daemonRunning}>
					<div class="p-2.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] text-[var(--lw-muted)] space-y-1">
						<div class="font-semibold text-[var(--lw-amber)]">
							{snap()?.dockerPath ? "Docker Daemon Unavailable" : "Docker / Podman CLI Not Found"}
						</div>
						<p>{snap()?.error || "Start Docker Desktop or install Podman to inspect containers & images."}</p>
					</div>
				</Show>

				<Show when={(snap()?.dockerfiles.length ?? 0) > 0}>
					<div class="text-[10.5px] font-mono-code text-[var(--lw-jade)]">
						Workspace Dockerfiles: {snap()?.dockerfiles.join(", ")}
					</div>
				</Show>

				<div class="space-y-1.5">
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
						Containers ({snap()?.containers.length ?? 0})
					</div>
					<For each={snap()?.containers ?? []}>
						{(c) => (
							<div class="p-2 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] space-y-1">
								<div class="flex items-start justify-between gap-2">
									<div class="min-w-0">
										<div class="font-mono-code text-[11px] text-[var(--lw-amber)] truncate">
											{c.name}
										</div>
										<div class="text-[10px] font-mono-code text-[var(--lw-muted)] truncate">
											{c.image} · {c.status}
										</div>
									</div>
									<div class="flex items-center gap-1 shrink-0">
										<Show
											when={c.state === "running"}
											fallback={
												<button
													type="button"
													disabled={busy()}
													onClick={() => void runAction(["start", c.id], `Started ${c.name}`)}
													class="p-1 rounded border border-[var(--lw-jade)]/60 text-[var(--lw-jade)]"
													title="Start Container"
												>
													<Play class="w-3 h-3" />
												</button>
											}
										>
											<button
												type="button"
												onClick={() =>
													void props.onRunInTerminal(
														`docker exec -it ${c.id} sh`,
														props.workspaceRoot,
													)
												}
												class="p-1 rounded border border-[var(--lw-border)] text-[var(--lw-jade)]"
												title="Shell in ConPTY"
											>
												<Terminal class="w-3 h-3" />
											</button>
											<button
												type="button"
												disabled={busy()}
												onClick={() => void runAction(["stop", c.id], `Stopped ${c.name}`)}
												class="p-1 rounded border border-rose-500/40 text-rose-400"
												title="Stop Container"
											>
												<Square class="w-3 h-3" />
											</button>
										</Show>
										<button
											type="button"
											onClick={() => void runAction(["logs", "--tail", "60", c.id])}
											class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] text-[10px]"
										>
											Logs
										</button>
									</div>
								</div>
							</div>
						)}
					</For>
				</div>

				<Show when={(snap()?.images.length ?? 0) > 0}>
					<div class="space-y-1">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Images ({snap()?.images.length})
						</div>
						<For each={snap()?.images ?? []}>
							{(img) => (
								<div class="px-2 py-1 rounded bg-[var(--lw-bg-void)] flex items-center justify-between font-mono-code text-[10px]">
									<span class="truncate text-[var(--lw-jade)]">
										{img.repository}:{img.tag}
									</span>
									<span class="text-[var(--lw-muted)] shrink-0 ml-2">{img.size}</span>
								</div>
							)}
						</For>
					</div>
				</Show>

				<Show when={logsOut()}>
					<pre class="max-h-44 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10px] font-mono-code whitespace-pre-wrap break-words">
						{logsOut()}
					</pre>
				</Show>
			</div>
		</div>
	);
}
