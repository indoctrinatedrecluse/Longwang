import { Braces, Check, Minimize2, Sparkles, ArrowUpDown } from "lucide-solid";
import { For, Show, createMemo, createSignal } from "solid-js";

export interface StructuredDataPanelProps {
	activeFile: string | null;
	activeText: string;
	onApplyText: (newText: string) => void;
	onToast: (msg: string) => void;
}

function sortObjectKeysDeep(val: unknown): unknown {
	if (Array.isArray(val)) return val.map(sortObjectKeysDeep);
	if (val && typeof val === "object") {
		const out: Record<string, unknown> = {};
		for (const k of Object.keys(val).sort()) {
			out[k] = sortObjectKeysDeep((val as Record<string, unknown>)[k]);
		}
		return out;
	}
	return val;
}

function toYamlLite(val: unknown, indent = 0): string {
	const pad = "  ".repeat(indent);
	if (val === null) return "null";
	if (typeof val === "number" || typeof val === "boolean") return String(val);
	if (typeof val === "string") {
		return /[:#\n"']/.test(val) ? JSON.stringify(val) : val;
	}
	if (Array.isArray(val)) {
		if (val.length === 0) return "[]";
		return val
			.map((item) => {
				if (item && typeof item === "object") {
					const inner = toYamlLite(item, indent + 1);
					return `${pad}-\n${inner}`;
				}
				return `${pad}- ${toYamlLite(item, 0)}`;
			})
			.join("\n");
	}
	const entries = Object.entries(val as Record<string, unknown>);
	if (entries.length === 0) return "{}";
	return entries
		.map(([k, v]) => {
			if (v && typeof v === "object" && (!Array.isArray(v) || v.length > 0)) {
				return `${pad}${k}:\n${toYamlLite(v, indent + 1)}`;
			}
			return `${pad}${k}: ${toYamlLite(v, 0)}`;
		})
		.join("\n");
}

function queryDotPath(obj: unknown, pathExpr: string): unknown {
	const clean = pathExpr.trim().replace(/^\$\.?/, "");
	if (!clean) return obj;
	const tokens = clean.split(/\.|\[(\d+)\]/).filter(Boolean);
	let cur: any = obj;
	for (const tok of tokens) {
		if (cur == null) return undefined;
		cur = cur[tok];
	}
	return cur;
}

export default function StructuredDataPanel(props: StructuredDataPanelProps) {
	const [dotPath, setDotPath] = createSignal("$");
	const [yamlPreview, setYamlPreview] = createSignal("");

	const parsedState = createMemo(() => {
		const raw = (props.activeText || "").trim();
		if (!raw) return { ok: false, data: null as unknown, error: "Empty buffer" };
		try {
			return { ok: true, data: JSON.parse(raw) as unknown, error: "" };
		} catch (err) {
			return {
				ok: false,
				data: null as unknown,
				error: err instanceof Error ? err.message : String(err),
			};
		}
	});

	const queriedValue = createMemo(() => {
		if (!parsedState().ok) return undefined;
		return queryDotPath(parsedState().data, dotPath());
	});

	const topKeys = createMemo(() => {
		const d = parsedState().data;
		if (!d || typeof d !== "object") return [];
		if (Array.isArray(d)) return d.slice(0, 40).map((v, i) => [`[${i}]`, typeof v] as const);
		return Object.entries(d)
			.slice(0, 50)
			.map(([k, v]) => [k, Array.isArray(v) ? `array[${v.length}]` : typeof v] as const);
	});

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div>
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
						<Braces class="w-3.5 h-3.5" />
						JSON / YAML / Config Studio
					</div>
					<div class="text-[11px] text-[var(--lw-muted)]">
						Format · Sort · Minify · Dot-Path Query · YAML
					</div>
				</div>

				<div class="flex flex-wrap gap-1">
					<button
						type="button"
						disabled={!parsedState().ok || !props.activeFile}
						onClick={() => {
							props.onApplyText(`${JSON.stringify(parsedState().data, null, 2)}\n`);
							props.onToast("Formatted JSON");
						}}
						class="px-2 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[10.5px] flex items-center gap-1 disabled:opacity-45"
					>
						<Sparkles class="w-3 h-3" />
						Pretty
					</button>
					<button
						type="button"
						disabled={!parsedState().ok || !props.activeFile}
						onClick={() => {
							props.onApplyText(`${JSON.stringify(sortObjectKeysDeep(parsedState().data), null, 2)}\n`);
							props.onToast("Sorted JSON keys alphabetically");
						}}
						class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[10.5px] flex items-center gap-1 disabled:opacity-45"
					>
						<ArrowUpDown class="w-3 h-3 text-[var(--lw-amber)]" />
						Sort Keys
					</button>
					<button
						type="button"
						disabled={!parsedState().ok || !props.activeFile}
						onClick={() => {
							props.onApplyText(JSON.stringify(parsedState().data));
							props.onToast("Minified JSON");
						}}
						class="px-2 py-1 rounded border border-[var(--lw-border)] text-[10.5px] flex items-center gap-1 disabled:opacity-45"
					>
						<Minimize2 class="w-3 h-3" />
						Minify
					</button>
					<button
						type="button"
						disabled={!parsedState().ok}
						onClick={() => setYamlPreview(toYamlLite(parsedState().data))}
						class="px-2 py-1 rounded border border-[var(--lw-jade)]/50 text-[var(--lw-jade)] text-[10.5px] disabled:opacity-45"
					>
						-&gt; YAML
					</button>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5">
				<div
					class={`px-2 py-1 rounded border font-mono-code text-[10.5px] flex items-center gap-1.5 ${
						parsedState().ok
							? "border-[var(--lw-jade)]/45 text-[var(--lw-jade)] bg-[var(--lw-bg-void)]"
							: "border-rose-500/40 text-rose-400 bg-rose-500/10"
					}`}
				>
					<Show when={parsedState().ok}>
						<Check class="w-3.5 h-3.5 shrink-0" />
					</Show>
					<span class="truncate">
						{parsedState().ok ? "Valid JSON document" : parsedState().error}
					</span>
				</div>

				<Show when={parsedState().ok}>
					<div class="space-y-1">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Dot-Path Query (e.g. $.scripts.build)
						</div>
						<input
							type="text"
							value={dotPath()}
							onInput={(e) => setDotPath(e.currentTarget.value)}
							class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
						/>
						<pre class="max-h-40 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px] whitespace-pre-wrap break-all">
							{queriedValue() === undefined
								? "<undefined>"
								: JSON.stringify(queriedValue(), null, 2)}
						</pre>
					</div>

					<div class="space-y-1">
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
							Top-Level Structure ({topKeys().length})
						</div>
						<div class="space-y-0.5 max-h-40 overflow-y-auto lw-scroll font-mono-code text-[10.5px]">
							<For each={topKeys()}>
								{([k, t]) => (
									<button
										type="button"
										onClick={() => setDotPath(k.startsWith("[") ? `$${k}` : `$.${k}`)}
										class="w-full text-left px-2 py-0.5 rounded bg-[var(--lw-bg-void)] hover:bg-[var(--lw-bg-elevated)] flex items-center justify-between"
									>
										<span class="text-[var(--lw-amber)] truncate">{k}</span>
										<span class="text-[var(--lw-muted)]">{t}</span>
									</button>
								)}
							</For>
						</div>
					</div>
				</Show>

				<Show when={yamlPreview()}>
					<div class="space-y-1">
						<div class="flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--lw-jade)] font-semibold">
							<span>YAML Conversion</span>
							<button
								type="button"
								onClick={() => {
									void navigator.clipboard?.writeText(yamlPreview());
									props.onToast("Copied YAML");
								}}
								class="underline"
							>
								Copy
							</button>
						</div>
						<pre class="max-h-48 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px] whitespace-pre">
							{yamlPreview()}
						</pre>
					</div>
				</Show>
			</div>
		</div>
	);
}
