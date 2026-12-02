import { Database, Download, Play, RefreshCw, Table } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type {
	DbDataSourceItem,
	DbQueryResult,
	DbTableSchema,
} from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface DbBrowserPanelProps {
	workspaceRoot: string;
	onToast: (msg: string) => void;
}

export default function DbBrowserPanel(props: DbBrowserPanelProps) {
	const [sources, setSources] = createSignal<DbDataSourceItem[]>([]);
	const [activeSource, setActiveSource] = createSignal("");
	const [tables, setTables] = createSignal<DbTableSchema[]>([]);
	const [sql, setSql] = createSignal("SELECT * FROM sqlite_master LIMIT 25;");
	const [result, setResult] = createSignal<DbQueryResult | null>(null);
	const [busy, setBusy] = createSignal(false);

	async function loadSources() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioDbList({ rootPath: props.workspaceRoot });
		setSources(res.sources);
		if (res.sources.length > 0 && !res.sources.some((s) => s.path === activeSource())) {
			await selectSource(res.sources[0].path, res.sources[0].kind);
		}
	}

	async function selectSource(path: string, kind?: string) {
		setActiveSource(path);
		const sch = await hostRpc.studioDbSchema({ sourcePath: path });
		setTables(sch.tables);
		const defaultTable =
			kind === "csv" || kind === "tsv"
				? "csv_data"
				: sch.tables[0]?.name ?? "sqlite_master";
		const q = `SELECT * FROM "${defaultTable}" LIMIT 50;`;
		setSql(q);
		await runSql(q, path);
	}

	async function runSql(queryStr = sql(), src = activeSource()) {
		if (!src || !queryStr.trim()) return;
		setBusy(true);
		try {
			setResult(await hostRpc.studioDbQuery({ sourcePath: src, sql: queryStr }));
		} finally {
			setBusy(false);
		}
	}

	function exportResult(fmt: "csv" | "json") {
		const res = result();
		if (!res || !res.ok || res.rows.length === 0) return;
		let text = "";
		if (fmt === "json") {
			text = JSON.stringify(res.rows, null, 2);
		} else {
			const header = res.columns.join(",");
			const lines = res.rows.map((r) =>
				res.columns
					.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`)
					.join(","),
			);
			text = [header, ...lines].join("\n");
		}
		void navigator.clipboard?.writeText(text);
		props.onToast(`Copied ${res.rows.length} rows as ${fmt.toUpperCase()}`);
	}

	onMount(() => void loadSources());
	createEffect(() => {
		void props.workspaceRoot;
		void loadSources();
	});

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Database class="w-3.5 h-3.5" />
							SQLite / CSV / DuckDB Studio
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Schema Explorer · Live SQL Grid · Export
						</div>
					</div>
					<button
						type="button"
						onClick={() => void loadSources()}
						class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
						title="Scan Databases & CSVs"
					>
						<RefreshCw class="w-3.5 h-3.5" />
					</button>
				</div>

				<select
					value={activeSource()}
					onChange={(e) => {
						const p = e.currentTarget.value;
						const item = sources().find((s) => s.path === p);
						void selectSource(p, item?.kind);
					}}
					class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
				>
					<For each={sources()}>
						{(s) => (
							<option value={s.path}>
								[{s.kind.toUpperCase()}] {s.relPath}
							</option>
						)}
					</For>
				</select>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5">
				<Show when={tables().length > 0}>
					<div class="flex flex-wrap gap-1">
						<For each={tables()}>
							{(t) => (
								<button
									type="button"
									onClick={() => {
										const tName = t.kind === "csv" ? "csv_data" : t.name;
										const q = `SELECT * FROM "${tName}" LIMIT 50;`;
										setSql(q);
										void runSql(q);
									}}
									class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code flex items-center gap-1"
								>
									<Table class="w-3 h-3 text-[var(--lw-jade)]" />
									<span>{t.name}</span>
									<Show when={t.rowCount !== undefined}>
										<span class="text-[var(--lw-muted)]">({t.rowCount})</span>
									</Show>
								</button>
							)}
						</For>
					</div>
				</Show>

				<form
					onSubmit={(e) => {
						e.preventDefault();
						void runSql();
					}}
					class="space-y-1"
				>
					<textarea
						rows={3}
						value={sql()}
						onInput={(e) => setSql(e.currentTarget.value)}
						onKeyDown={(e) => {
							if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
								e.preventDefault();
								void runSql();
							}
						}}
						placeholder="SQL query (Ctrl+Enter to run)..."
						class="w-full p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
					/>
					<div class="flex flex-wrap items-center justify-between gap-1">
						<button
							type="submit"
							disabled={busy() || !activeSource()}
							class="px-2.5 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px] flex items-center gap-1"
						>
							<Play class="w-3 h-3" />
							Run SQL
						</button>
						<Show when={result()?.ok && (result()?.rows.length ?? 0) > 0}>
							<div class="flex gap-1">
								<button
									type="button"
									onClick={() => exportResult("csv")}
									class="px-2 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[10px] flex items-center gap-1"
								>
									<Download class="w-2.5 h-2.5" />
									Copy CSV
								</button>
								<button
									type="button"
									onClick={() => exportResult("json")}
									class="px-2 py-0.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[10px] flex items-center gap-1"
								>
									<Download class="w-2.5 h-2.5" />
									Copy JSON
								</button>
							</div>
						</Show>
					</div>
				</form>

				<Show when={result()}>
					{(res) => (
						<div class="space-y-1.5">
							<div class="flex items-center justify-between text-[10.5px] font-mono-code">
								<span class={res().ok ? "text-[var(--lw-jade)]" : "text-rose-400"}>
									{res().ok
										? `${res().rowCount} row(s) (${res().elapsedMs}ms)`
										: res().error}
								</span>
							</div>
							<Show when={res().ok && res().columns.length > 0}>
								<div class="max-h-64 overflow-auto lw-scroll rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
									<table class="w-full text-left border-collapse font-mono-code text-[10px]">
										<thead class="sticky top-0 bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]">
											<tr>
												<For each={res().columns}>
													{(col) => (
														<th class="px-2 py-1 border-b border-r border-[var(--lw-border)] whitespace-nowrap">
															{col}
														</th>
													)}
												</For>
											</tr>
										</thead>
										<tbody>
											<For each={res().rows.slice(0, 120)}>
												{(row) => (
													<tr class="hover:bg-white/5">
														<For each={res().columns}>
															{(col) => (
																<td class="px-2 py-1 border-b border-r border-[var(--lw-border)]/50 max-w-[160px] truncate">
																	{String(row[col] ?? "NULL")}
																</td>
															)}
														</For>
													</tr>
												)}
											</For>
										</tbody>
									</table>
								</div>
							</Show>
						</div>
					)}
				</Show>
			</div>
		</div>
	);
}
