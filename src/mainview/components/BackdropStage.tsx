import {
	For,
	Show,
	createEffect,
	createMemo,
	createSignal,
	onCleanup,
	onMount,
} from "solid-js";
import {
	BACKDROP_ENTRIES,
	discoverAvailableBackdrops,
	resolveBackdropUrl,
	type BackdropEntry,
} from "../lib/backdrops";

export type BackdropMode = "stills" | "videos" | "cycle" | "procedural";

export interface BackdropStageProps {
	mode: BackdropMode;
	opacity: number;
	cycleSeconds: number;
	paused: boolean;
	stillIndex: number;
	videoIndex: number;
	cycleIndex: number;
	backdropBaseUrl?: string;
	onStatusChange: (info: {
		stillsCount: number;
		videosCount: number;
		totalCount: number;
		currentTitle: string;
	}) => void;
	onAutoAdvance: () => void;
}

type ResolvedBackdrop = BackdropEntry & { resolvedSrc: string };

export default function BackdropStage(props: BackdropStageProps) {
	const [available, setAvailable] = createSignal<ResolvedBackdrop[]>(
		BACKDROP_ENTRIES.map((e) => ({
			...e,
			resolvedSrc: resolveBackdropUrl(e.src, props.backdropBaseUrl),
		})),
	);

	async function probeBackdrops(baseUrl?: string) {
		const found = await discoverAvailableBackdrops(baseUrl);
		if (found.length > 0) {
			setAvailable(found);
		}
	}

	onMount(() => {
		void probeBackdrops(props.backdropBaseUrl);
	});

	createEffect(() => {
		const base = props.backdropBaseUrl;
		if (!base) return;
		setAvailable((prev) =>
			prev.map((item) => ({
				...item,
				resolvedSrc: resolveBackdropUrl(item.src, base),
			})),
		);
		void probeBackdrops(base);
	});

	const stills = createMemo(() => available().filter((b) => b.kind === "still"));
	const videos = createMemo(() => available().filter((b) => b.kind === "video"));

	const currentItem = createMemo(() => {
		if (props.mode === "procedural") return null;
		if (props.mode === "stills") {
			const list = stills();
			if (!list.length) return null;
			return list[((props.stillIndex % list.length) + list.length) % list.length];
		}
		if (props.mode === "videos") {
			const list = videos();
			if (!list.length) return null;
			return list[((props.videoIndex % list.length) + list.length) % list.length];
		}
		const all = available();
		if (!all.length) return null;
		return all[((props.cycleIndex % all.length) + all.length) % all.length];
	});

	createEffect(() => {
		const curr = currentItem();
		props.onStatusChange({
			stillsCount: stills().length,
			videosCount: videos().length,
			totalCount: available().length,
			currentTitle: curr
				? `${curr.title} (${curr.hanzi})`
				: "Obsidian Sanctuary (東海幽玄)",
		});
	});

	createEffect(() => {
		if (props.paused || props.mode === "procedural") return;
		const listLen =
			props.mode === "stills"
				? stills().length
				: props.mode === "videos"
					? videos().length
					: available().length;
		if (listLen <= 1) return;

		const ms = Math.max(10, props.cycleSeconds) * 1000;
		const timer = setInterval(() => {
			props.onAutoAdvance();
		}, ms);
		onCleanup(() => clearInterval(timer));
	});

	function markBroken(id: string) {
		setAvailable((prev) => prev.filter((item) => item.id !== id));
	}

	return (
		<div
			aria-hidden="true"
			class="fixed inset-0 pointer-events-none overflow-hidden z-0 bg-[#03070b]"
		>
			{/* Base dark obsidian gradient (subtle pattern only when procedural mode is active) */}
			<Show when={props.mode === "procedural" || !currentItem()}>
				<div class="lw-procedural-palace absolute inset-0" />
			</Show>

			{/* Keyed mount ensures switching videos calls fresh media decode + playback */}
			<For each={currentItem() ? [currentItem()!] : []}>
				{(item) => (
					<div
						class="absolute inset-0 transition-opacity duration-500 ease-out"
						style={{
							opacity: String(Math.min(0.85, Math.max(0.12, props.opacity))),
						}}
					>
						<Show
							when={item.kind === "video"}
							fallback={
								<img
									src={item.resolvedSrc}
									alt=""
									decoding="async"
									onError={() => markBroken(item.id)}
									class="w-full h-full object-cover"
								/>
							}
						>
							<video
								ref={(el) => {
									el.muted = true;
									el.defaultMuted = true;
									el.playsInline = true;
									queueMicrotask(() => {
										el.play().catch(() => {});
									});
								}}
								src={item.resolvedSrc}
								autoplay
								muted
								loop
								playsinline
								preload="auto"
								onCanPlay={(e) => {
									const v = e.currentTarget;
									v.muted = true;
									void v.play().catch(() => {});
								}}
								onError={() => markBroken(item.id)}
								class="w-full h-full object-cover"
							/>
						</Show>
					</div>
				)}
			</For>

			<div class="lw-backdrop-veil absolute inset-0" />
		</div>
	);
}
