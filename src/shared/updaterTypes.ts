export interface UpdateAssetInfo {
	name: string;
	size: number;
	downloadUrl: string;
}

export interface UpdateCheckResult {
	currentVersion: string;
	latestVersion: string;
	latestTag: string;
	updateAvailable: boolean;
	releaseName: string;
	releaseNotesMarkdown: string;
	publishedAt: string;
	htmlUrl: string;
	asset: UpdateAssetInfo | null;
	error?: string;
}

export interface UpdateDownloadResult {
	ok: boolean;
	savedPath?: string;
	error?: string;
}
