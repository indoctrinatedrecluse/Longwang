import {
	Blocks,
	Cpu,
	Lock,
	LockOpen,
	Play,
	Plus,
	RefreshCw,
	Scale,
	TerminalSquare,
} from "lucide-solid";
import { For, Show, createMemo, createSignal } from "solid-js";
import type {
	ConflictResolutionStrategy,
	ExtensionCategory,
	ExtensionLogEntry,
	ExtensionResolutionSummary,
	LicenseTier,
	LongwangExtensionRecord,
} from "../../shared/extensionTypes";

export interface ExtensionsPanelProps {
	extensions: LongwangExtensionRecord[];
	logs: ExtensionLogEntry[];
	userExtDir: string;
	resolution: ExtensionResolutionSummary;
	isPaidLicensed?: boolean;
	onOpenLicenseModal?: () => void;
	onToggle: (id: string, enabled: boolean) => Promise<void>;
	onSetStrategy: (strategy: ConflictResolutionStrategy) => Promise<void>;
	onPinConflictWinner: (conflictKey: string, winnerId: string | null) => Promise<void>;
	onSetLicense: (
		id: string,
		entitled: boolean,
		tier?: LicenseTier,
	) => Promise<void>;
	onRun: (id: string) => Promise<{ ok: boolean; output: string }>;
	onCreateSample: (name: string) => Promise<void>;
	onRescan: () => Promise<void>;
}

