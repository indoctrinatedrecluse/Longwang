export type BackdropKind = "video" | "still";

export interface BackdropEntry {
	id: string;
	title: string;
	hanzi: string;
	kind: BackdropKind;
	src: string;
	fallbackSrc?: string;
}

export const BACKDROP_ENTRIES: BackdropEntry[] = [
	{
		id: "palace-courtyard-still",
		title: "Sunken Jade Courtyard",
		hanzi: "沉玉龍庭",
		kind: "still",
		src: "./backdrops/stills/palace-courtyard-still.png",
		fallbackSrc: "./backdrops/stills/palace-courtyard-still.webp",
	},
	{
		id: "pearl-sanctum-still",
		title: "Night-Shining Pearl Sanctum",
		hanzi: "夜明珠殿",
		kind: "still",
		src: "./backdrops/stills/pearl-sanctum-still.png",
		fallbackSrc: "./backdrops/stills/pearl-sanctum-still.webp",
	},
	{
		id: "imperial-scroll-still",
		title: "Ink-Wash Sea Dragon Scroll",
		hanzi: "水墨龍圖",
		kind: "still",
		src: "./backdrops/stills/imperial-scroll-still.png",
		fallbackSrc: "./backdrops/stills/imperial-scroll-still.webp",
	},
	{
		id: "coral-bastion-still",
		title: "Bioluminescent Coral Bastion",
		hanzi: "珊瑚玄闕",
		kind: "still",
		src: "./backdrops/stills/coral-bastion-still.png",
		fallbackSrc: "./backdrops/stills/coral-bastion-still.webp",
	},
	{
		id: "east-sea-palace",
		title: "Donghai Crystal Palace",
		hanzi: "東海水晶宮",
		kind: "video",
		src: "./backdrops/videos/east-sea-palace.mp4",
		fallbackSrc: "./backdrops/videos/east-sea-palace.webm",
	},
	{
		id: "abyssal-dragon-coil",
		title: "Abyssal Leviathan Coil",
		hanzi: "深淵龍蟠",
		kind: "video",
		src: "./backdrops/videos/abyssal-dragon-coil.mp4",
		fallbackSrc: "./backdrops/videos/abyssal-dragon-coil.webm",
	},
	{
		id: "storm-tide-throne",
		title: "Tempest Tide Throne",
		hanzi: "怒濤龍座",
		kind: "video",
		src: "./backdrops/videos/storm-tide-throne.mp4",
		fallbackSrc: "./backdrops/videos/storm-tide-throne.webm",
	},
	{
		id: "jade-lantern-trench",
		title: "Jade Lantern Trench",
		hanzi: "碧燈海溝",
		kind: "video",
		src: "./backdrops/videos/jade-lantern-trench.mp4",
		fallbackSrc: "./backdrops/videos/jade-lantern-trench.webm",
	},
];

export function resolveBackdropUrl(relativeSrc: string, baseUrl?: string): string {
	const cleanBase = (baseUrl ?? "").trim().replace(/\/+$/, "");
	if (!cleanBase) return relativeSrc;
	const stripped = relativeSrc.replace(/^\.\/backdrops\//, "");
	return `${cleanBase}/${stripped}`;
}

async function urlExists(url: string): Promise<boolean> {
	try {
		const res = await fetch(url, { method: "HEAD" });
		if (res.ok) {
			const ct = res.headers.get("content-type") ?? "";
			return !ct.includes("text/html");
		}
	} catch {
		// Try lightweight range probe
	}
	try {
		const ctrl = new AbortController();
		const res = await fetch(url, {
			method: "GET",
			headers: { Range: "bytes=0-64" },
			signal: ctrl.signal,
		});
		const ct = res.headers.get("content-type") ?? "";
		const ok = res.ok && !ct.includes("text/html");
		ctrl.abort();
		return ok;
	} catch {
		return false;
	}
}

export async function discoverAvailableBackdrops(baseUrl?: string): Promise<
	Array<BackdropEntry & { resolvedSrc: string }>
> {
	const available: Array<BackdropEntry & { resolvedSrc: string }> = [];
	for (const entry of BACKDROP_ENTRIES) {
		const primary = resolveBackdropUrl(entry.src, baseUrl);
		if (await urlExists(primary)) {
			available.push({ ...entry, resolvedSrc: primary });
			continue;
		}
		if (entry.fallbackSrc) {
			const fallback = resolveBackdropUrl(entry.fallbackSrc, baseUrl);
			if (await urlExists(fallback)) {
				available.push({ ...entry, resolvedSrc: fallback });
			}
		}
	}
	return available;
}
