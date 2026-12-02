import { Code2, Plus, RefreshCw, Trash2 } from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type { UserSnippetItem } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface SnippetVaultPanelProps {
	workspaceRoot: string;
	activeText: string;
	onInsertCode: (code: string) => void;
	onToast: (msg: string) => void;
}

export default function SnippetVaultPanel(props: SnippetVaultPanelProps) {
	const [items, setItems] = createSignal<UserSnippetItem[]>([]);
	const [filter, setFilter] = createSignal("");
	const [adding, setAdding] = createSignal(false);
	const [label, setLabel] = createSignal("");
	const [language, setLanguage] = createSignal("cpp");
	const [prefix, setPrefix] = createSignal("");
	const [body, setBody] = createSignal("");

	async function refresh() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioSnippetsList({ rootPath: props.workspaceRoot });
		setItems(res.items);
	}

	onMount(() => void refresh());
	createEffect(() => {
		void props.workspaceRoot;
		void refresh();
	});

	async function handleSave(e: Event) {
		e.preventDefault();
		if (!props.workspaceRoot || !label().trim() || !body().trim()) return;
		const res = await hostRpc.studioSnippetSave({
			item: {
				id: crypto.randomUUID(),
				workspaceRoot: props.workspaceRoot,
				label: label().trim(),
				language: language().trim() || "text",
				prefix: prefix().trim() || label().trim().toLowerCase().replace(/\s+/g, "-"),
				body: body(),
				description: "Custom workspace snippet",
				updatedAt: Date.now(),
			},
		});
		setItems(res.items);
		setLabel("");
		setPrefix("");
		setBody("");
		setAdding(false);
		props.onToast("Saved custom snippet");
	}

	const filtered = () => {
		const q = filter().trim().toLowerCase();
		if (!q) return items();
		return items().filter(
			(s) =>
				s.label.toLowerCase().includes(q) ||
				s.language.toLowerCase().includes(q) ||
				s.prefix.toLowerCase().includes(q),
		);
	};

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between gap-2">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Code2 class="w-3.5 h-3.5" />
							Custom Snippet Vault ({items().length})
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							SQLite Template Library · Instant Insert
						</div>
					</div>
					<div class="flex gap-1">
						<button
							type="button"
							onClick={() => setAdding((v) => !v)}
							class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)]"
							title="New Snippet"
						>
							<Plus class="w-3.5 h-3.5" />
						</button>
						<button
							type="button"
							onClick={() => void refresh()}
							class="p-1.5 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)]"
							title="Refresh"
						>
							<RefreshCw class="w-3.5 h-3.5" />
						</button>
					</div>
				</div>

				<Show when={adding()}>
					<form
						onSubmit={handleSave}
						class="p-2 rounded border border-[var(--lw-border-accent)] bg-[var(--lw-bg-void)] space-y-1.5"
					>
						<div class="grid grid-cols-2 gap-1">
							<input
								type="text"
								value={label()}
								onInput={(e) => setLabel(e.currentTarget.value)}
								placeholder="Snippet name..."
								class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[11px]"
							/>
							<input
								type="text"
								value={language()}
								onInput={(e) => setLanguage(e.currentTarget.value)}
								placeholder="Lang (cpp, ts, py)"
								class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] font-mono-code text-[11px]"
							/>
						</div>
						<textarea
							rows={4}
							value={body()}
							onInput={(e) => setBody(e.currentTarget.value)}
							placeholder="Snippet body..."
							class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] font-mono-code text-[11px]"
						/>
						<div class="flex gap-1">
							<button
								type="button"
								onClick={() => setBody(props.activeText.slice(0, 2000))}
								class="px-2 py-1 rounded border border-[var(--lw-border)] text-[10.5px]"
							>
								From Buffer
							</button>
							<button
								type="submit"
								class="flex-1 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[11px]"
							>
								Save Snippet
							</button>
						</div>
					</form>
				</Show>

				<input
					type="search"
					value={filter()}
					onInput={(e) => setFilter(e.currentTarget.value)}
					placeholder="Search snippets by name or language..."
					class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
				/>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-1.5">
				<For each={filtered()}>
					{(snip) => (
						<div class="p-2 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] space-y-1">
							<div class="flex items-center justify-between gap-2">
								<div class="min-w-0">
									<div class="font-medium truncate">{snip.label}</div>
									<div class="text-[10px] font-mono-code text-[var(--lw-amber)]">
										{snip.language} · {snip.prefix}
									</div>
								</div>
								<div class="flex items-center gap-1 shrink-0">
									<button
										type="button"
										onClick={() => props.onInsertCode(snip.body)}
										class="px-2 py-0.5 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[10.5px]"
									>
										Insert
									</button>
									<button
										type="button"
										onClick={() =>
											void hostRpc
												.studioSnippetDelete({
													rootPath: props.workspaceRoot,
													id: snip.id,
												})
												.then((r) => setItems(r.items))
										}
										class="p-1 text-[var(--lw-muted)] hover:text-rose-400"
									>
										<Trash2 class="w-3 h-3" />
									</button>
								</div>
							</div>
							<pre class="max-h-20 overflow-y-auto lw-scroll p-1.5 rounded bg-[var(--lw-bg-panel)] text-[10px] font-mono-code whitespace-pre-wrap">
								{snip.body}
							</pre>
						</div>
					)}
				</For>
			</div>
		</div>
	);
}