export default function ExtensionsPanel(props: ExtensionsPanelProps) {
	const [packName, setPackName] = createSignal("");
	const [runOutput, setRunOutput] = createSignal<string | null>(null);
	const [showLogs, setShowLogs] = createSignal(true);
	const [categoryFilter, setCategoryFilter] = createSignal<
		"all" | ExtensionCategory
	>("all");

	const filteredExtensions = createMemo(() => {
		const f = categoryFilter();
		if (f === "all") return props.extensions;
		return props.extensions.filter((e) => (e.category ?? "tooling") === f);
	});

	async function handleCreatePack(e: Event) {
		e.preventDefault();
		const name = packName().trim() || "Dragon Custom Pack";
		await props.onCreateSample(name);
		setPackName("");
	}

	async function handleRun(id: string) {
		const res = await props.onRun(id);
		setRunOutput(res.output || (res.ok ? "Executed." : "Failed."));
	}

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2">
				<div class="flex items-center justify-between">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
							Extension Manager
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							.lwext Packs & Native .dll Plugins
						</div>
					</div>
					<button
						type="button"
						title="Rescan Extensions"
						onClick={() => void props.onRescan()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>

				<form onSubmit={handleCreatePack} class="flex gap-1.5">
					<input
						type="text"
						value={packName()}
						onInput={(e) => setPackName(e.currentTarget.value)}
						placeholder="New .lwext pack name..."
						aria-label="New .lwext extension pack name"
						class="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
					/>
					<button
						type="submit"
						class="px-2 py-1 text-xs rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-1 shrink-0"
					>
						<Plus class="w-3 h-3" />
						.lwext
					</button>
				</form>
				<Show when={props.userExtDir}>
					<div
						class="text-[10px] font-mono-code text-[var(--lw-muted)] truncate"
						title={props.userExtDir}
					>
						Dir: {props.userExtDir}
					</div>
				</Show>

				{/* Conflict Resolution Strategy & Summary */}
				<div class="pt-1 border-t border-[var(--lw-border)]/70 space-y-1.5">
					<div class="flex items-center justify-between gap-2">
						<span class="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--lw-jade)]">
							<Scale class="w-3 h-3" />
							Conflict Engine
						</span>
						<Show when={props.onOpenLicenseModal}>
							<button
								type="button"
								onClick={props.onOpenLicenseModal}
								class={`px-2 py-0.5 text-[10px] rounded border font-semibold ${
									props.isPaidLicensed
										? "border-[var(--lw-jade)]/45 text-[var(--lw-jade)]"
										: "border-[var(--lw-amber)] bg-[var(--lw-amber)]/15 text-[var(--lw-amber)]"
								}`}
								title="Manage Longwang License & Paid Extension Gate"
							>
								{props.isPaidLicensed ? "Paid Active" : "Trial Mode · Unlock Studios"}
							</button>
						</Show>
						<select
							aria-label="Extension conflict resolution strategy"
							value={props.resolution.strategy}
							onChange={(e) =>
								void props.onSetStrategy(
									e.currentTarget.value as ConflictResolutionStrategy,
								)
							}
							class="px-1.5 py-0.5 text-[10.5px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
						>
							<option value="user-first">User Packs First</option>
							<option value="native-first">Native .dll First</option>
							<option value="builtin-first">Built-in First</option>
						</select>
					</div>
					<div class="flex items-center justify-between text-[10px] font-mono-code text-[var(--lw-muted)]">
						<span>
							{props.resolution.resolvedLanguages.length} langs ·{" "}
							{props.resolution.resolvedUiSlots.length} ui ·{" "}
							{props.resolution.resolvedSnippets.length} snips
						</span>
						<span
							class={
								props.resolution.conflicts.length > 0
									? "text-[var(--lw-amber)] font-semibold"
									: "text-[var(--lw-jade)]"
							}
						>
							{props.resolution.conflicts.length} conflicts
						</span>
					</div>

					{/* Category Filter Pills */}
					<div class="flex flex-wrap gap-1 pt-1">
						{(
							[
								["all", "All"],
								["language", "Languages"],
								["ui-editor", "Editor UI"],
								["ui-ide", "C++ IDE UI"],
								["tooling", "Core"],
							] as const
						).map(([key, label]) => (
							<button
								type="button"
								onClick={() => setCategoryFilter(key)}
								class={`px-2 py-0.5 text-[10px] rounded border transition-colors ${
									categoryFilter() === key
										? "border-[var(--lw-jade)] bg-[color-mix(in_srgb,var(--lw-jade)_18%,transparent)] text-[var(--lw-jade)] font-semibold"
										: "border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
								}`}
							>
								{label}
							</button>
						))}
					</div>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2 space-y-2">
				<Show when={props.resolution.conflicts.length > 0}>
					<div class="p-2 rounded-lg border border-[var(--lw-amber)]/45 bg-[color-mix(in_srgb,var(--lw-amber)_8%,var(--lw-bg-void))] space-y-2">
						<div class="text-[10px] uppercase tracking-wider font-semibold text-[var(--lw-amber)]">
							Resolved Extension Overlaps ({props.resolution.conflicts.length})
						</div>
						<For each={props.resolution.conflicts}>
							{(conflict) => (
								<div class="p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] space-y-1 text-[10px]">
									<div class="flex items-center justify-between gap-1 font-mono-code">
										<span class="text-[var(--lw-text)] truncate" title={conflict.key}>
											{conflict.key}
										</span>
										<Show when={conflict.resolutionMode === "user-pin"}>
											<button
												type="button"
												onClick={() =>
													void props.onPinConflictWinner(conflict.key, null)
												}
												class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] text-[9px] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
											>
												Reset Pin
											</button>
										</Show>
									</div>
									<div class="text-[9.5px] text-[var(--lw-muted)] leading-tight">
										{conflict.reason}
									</div>
									<div class="flex flex-wrap gap-1 pt-0.5">
										<For each={conflict.contenders}>
											{(contender) => {
												const isWinner = contender.extensionId === conflict.winnerId;
												return (
													<button
														type="button"
														onClick={() =>
															void props.onPinConflictWinner(
																conflict.key,
																contender.extensionId,
															)
														}
														class={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono-code transition-colors ${
															isWinner
																? "border-[var(--lw-jade)] bg-[color-mix(in_srgb,var(--lw-jade)_18%,transparent)] text-[var(--lw-jade)] font-semibold"
																: "border-[var(--lw-border)] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
														}`}
														title={`Pin ${contender.extensionName} as winner for ${conflict.key}`}
													>
														{isWinner ? "✓ " : ""}
														{contender.extensionName} ({contender.kind})
													</button>
												);
											}}
										</For>
									</div>
								</div>
							)}
						</For>
					</div>
				</Show>

				<For each={filteredExtensions()}>
					{(ext) => {
						const runnable =
							ext.kind === "native-dll" ||
							(ext.contributions?.commands?.some((c) => Boolean(c.wrenScript)) ?? false);
						return (
							<div
								class={`p-2.5 rounded-lg border space-y-1.5 ${
									ext.status === "license-locked"
										? "border-[var(--lw-amber)]/50 bg-[color-mix(in_srgb,var(--lw-amber)_6%,var(--lw-bg-void))]"
										: "border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
								}`}
							>
								<div class="flex items-start justify-between gap-2">
									<div class="min-w-0">
										<div class="flex items-center gap-1.5">
											<Show
												when={ext.kind === "native-dll"}
												fallback={<Blocks class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />}
											>
												<Cpu class="w-3.5 h-3.5 text-[var(--lw-amber)] shrink-0" />
											</Show>
											<span class="text-xs font-semibold truncate">{ext.name}</span>
										</div>
										<div class="text-[10px] font-mono-code text-[var(--lw-muted)] flex items-center gap-1.5 flex-wrap">
											<span>
												{ext.category ?? ext.kind} · v{ext.version} · p{ext.priority}
											</span>
											<span
												class={
													ext.status === "license-locked"
														? "text-[var(--lw-amber)] font-semibold"
														: ext.status === "active"
															? "text-[var(--lw-jade)]"
															: "text-[var(--lw-muted)]"
												}
											>
												[{ext.status}]
											</span>
										</div>
									</div>

									<div class="flex items-center gap-1.5 shrink-0">
										<Show when={ext.license}>
											{(lic) => (
												<button
													type="button"
													title={
														lic().entitled
															? `Tier: ${lic().tier} (Entitled — click to simulate license lock)`
															: `Locked (${lic().tier}) — click to activate license`
													}
													onClick={() =>
														void props.onSetLicense(
															ext.id,
															!lic().entitled,
															lic().tier,
														)
													}
													class={`px-1.5 py-0.5 text-[9.5px] font-mono-code rounded border flex items-center gap-1 ${
														lic().entitled
															? "border-[var(--lw-jade)]/45 text-[var(--lw-jade)]"
															: "border-[var(--lw-amber)] bg-[var(--lw-amber)]/20 text-[var(--lw-amber)] font-semibold"
													}`}
												>
													<Show
														when={lic().entitled}
														fallback={<Lock class="w-2.5 h-2.5" />}
													>
														<LockOpen class="w-2.5 h-2.5" />
													</Show>
													{lic().tier.toUpperCase()}
												</button>
											)}
										</Show>
										<input
											type="checkbox"
											checked={ext.enabled}
											disabled={ext.status === "error"}
											aria-label={`Toggle ${ext.name}`}
											onChange={(e) =>
												void props.onToggle(ext.id, e.currentTarget.checked)
											}
											class="cursor-pointer"
										/>
									</div>
								</div>

								<p class="text-[11px] text-[var(--lw-muted)] leading-snug">
									{ext.description}
								</p>

								<Show when={ext.error}>
									<div class="text-[10px] font-mono-code text-rose-400">
										{ext.error}
									</div>
								</Show>

								<div class="flex items-center justify-between gap-2 pt-0.5">
									<div class="flex flex-wrap gap-1">
										<For each={ext.capabilities.slice(0, 3)}>
											{(cap) => (
												<span class="px-1.5 py-0.5 text-[9px] font-mono-code rounded border border-[var(--lw-border)] text-[var(--lw-muted)]">
													{cap}
												</span>
											)}
										</For>
									</div>
									<Show when={runnable && ext.enabled}>
										<button
											type="button"
											onClick={() => void handleRun(ext.id)}
											class="px-2 py-0.5 text-[11px] rounded bg-[color-mix(in_srgb,var(--lw-amber)_16%,transparent)] border border-[color-mix(in_srgb,var(--lw-amber)_40%,transparent)] text-[var(--lw-amber)] flex items-center gap-1 shrink-0"
										>
											<Play class="w-2.5 h-2.5" />
											Run
										</button>
									</Show>
								</div>
							</div>
						);
					}}
				</For>

				<Show when={runOutput()}>
					{(out) => (
						<pre class="p-2 rounded border border-[var(--lw-jade)]/40 bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code whitespace-pre-wrap text-[var(--lw-jade)]">
							{out()}
						</pre>
					)}
				</Show>
			</div>

			{/* Extension Activity Log */}
			<div class="border-t border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
				<button
					type="button"
					onClick={() => setShowLogs((v) => !v)}
					class="w-full px-3 py-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold hover:text-[var(--lw-text)]"
				>
					<span class="flex items-center gap-1.5">
						<TerminalSquare class="w-3 h-3 text-[var(--lw-jade)]" />
						Extension Log ({props.logs.length})
					</span>
					<span>{showLogs() ? "Hide" : "Show"}</span>
				</button>
				<Show when={showLogs()}>
					<div class="max-h-32 overflow-y-auto lw-scroll px-2.5 pb-2 space-y-1 text-[10px] font-mono-code">
						<For each={props.logs.slice(0, 25)}>
							{(entry) => (
								<div class="flex items-start gap-1.5 leading-tight">
									<span
										class={
											entry.level === "error"
												? "text-rose-400"
												: "text-[var(--lw-jade)]"
										}
									>
										[{entry.level}]
									</span>
									<span class="text-[var(--lw-muted)] shrink-0">
										{entry.extensionId}:
									</span>
									<span class="text-[var(--lw-text)] break-words">
										{entry.message}
									</span>
								</div>
							)}
						</For>
					</div>
				</Show>
			</div>
		</div>
	);
}
