import { Copy, Hash, RefreshCw } from "lucide-solid";
import { Show, createEffect, createSignal, onMount } from "solid-js";
import type { EncodingTransformResult } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface EncodingHashPanelProps {
	onToast: (msg: string) => void;
}

export default function EncodingHashPanel(props: EncodingHashPanelProps) {
	const [input, setInput] = createSignal("Longwang C++23");
	const [res, setRes] = createSignal<EncodingTransformResult | null>(null);
	const [epochSec, setEpochSec] = createSignal(String(Math.floor(Date.now() / 1000)));
	const [uuidBatch, setUuidBatch] = createSignal<string[]>([]);

	async function recompute(val: string) {
		setRes(await hostRpc.studioEncodeTransform({ input: val }));
	}

	onMount(() => void recompute(input()));
	createEffect(() => {
		void recompute(input());
	});

	const epochIso = () => {
		const n = Number(epochSec().trim());
		if (!Number.isFinite(n)) return "Invalid timestamp";
		const ms = Math.abs(n) < 1e11 ? n * 1000 : n;
		return new Date(ms).toISOString();
	};

	const copyVal = (label: string, val: string) => {
		void navigator.clipboard?.writeText(val);
		props.onToast(`Copied ${label}`);
	};

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div>
					<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
						<Hash class="w-3.5 h-3.5" />
						Encoder, Crypto Hash &amp; JWT Studio
					</div>
					<div class="text-[11px] text-[var(--lw-muted)]">
						Base64 · URL · Hex · SHA-256/512 · JWT · Epoch · UUID
					</div>
				</div>
				<textarea
					rows={3}
					value={input()}
					onInput={(e) => setInput(e.currentTarget.value)}
					placeholder="Enter text, Base64, URL, or JWT token..."
					class="w-full p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
				/>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2">
				<Show when={res()}>
					{(r) => (
						<div class="space-y-1.5 font-mono-code text-[10.5px]">
							{[
								["Base64 Enc", r().base64Encode],
								["Base64 Dec", r().base64Decode],
								["Hex", r().hexEncode],
								["URL Enc", r().urlEncode],
								["MD5", r().md5],
								["SHA-256", r().sha256],
								["SHA-512", r().sha512],
							].map(([lbl, val]) => (
								<div class="p-1.5 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)] space-y-0.5">
									<div class="flex items-center justify-between text-[10px] text-[var(--lw-amber)]">
										<span>{lbl}</span>
										<button
											type="button"
											onClick={() => copyVal(lbl, val)}
											class="text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
										>
											<Copy class="w-3 h-3" />
										</button>
									</div>
									<div class="break-all text-[var(--lw-text)]">{val}</div>
								</div>
							))}

							<Show when={r().jwtDecoded}>
								<div class="p-2 rounded border border-[var(--lw-jade)]/45 bg-[var(--lw-bg-void)] space-y-1">
									<div class="text-[10px] text-[var(--lw-jade)] font-semibold">
										JWT Header &amp; Payload
									</div>
									<pre class="text-[10px] whitespace-pre-wrap break-all">
										{r().jwtDecoded}
									</pre>
								</div>
							</Show>
						</div>
					)}
				</Show>

				{/* Unix Timestamp <-> ISO */}
				<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1 font-mono-code text-[10.5px]">
					<div class="flex items-center justify-between text-[10px] text-[var(--lw-amber)]">
						<span>Unix Epoch -&gt; ISO UTC</span>
						<button
							type="button"
							onClick={() => setEpochSec(String(Math.floor(Date.now() / 1000)))}
							class="text-[var(--lw-jade)] flex items-center gap-0.5"
						>
							<RefreshCw class="w-2.5 h-2.5" /> Now
						</button>
					</div>
					<input
						type="text"
						value={epochSec()}
						onInput={(e) => setEpochSec(e.currentTarget.value)}
						class="w-full px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)]"
					/>
					<div class="text-[var(--lw-jade)]">{epochIso()}</div>
				</div>

				{/* UUID Generator */}
				<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1 font-mono-code text-[10.5px]">
					<div class="flex items-center justify-between">
						<span class="text-[10px] text-[var(--lw-amber)]">UUID v4 Batch</span>
						<button
							type="button"
							onClick={() =>
								setUuidBatch(Array.from({ length: 4 }, () => crypto.randomUUID()))
							}
							class="px-2 py-0.5 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold text-[10px]"
						>
							Generate 4
						</button>
					</div>
					<Show when={uuidBatch().length > 0}>
						<pre class="text-[10px] text-[var(--lw-text)] select-all">
							{uuidBatch().join("\n")}
						</pre>
					</Show>
				</div>
			</div>
		</div>
	);
}
