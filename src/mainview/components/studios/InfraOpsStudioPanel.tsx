import { Clock, Play, Server, Terminal, Trash2 } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import { hostRpc } from "../../lib/rpcClient";

export interface InfraOpsStudioPanelProps {
	workspaceRoot: string;
	activeFile: string | null;
	onRunInTerminal: (command: string, cwd: string) => Promise<void>;
	onToast: (msg: string) => void;
}

export default function InfraOpsStudioPanel(props: InfraOpsStudioPanelProps) {
	const [tab, setTab] = createSignal<"logs" | "ssh" | "cron">("logs");

	// Logs state
	const [logPath, setLogPath] = createSignal("");
	const [levelFilter, setLevelFilter] = createSignal("ALL");
	const [logData, setLogData] = createSignal<Awaited<ReturnType<typeof hostRpc.studioLogTail>> | null>(null);

	// SSH state
	const [sshProfiles, setSshProfiles] = createSignal<Awaited<ReturnType<typeof hostRpc.studioSshList>>["profiles"]>([]);
	const [sshName, setSshName] = createSignal("Prod Linux Box");
	const [sshHost, setSshHost] = createSignal("");
	const [sshPort, setSshPort] = createSignal(22);
	const [sshUser, setSshUser] = createSignal("ubuntu");
	const [sshKey, setSshKey] = createSignal("");
	const [sshCmd, setSshCmd] = createSignal("uname -a && uptime");
	const [sshOut, setSshOut] = createSignal("");

	// Cron state
	const [cronJobs, setCronJobs] = createSignal<Awaited<ReturnType<typeof hostRpc.studioCronList>>["jobs"]>([]);
	const [cronName, setCronName] = createSignal("Nightly Build");
	const [cronExpr, setCronExpr] = createSignal("0 2 * * *");
	const [cronCmd, setCronCmd] = createSignal("bun test");
	const [cronNext, setCronNext] = createSignal<string[]>([]);

	async function loadSshAndCron() {
		if (!props.workspaceRoot) return;
		const [s, c] = await Promise.all([
			hostRpc.studioSshList({ rootPath: props.workspaceRoot }),
			hostRpc.studioCronList({ rootPath: props.workspaceRoot }),
		]);
		setSshProfiles(s.profiles);
		setCronJobs(c.jobs);
	}

	onMount(() => {
		void loadSshAndCron();
		if (props.activeFile && /\.(log|jsonl|ndjson|txt)$/i.test(props.activeFile)) {
			setLogPath(props.activeFile);
		}
	});
	createEffect(() => {
		void props.workspaceRoot;
		void loadSshAndCron();
	});

	async function tailLog() {
		const target = logPath().trim() || props.activeFile || "";
		if (!target) {
			props.onToast("Specify or open a .log / .jsonl file to tail.");
			return;
		}
		setLogPath(target);
		setLogData(await hostRpc.studioLogTail({ filePath: target, maxLines: 250, levelFilter: levelFilter() }));
	}

	async function previewCron() {
		const res = await hostRpc.studioCronPreview({ expression: cronExpr() });
		setCronNext(res.nextRuns);
	}

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="px-3 py-2 border-b border-[var(--lw-border)] flex items-center justify-between gap-2 shrink-0">
				<div class="flex items-center gap-1.5">
					<Server class="w-4 h-4 text-[var(--lw-amber)]" />
					<span class="text-xs font-semibold">SSH, Cron &amp; Log Tail Ops</span>
				</div>
			</div>

			<div class="px-2 py-1.5 border-b border-[var(--lw-border)]/70 flex gap-1 text-[10px] shrink-0">
				<For each={[["logs", "Log Tail"], ["ssh", "SSH / SFTP"], ["cron", "Cron Jobs"]] as const}>
					{([id, label]) => (
						<button
							type="button"
							onClick={() => {
								setTab(id);
								if (id === "cron") void previewCron();
							}}
							class={`px-2 py-0.5 rounded border ${
								tab() === id
									? "border-[var(--lw-jade)] bg-[var(--lw-jade)]/15 text-[var(--lw-jade)] font-semibold"
									: "border-[var(--lw-border)] text-[var(--lw-muted)]"
							}`}
						>
							{label}
						</button>
					)}
				</For>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5 text-xs">
				<Show when={tab() === "logs"}>
					<div class="space-y-2">
						<div class="flex gap-1">
							<input
								type="text"
								value={logPath()}
								onInput={(e) => setLogPath(e.currentTarget.value)}
								placeholder="Path to .log or .jsonl (defaults to active file)"
								class="flex-1 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							/>
							<select
								value={levelFilter()}
								onChange={(e) => setLevelFilter(e.currentTarget.value)}
								class="px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
							>
								<option value="ALL">ALL</option>
								<option value="ERROR">ERROR</option>
								<option value="WARN">WARN</option>
								<option value="INFO">INFO</option>
							</select>
							<button type="button" onClick={() => void tailLog()} class="px-2 py-1 rounded lw-btn-amber text-[11px]">
								Tail
							</button>
						</div>
						<Show when={logData()}>
							{(d) => (
								<div class="rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] p-2 space-y-1 max-h-96 overflow-y-auto lw-scroll font-mono-code text-[10.5px]">
									<Show when={d().error}>
										<div class="text-rose-400">{d().error}</div>
									</Show>
									<For each={d().entries}>
										{(e) => (
											<div
												class={
													e.level === "ERROR"
														? "text-rose-300"
														: e.level === "WARN"
															? "text-amber-300"
															: "text-[var(--lw-text)]"
												}
											>
												<span class="text-[var(--lw-muted)] mr-1.5">L{e.lineNo}</span>
												<span class="font-bold mr-1.5">[{e.level}]</span>
												<span>{e.message ?? e.raw}</span>
											</div>
										)}
									</For>
								</div>
							)}
						</Show>
					</div>
				</Show>

				<Show when={tab() === "ssh"}>
					<div class="space-y-2">
						<div class="grid grid-cols-2 gap-1 text-[11px]">
							<input type="text" value={sshName()} onInput={(e) => setSshName(e.currentTarget.value)} placeholder="Profile Name" class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]" />
							<input type="text" value={sshHost()} onInput={(e) => setSshHost(e.currentTarget.value)} placeholder="host / IP" class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code" />
							<input type="text" value={sshUser()} onInput={(e) => setSshUser(e.currentTarget.value)} placeholder="username" class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code" />
							<input type="number" value={sshPort()} onInput={(e) => setSshPort(Number(e.currentTarget.value) || 22)} placeholder="22" class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code" />
						</div>
						<input type="text" value={sshKey()} onInput={(e) => setSshKey(e.currentTarget.value)} placeholder="Optional IdentityFile ~/.ssh/id_ed25519" class="w-full px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code text-[11px]" />
						<div class="flex gap-1">
							<button
								type="button"
								onClick={async () => {
									if (!sshHost().trim()) return;
									const res = await hostRpc.studioSshSave({
										profile: {
											id: crypto.randomUUID(),
											workspaceRoot: props.workspaceRoot,
											name: sshName(),
											host: sshHost(),
											port: sshPort(),
											username: sshUser(),
											keyPath: sshKey(),
											remoteDir: "~",
										},
									});
									setSshProfiles(res.profiles);
									props.onToast("Saved SSH profile");
								}}
								class="px-2 py-1 rounded lw-btn-theme text-[11px]"
							>
								Save Profile
							</button>
							<button
								type="button"
								onClick={async () => {
									if (!sshHost().trim()) return;
									const r = await hostRpc.studioSshRun({
										host: sshHost(),
										port: sshPort(),
										username: sshUser(),
										keyPath: sshKey() || undefined,
										command: "ls -la",
									});
									setSshOut(r.output || `Exit ${r.exitCode}`);
								}}
								class="px-2 py-1 rounded lw-btn-theme text-[11px]"
								title="List Remote Home Directory (SFTP/SSH ls -la)"
							>
								List Remote Dir
							</button>
							<button
								type="button"
								onClick={() => {
									if (!sshHost().trim()) return;
									const keyPart = sshKey().trim() ? `-i "${sshKey().trim()}" ` : "";
									void props.onRunInTerminal(`ssh ${keyPart}-p ${sshPort()} ${sshUser()}@${sshHost()}`, props.workspaceRoot);
								}}
								class="px-2 py-1 rounded lw-btn-amber text-[11px] flex items-center gap-1"
							>
								<Terminal class="w-3 h-3" />
								Open Interactive SSH
							</button>
						</div>
						<div class="flex gap-1">
							<input type="text" value={sshCmd()} onInput={(e) => setSshCmd(e.currentTarget.value)} placeholder="Remote shell command..." class="flex-1 px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code text-[11px]" />
							<button
								type="button"
								onClick={async () => {
									if (!sshHost().trim()) return;
									const r = await hostRpc.studioSshRun({
										host: sshHost(),
										port: sshPort(),
										username: sshUser(),
										keyPath: sshKey() || undefined,
										command: sshCmd(),
									});
									setSshOut(r.output || `Exit ${r.exitCode}`);
								}}
								class="px-2 py-1 rounded lw-btn-theme text-[11px]"
							>
								Exec
							</button>
						</div>
						<Show when={sshOut()}>
							<pre class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code whitespace-pre-wrap max-h-40 overflow-auto">
								{sshOut()}
							</pre>
						</Show>
						<For each={sshProfiles()}>
							{(p) => (
								<div class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between text-[11px]">
									<button
										type="button"
										onClick={() => {
											setSshName(p.name);
											setSshHost(p.host);
											setSshPort(p.port);
											setSshUser(p.username);
											setSshKey(p.keyPath);
										}}
										class="truncate text-left hover:text-[var(--lw-jade)] font-mono-code"
									>
										{p.name} ({p.username}@{p.host}:{p.port})
									</button>
									<button
										type="button"
										onClick={async () => {
											const r = await hostRpc.studioSshDelete({ rootPath: props.workspaceRoot, id: p.id });
											setSshProfiles(r.profiles);
										}}
										class="text-[var(--lw-muted)] hover:text-rose-400"
									>
										<Trash2 class="w-3 h-3" />
									</button>
								</div>
							)}
						</For>
					</div>
				</Show>

				<Show when={tab() === "cron"}>
					<div class="space-y-2">
						<div class="grid grid-cols-2 gap-1 text-[11px]">
							<input type="text" value={cronName()} onInput={(e) => setCronName(e.currentTarget.value)} placeholder="Job Name" class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]" />
							<input type="text" value={cronExpr()} onInput={(e) => { setCronExpr(e.currentTarget.value); void previewCron(); }} placeholder="*/5 * * * *" class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code" />
						</div>
						<div class="flex gap-1">
							<input type="text" value={cronCmd()} onInput={(e) => setCronCmd(e.currentTarget.value)} placeholder="Command to execute..." class="flex-1 px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code text-[11px]" />
							<button
								type="button"
								onClick={async () => {
									const res = await hostRpc.studioCronSave({
										job: {
											id: crypto.randomUUID(),
											workspaceRoot: props.workspaceRoot,
											name: cronName(),
											expression: cronExpr(),
											command: cronCmd(),
											enabled: true,
										},
									});
									setCronJobs(res.jobs);
									void previewCron();
									props.onToast("Saved workspace cron job");
								}}
								class="px-2 py-1 rounded lw-btn-amber text-[11px]"
							>
								Save
							</button>
						</div>
						<Show when={cronNext().length > 0}>
							<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code space-y-0.5">
								<div class="text-[var(--lw-jade)] flex items-center gap-1">
									<Clock class="w-3 h-3" />
									<span>Next 5 Trigger Times ({cronExpr()})</span>
								</div>
								<For each={cronNext().slice(0, 5)}>{(t) => <div class="text-[var(--lw-muted)]">• {t}</div>}</For>
							</div>
						</Show>
						<For each={cronJobs()}>
							{(job) => (
								<div class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-1 text-[11px]">
									<div class="min-w-0 truncate">
										<span class="font-semibold text-[var(--lw-amber)] mr-1">{job.name}</span>
										<span class="font-mono-code text-[var(--lw-muted)]">{job.expression} · {job.command}</span>
									</div>
									<div class="flex items-center gap-1 shrink-0">
										<button
											type="button"
											onClick={() => void props.onRunInTerminal(job.command, props.workspaceRoot)}
											class="p-1 rounded lw-btn-theme text-[var(--lw-jade)]"
											title="Run Job Now"
										>
											<Play class="w-3 h-3" />
										</button>
										<button
											type="button"
											onClick={async () => {
												const res = await hostRpc.studioCronDelete({ rootPath: props.workspaceRoot, id: job.id });
												setCronJobs(res.jobs);
											}}
											class="text-[var(--lw-muted)] hover:text-rose-400"
										>
											<Trash2 class="w-3 h-3" />
										</button>
									</div>
								</div>
							)}
						</For>
					</div>
				</Show>
			</div>
		</div>
	);
}
