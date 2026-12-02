import { readFileSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import type {
	FileComplexityMetrics,
	GitBlameLineInfo,
	TodoRadarItem,
} from "../shared/studioTypes";
import { getCppOutline, listWorkspaceFiles } from "./nativeCore";
import { resolveToolchains } from "./toolchainResolver";

export function getGitBlameForFile(
	filePath: string,
	workspaceRoot: string,
): { ok: boolean; lines: GitBlameLineInfo[]; authors: Record<string, number>; error?: string } {
	const git = resolveToolchains().gitPath ?? "git";
	const cwd = workspaceRoot || dirname(filePath);
	const rel = workspaceRoot ? relative(workspaceRoot, filePath) : filePath;

	const res = Bun.spawnSync(
		[git, "blame", "--line-porcelain", rel],
		{ cwd, stdout: "pipe", stderr: "pipe" },
	);
	if (res.exitCode !== 0) {
		return {
			ok: false,
			lines: [],
			authors: {},
			error: res.stderr.toString().trim() || "File not tracked in Git",
		};
	}

	const rawLines = res.stdout.toString().split(/\r?\n/);
	const parsed: GitBlameLineInfo[] = [];
	const authors: Record<string, number> = {};

	let curHash = "";
	let curLine = 0;
	let curAuthor = "Unknown";
	let curDate = "";
	let curSummary = "";

	for (const ln of rawLines) {
		const hdr = /^([0-9a-f]{40})\s+\d+\s+(\d+)/.exec(ln);
		if (hdr) {
			curHash = hdr[1].slice(0, 8);
			curLine = Number.parseInt(hdr[2], 10);
			continue;
		}
		if (ln.startsWith("author ")) {
			curAuthor = ln.slice(7).trim();
		} else if (ln.startsWith("author-time ")) {
			const epoch = Number.parseInt(ln.slice(12).trim(), 10);
			if (!Number.isNaN(epoch)) {
				curDate = new Date(epoch * 1000).toISOString().slice(0, 10);
			}
		} else if (ln.startsWith("summary ")) {
			curSummary = ln.slice(8).trim();
		} else if (ln.startsWith("\t")) {
			const code = ln.slice(1);
			parsed.push({
				line: curLine,
				hash: curHash,
				author: curAuthor,
				date: curDate,
				summary: curSummary,
				code,
			});
			authors[curAuthor] = (authors[curAuthor] ?? 0) + 1;
		}
	}

	return { ok: true, lines: parsed.slice(0, 500), authors };
}

const CODE_EXTS = new Set([
	".cpp", ".cc", ".cxx", ".c", ".h", ".hpp", ".hxx",
	".ts", ".tsx", ".js", ".jsx", ".rs", ".go", ".py",
	".java", ".cs", ".ps1", ".cmake", ".md",
]);

export function scanWorkspaceTodoRadar(rootPath: string): TodoRadarItem[] {
	const files = listWorkspaceFiles(rootPath);
	const items: TodoRadarItem[] = [];
	const tagRe = /\b(TODO|FIXME|HACK|BUG|NOTE|XXX)\b[:\s-]*(.*)$/;

	for (const rel of files) {
		if (!CODE_EXTS.has(extname(rel).toLowerCase()) && !rel.endsWith("CMakeLists.txt")) {
			continue;
		}
		const abs = join(rootPath, rel);
		try {
			const lines = readFileSync(abs, "utf8").split(/\r?\n/);
			for (let i = 0; i < lines.length; i++) {
				const m = tagRe.exec(lines[i]);
				if (m) {
					items.push({
						filePath: abs,
						relPath: rel,
						line: i + 1,
						tag: m[1] as TodoRadarItem["tag"],
						text: m[2].trim().slice(0, 180) || lines[i].trim().slice(0, 180),
					});
					if (items.length >= 250) return items;
				}
			}
		} catch {}
	}
	return items;
}

export function computeFileMetrics(source: string): FileComplexityMetrics {
	const lines = source.split(/\r?\n/);
	let codeLines = 0;
	let commentLines = 0;
	let blankLines = 0;
	let includeCount = 0;
	let inBlockComment = false;

	for (const raw of lines) {
		const t = raw.trim();
		if (!t) {
			blankLines++;
			continue;
		}
		if (t.startsWith("#include")) includeCount++;
		if (inBlockComment) {
			commentLines++;
			if (t.includes("*/")) inBlockComment = false;
			continue;
		}
		if (t.startsWith("/*")) {
			commentLines++;
			if (!t.includes("*/")) inBlockComment = true;
			continue;
		}
		if (t.startsWith("//") || t.startsWith("# ") || t.startsWith("-- ")) {
			commentLines++;
			continue;
		}
		codeLines++;
	}

	const outline = getCppOutline(source);
	return {
		totalLines: lines.length,
		codeLines,
		commentLines,
		blankLines,
		includeCount: Math.max(includeCount, outline.includes.length),
		symbolCount: outline.symbols.length,
	};
}
