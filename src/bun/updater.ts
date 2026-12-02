import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import pkg from "../../package.json";
import type {
	UpdateAssetInfo,
	UpdateCheckResult,
	UpdateDownloadResult,
} from "../shared/updaterTypes";

export const APP_VERSION = pkg.version;
export const DEFAULT_GITHUB_REPO = "indoctrinatedrecluse/Longwang";

export function normalizeVersion(v: string): string {
	return v.trim().replace(/^v/i, "");
}

/**
 * Compares two semantic version strings (e.g., "0.2.0" vs "0.1.0").
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
	const cleanA = normalizeVersion(a).split("-")[0];
	const cleanB = normalizeVersion(b).split("-")[0];
	const partsA = cleanA.split(".").map((n) => Number.parseInt(n, 10) || 0);
	const partsB = cleanB.split(".").map((n) => Number.parseInt(n, 10) || 0);
	const len = Math.max(partsA.length, partsB.length, 3);
	for (let i = 0; i < len; i++) {
		const va = partsA[i] ?? 0;
		const vb = partsB[i] ?? 0;
		if (va !== vb) return va - vb;
	}
	return 0;
}

function selectWindowsAsset(assets: any[]): UpdateAssetInfo | null {
	if (!Array.isArray(assets) || assets.length === 0) return null;
	const preferred =
		assets.find(
			(a) =>
				typeof a?.name === "string" &&
				/win|windows|x64/i.test(a.name) &&
				/setup.*\.exe$/i.test(a.name),
		) ??
		assets.find(
			(a) =>
				typeof a?.name === "string" &&
				/win|windows|x64/i.test(a.name) &&
				/\.(exe|msi|zip)$/i.test(a.name),
		) ??
		assets.find(
			(a) =>
				typeof a?.name === "string" && /\.(exe|msi|zip)$/i.test(a.name),
		);
	if (!preferred) return null;
	return {
		name: String(preferred.name),
		size: Number(preferred.size ?? 0),
		downloadUrl: String(preferred.browser_download_url ?? ""),
	};
}

export async function checkForUpdates(
	repoSlug = DEFAULT_GITHUB_REPO,
	currentVersion = APP_VERSION,
): Promise<UpdateCheckResult> {
	const url = `https://api.github.com/repos/${repoSlug}/releases/latest`;
	try {
		const res = await fetch(url, {
			headers: {
				Accept: "application/vnd.github+json",
				"User-Agent": `Longwang/${currentVersion}`,
			},
			signal: AbortSignal.timeout(6000),
		});

		if (res.status === 404) {
			return {
				currentVersion,
				latestVersion: currentVersion,
				latestTag: `v${normalizeVersion(currentVersion)}`,
				updateAvailable: false,
				releaseName: `Longwang v${normalizeVersion(currentVersion)}`,
				releaseNotesMarkdown:
					"No published GitHub releases were found yet for this repository.",
				publishedAt: "",
				htmlUrl: `https://github.com/${repoSlug}/releases`,
				asset: null,
			};
		}

		if (!res.ok) {
			throw new Error(`GitHub Releases API returned HTTP ${res.status}`);
		}

		const data = (await res.json()) as any;
		const latestTag = String(data.tag_name ?? `v${currentVersion}`);
		const latestVersion = normalizeVersion(latestTag);
		const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;

		return {
			currentVersion,
			latestVersion,
			latestTag,
			updateAvailable,
			releaseName: String(data.name ?? latestTag),
			releaseNotesMarkdown: String(data.body ?? "").trim(),
			publishedAt: String(data.published_at ?? ""),
			htmlUrl: String(
				data.html_url ?? `https://github.com/${repoSlug}/releases`,
			),
			asset: selectWindowsAsset(data.assets),
		};
	} catch (err) {
		return {
			currentVersion,
			latestVersion: currentVersion,
			latestTag: `v${normalizeVersion(currentVersion)}`,
			updateAvailable: false,
			releaseName: `Longwang v${normalizeVersion(currentVersion)}`,
			releaseNotesMarkdown: "",
			publishedAt: "",
			htmlUrl: `https://github.com/${repoSlug}/releases`,
			asset: null,
			error: err instanceof Error ? err.message : String(err),
		};
	}
}

export async function downloadAndOpenUpdate(
	asset: UpdateAssetInfo,
): Promise<UpdateDownloadResult> {
	try {
		const res = await fetch(asset.downloadUrl, {
			headers: { "User-Agent": `Longwang/${APP_VERSION}` },
			signal: AbortSignal.timeout(180_000),
		});
		if (!res.ok) {
			throw new Error(`Download failed with HTTP ${res.status}`);
		}
		const bytes = new Uint8Array(await res.arrayBuffer());
		if (bytes.byteLength < 1024) {
			throw new Error("Downloaded update binary appears empty or corrupted.");
		}
		const updatesDir = join(tmpdir(), "longwang-updates");
		mkdirSync(updatesDir, { recursive: true });
		let targetPath = join(updatesDir, basename(asset.name));
		try {
			writeFileSync(targetPath, bytes);
		} catch {
			const extIdx = targetPath.lastIndexOf(".");
			targetPath =
				extIdx > 0
					? `${targetPath.slice(0, extIdx)}-${Date.now()}${targetPath.slice(extIdx)}`
					: `${targetPath}-${Date.now()}`;
			writeFileSync(targetPath, bytes);
		}
		if (targetPath.toLowerCase().endsWith(".exe")) {
			Bun.spawn([targetPath], {
				detached: true,
				stdin: "ignore",
				stdout: "ignore",
				stderr: "ignore",
			});
		} else {
			try {
				const { Utils } = await import("electrobun/main");
				Utils.openPath(targetPath);
			} catch {
				Bun.spawn(["cmd.exe", "/c", "start", "", targetPath]);
			}
		}
		return { ok: true, savedPath: targetPath };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : String(err),
		};
	}
}

export async function openReleaseUrl(url: string): Promise<boolean> {
	try {
		const { Utils } = await import("electrobun/main");
		return Utils.openExternal(url);
	} catch {
		Bun.spawn(["cmd.exe", "/c", "start", "", url]);
		return true;
	}
}
