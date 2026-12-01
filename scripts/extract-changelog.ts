import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Extracts ONLY the section for a specific version (e.g. "v0.1.0" or "0.1.0")
 * from CHANGELOG.md so GitHub Releases and the in-app updater stay 1:1 synced.
 */
export function extractChangelogForVersion(
	changelogContent: string,
	versionOrTag: string,
): string | null {
	const clean = versionOrTag.trim().replace(/^v/i, "");
	const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const headerRegex = new RegExp(
		`^##\\s+\\[?v?${escaped}\\]?(?:\\s+-\\s+.*)?\\s*$`,
		"m",
	);

	const match = headerRegex.exec(changelogContent);
	if (!match) return null;

	const startIdx = match.index + match[0].length;
	const remainder = changelogContent.slice(startIdx);
	const nextHeading = /^##\s+\[/m.exec(remainder);
	const body = nextHeading ? remainder.slice(0, nextHeading.index) : remainder;
	return body.trim();
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	let outPath: string | null = null;
	const positional: string[] = [];

	for (let i = 0; i < args.length; i++) {
		if (args[i] === "--out" && args[i + 1]) {
			outPath = args[i + 1];
			i++;
		} else {
			positional.push(args[i]);
		}
	}

	const versionArg = positional[0] ?? process.env.GITHUB_REF_NAME ?? "";
	const changelogPath = resolve(positional[1] ?? "CHANGELOG.md");

	if (!versionArg) {
		console.error(
			"Usage: bun run scripts/extract-changelog.ts <tag-or-version> [CHANGELOG.md] [--out release-notes.md]",
		);
		process.exit(1);
	}

	const content = readFileSync(changelogPath, "utf8");
	const notes = extractChangelogForVersion(content, versionArg);
	if (!notes) {
		console.error(
			`Could not find section for version '${versionArg}' in ${changelogPath}`,
		);
		process.exit(1);
	}

	if (outPath) {
		writeFileSync(resolve(outPath), notes + "\n", "utf8");
	} else {
		process.stdout.write(notes + "\n");
	}
}
