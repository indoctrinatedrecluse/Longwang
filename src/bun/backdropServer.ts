import { existsSync, statSync } from "node:fs";
import { extname, normalize, resolve } from "node:path";

const MIME_MAP: Record<string, string> = {
	".mp4": "video/mp4",
	".webm": "video/webm",
	".png": "image/png",
	".webp": "image/webp",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".txt": "text/plain; charset=utf-8",
};

let serverInstance: ReturnType<typeof Bun.serve> | null = null;
let cachedBaseUrl: string | null = null;

export function resolveBackdropRootDir(): string | null {
	const candidates = [
		resolve(process.cwd(), "src", "mainview", "public", "backdrops"),
		resolve(process.cwd(), "dist", "backdrops"),
		resolve(import.meta.dir, "../../views/mainview/backdrops"),
		resolve(import.meta.dir, "../views/mainview/backdrops"),
		resolve(process.execPath, "..", "..", "Resources", "app", "views", "mainview", "backdrops"),
		resolve(process.cwd(), "Resources", "app", "views", "mainview", "backdrops"),
	];

	for (const candidate of candidates) {
		if (existsSync(candidate)) {
			return candidate;
		}
	}
	return null;
}

export function startBackdropMediaServer(explicitRoot?: string): string {
	if (cachedBaseUrl && serverInstance) {
		return cachedBaseUrl;
	}

	const rootDir = explicitRoot && existsSync(explicitRoot) ? resolve(explicitRoot) : resolveBackdropRootDir();
	if (!rootDir) {
		return "";
	}

	serverInstance = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(req) {
			const corsHeaders = {
				"Access-Control-Allow-Origin": "*",
				"Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
				"Access-Control-Allow-Headers": "Range, Content-Type",
				"Access-Control-Expose-Headers": "Content-Range, Accept-Ranges, Content-Length, Content-Type",
			};

			if (req.method === "OPTIONS") {
				return new Response(null, { status: 204, headers: corsHeaders });
			}

			const url = new URL(req.url);
			let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
			if (rel.startsWith("backdrops/")) {
				rel = rel.slice("backdrops/".length);
			}
			const safeRel = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, "");
			const absPath = resolve(rootDir, safeRel);
			if (!absPath.startsWith(rootDir) || !existsSync(absPath)) {
				return new Response("Not found", { status: 404, headers: corsHeaders });
			}

			const stat = statSync(absPath);
			if (!stat.isFile()) {
				return new Response("Not a file", { status: 404, headers: corsHeaders });
			}

			const totalSize = stat.size;
			const mime = MIME_MAP[extname(absPath).toLowerCase()] ?? "application/octet-stream";

			if (req.method === "HEAD") {
				return new Response(null, {
					status: 200,
					headers: {
						...corsHeaders,
						"Content-Type": mime,
						"Content-Length": String(totalSize),
						"Accept-Ranges": "bytes",
						"Cache-Control": "public, max-age=3600",
					},
				});
			}

			const file = Bun.file(absPath);
			const rangeHeader = req.headers.get("range");
			if (rangeHeader && rangeHeader.startsWith("bytes=")) {
				const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, "").split("-");
				let start = rawStart ? Number.parseInt(rawStart, 10) : 0;
				let end = rawEnd ? Number.parseInt(rawEnd, 10) : totalSize - 1;
				if (Number.isNaN(start)) start = 0;
				if (Number.isNaN(end) || end >= totalSize) end = totalSize - 1;
				if (start < 0 || start > end || start >= totalSize) {
					return new Response("Range Not Satisfiable", {
						status: 416,
						headers: {
							...corsHeaders,
							"Content-Range": `bytes */${totalSize}`,
						},
					});
				}
				const chunkLen = end - start + 1;
				return new Response(file.slice(start, end + 1), {
					status: 206,
					headers: {
						...corsHeaders,
						"Content-Type": mime,
						"Content-Length": String(chunkLen),
						"Content-Range": `bytes ${start}-${end}/${totalSize}`,
						"Accept-Ranges": "bytes",
						"Cache-Control": "public, max-age=3600",
					},
				});
			}

			return new Response(file, {
				status: 200,
				headers: {
					...corsHeaders,
					"Content-Type": mime,
					"Content-Length": String(totalSize),
					"Accept-Ranges": "bytes",
					"Cache-Control": "public, max-age=3600",
				},
			});
		},
	});

	cachedBaseUrl = `http://127.0.0.1:${serverInstance.port}/backdrops`;
	return cachedBaseUrl;
}

export function stopBackdropMediaServer(): void {
	if (serverInstance) {
		serverInstance.stop(true);
		serverInstance = null;
		cachedBaseUrl = null;
	}
}
