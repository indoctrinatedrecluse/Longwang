import type { GitCommitEntry, GitFileStatus, GitRepoSummary } from "../shared/ideTypes";
import { resolveToolchains } from "./toolchainResolver";

function runGit(
	gitPath: string,
	cwd: string,
	args: string[],
): { ok: boolean; stdout: string; stderr: string } {
	try {
		const res = Bun.spawnSync([gitPath, ...args], {
			cwd,
			stdout: "pipe",
			stderr: "pipe",
		});
		return {
			ok: res.exitCode === 0,
			stdout: res.stdout.toString(),
			stderr: res.stderr.toString(),
		};
	} catch (err) {
		return {
			ok: false,
			stdout: "",
			stderr: err instanceof Error ? err.message : String(err),
		};
	}
}

export function getGitRepoSummary(rootPath: string): GitRepoSummary {
	const gitPath = resolveToolchains().gitPath ?? "git";
	const status = runGit(gitPath, rootPath, [
		"status",
		"--porcelain=v1",
		"-b",
	]);
	if (!status.ok) {
		return {
			isRepo: false,
			branch: "",
			ahead: 0,
			behind: 0,
			files: [],
			recentCommits: [],
			error: status.stderr.trim() || "Not a Git repository",
		};
	}

	const lines = status.stdout.split(/\r?\n/).filter(Boolean);
	let branch = "HEAD";
	let ahead = 0;
	let behind = 0;
	const files: GitFileStatus[] = [];

	for (const line of lines) {
		if (line.startsWith("## ")) {
			const header = line.slice(3);
			const dotIdx = header.indexOf("...");
			branch = (dotIdx >= 0 ? header.slice(0, dotIdx) : header).replace(
				/\s+\[.*\]$/,
				"",
			);
			const aheadMatch = /ahead (\d+)/.exec(header);
			const behindMatch = /behind (\d+)/.exec(header);
			if (aheadMatch) ahead = Number.parseInt(aheadMatch[1], 10);
			if (behindMatch) behind = Number.parseInt(behindMatch[1], 10);
			continue;
		}
		if (line.length < 4) continue;
		const indexStatus = line[0];
		const worktreeStatus = line[1];
		const rawPath = line.slice(3).trim();
		const arrowIdx = rawPath.indexOf(" -> ");
		const relPath = arrowIdx >= 0 ? rawPath.slice(arrowIdx + 4) : rawPath;
		const untracked = indexStatus === "?" && worktreeStatus === "?";
		files.push({
			path: relPath,
			indexStatus,
			worktreeStatus,
			staged: !untracked && indexStatus !== " ",
			unstaged: !untracked && worktreeStatus !== " ",
			untracked,
		});
	}

	const logRes = runGit(gitPath, rootPath, [
		"log",
		"-n",
		"12",
		"--pretty=format:%h%x09%an%x09%cr%x09%s",
	]);
	const recentCommits: GitCommitEntry[] = [];
	if (logRes.ok) {
		for (const line of logRes.stdout.split(/\r?\n/)) {
			if (!line.trim()) continue;
			const [hash = "", author = "", date = "", subject = ""] = line.split("\t");
			recentCommits.push({ hash, author, date, subject });
		}
	}

	return {
		isRepo: true,
		branch,
		ahead,
		behind,
		files,
		recentCommits,
	};
}

export function gitStageFile(
	rootPath: string,
	relPath: string,
): { ok: boolean; error?: string } {
	const gitPath = resolveToolchains().gitPath ?? "git";
	const res = runGit(gitPath, rootPath, ["add", "--", relPath]);
	return res.ok ? { ok: true } : { ok: false, error: res.stderr.trim() };
}

export function gitUnstageFile(
	rootPath: string,
	relPath: string,
): { ok: boolean; error?: string } {
	const gitPath = resolveToolchains().gitPath ?? "git";
	const res = runGit(gitPath, rootPath, ["restore", "--staged", "--", relPath]);
	return res.ok ? { ok: true } : { ok: false, error: res.stderr.trim() };
}

export function gitCommit(
	rootPath: string,
	message: string,
): { ok: boolean; output: string } {
	const clean = message.trim();
	if (!clean) return { ok: false, output: "Commit message cannot be empty." };
	const gitPath = resolveToolchains().gitPath ?? "git";
	const res = runGit(gitPath, rootPath, ["commit", "-m", clean]);
	return {
		ok: res.ok,
		output: (res.stdout || res.stderr).trim(),
	};
}

export function gitShowFileHead(
	rootPath: string,
	relPath: string,
): { ok: boolean; text: string; error?: string } {
	const gitPath = resolveToolchains().gitPath ?? "git";
	const cleanRel = relPath.replace(/\\/g, "/");
	const res = runGit(gitPath, rootPath, ["show", `HEAD:${cleanRel}`]);
	return res.ok
		? { ok: true, text: res.stdout }
		: { ok: false, text: "", error: res.stderr.trim() };
}
