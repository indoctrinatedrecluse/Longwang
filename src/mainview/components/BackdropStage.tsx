import {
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
		// Optimistically include the bundled assets immediately; onError hides missing ones
		BACKDROP_ENTRIES.map((e) => ({ ...e, resolvedSrc: e.src })),
	);

	onMount(async () => {
		const found = await discoverAvailableBackdrops();
		if (found.length > 0) {
			setAvailable(found);
		}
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
				: "Procedural Crystal Palace (東海水晶宮)",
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
			class="fixed inset-0 pointer-events-none overflow-hidden z-0"
		>
			{/* Procedural Abyssal Dragon Palace Base Layer (always present underneath) */}
			<div class="lw-procedural-palace absolute inset-0" />

			{/* Active Still or Moving Video Backdrop */}
			<Show when={currentItem()}>
				{(item) => (
					<div
						class="absolute inset-0 transition-opacity duration-700 ease-out"
						style={{
							opacity: String(Math.min(0.78, Math.max(0.1, props.opacity))),
						}}
					>
						<Show
							when={item().kind === "video"}
							fallback={
								<img
									src={item().resolvedSrc}
									alt=""
									onError={() => markBroken(item().id)}
									class="w-full h-full object-cover"
								/>
							}
						>
							<video
								src={item().resolvedSrc}
								autoplay
								muted
								loop
								playsinline
								onError={() => markBroken(item().id)}
								class="w-full h-full object-cover"
							/>
						</Show>
					</div>
				)}
			</Show>

			{/* Balanced Readability Vignette so artwork is visible without washing out code */}
			<div class="lw-backdrop-veil absolute inset-0" />
		</div>
	);
}
