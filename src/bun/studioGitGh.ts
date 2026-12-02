import type { Subprocess } from "bun";
import type {
	GhIssueItem,
	GhPrItem,
	GhReleaseItem,
	GhRunWatchEvent,
	GhWorkflowRun,
	GitBranchItem,
	GitCommitNode,
	GitGhStudioSnapshot,
	GitStashItem,
} from "../shared/studioTypes";
import { resolveToolchains } from "./toolchainResolver";

function runCli(
	bin: string,
	cwd: string,
	args: string[],
): { ok: boolean; stdout: string; stderr: string } {
	try {
		const res = Bun.spawnSync([bin, ...args], {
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

let activeWatchProc: Subprocess<"ignore", "pipe", "pipe"> | null = null;
let activeWatchRunId: number | null = null;

export function stopGhRunWatch(): boolean {
	if (!activeWatchProc) return false;
	try {
		activeWatchProc.kill();
	} catch {}
	activeWatchProc = null;
	activeWatchRunId = null;
	return true;
}

export function startGhRunWatch(
	rootPath: string,
	runId: number,
	onEvent: (ev: GhRunWatchEvent) => void,
): { started: boolean; error?: string } {
	stopGhRunWatch();
	const gh = resolveToolchains().ghPath;
	if (!gh) {
		return { started: false, error: "GitHub CLI (gh.exe) not found." };
	}

	activeWatchRunId = runId;
	const proc = Bun.spawn(
		[gh, "run", "watch", String(runId), "--interval", "4"],
		{
			cwd: rootPath,
			stdin: "ignore",
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	activeWatchProc = proc;

	const pump = async (stream: ReadableStream<Uint8Array>) => {
		const reader = stream.getReader();
		const decoder = new TextDecoder();
		let buf = "";
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				buf += decoder.decode(value, { stream: true });
				const lines = buf.split(/\r?\n/);
				buf = lines.pop() ?? "";
				for (const ln of lines) {
					const clean = ln.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trimEnd();
					if (clean) {
						onEvent({ runId, line: clean, finished: false });
					}
				}
			}
			if (buf.trim()) {
				onEvent({ runId, line: buf.trim(), finished: false });
			}
		} catch {}
	};

	void Promise.all([pump(proc.stdout), pump(proc.stderr), proc.exited]).then(
		([, , code]) => {
			if (activeWatchRunId === runId) {
				activeWatchProc = null;
				activeWatchRunId = null;
			}
			onEvent({
				runId,
				line: `[gh run watch] Completed (exit code ${code})`,
				finished: true,
				ok: code === 0,
			});
		},
	);

	return { started: true };
}

export function getGitGhStudioSnapshot(rootPath: string): GitGhStudioSnapshot {
	const tc = resolveToolchains();
	const git = tc.gitPath ?? "git";
	const gh = tc.ghPath;

	const inside = runCli(git, rootPath, ["rev-parse", "--is-inside-work-tree"]);
	const gitAvailable = inside.ok && inside.stdout.trim() === "true";

	const commits: GitCommitNode[] = [];
	const branches: GitBranchItem[] = [];
	const stashes: GitStashItem[] = [];
	const tags: string[] = [];

	if (gitAvailable) {
		const logRes = runCli(git, rootPath, [
			"log",
			"-n",
			"28",
			"--date=short",
			"--pretty=format:%h%x09%p%x09%an%x09%ad%x09%D%x09%s",
		]);
		if (logRes.ok) {
			for (const row of logRes.stdout.split(/\r?\n/)) {
				if (!row.trim()) continue;
				const [hash = "", parentsRaw = "", author = "", date = "", refsRaw = "", subject = ""] =
					row.split("\t");
				commits.push({
					hash,
					parents: parentsRaw ? parentsRaw.split(/\s+/).filter(Boolean) : [],
					author,
					date,
					refs: refsRaw
						? refsRaw.split(",").map((r) => r.trim()).filter(Boolean)
						: [],
					subject,
				});
			}
		}

		const brRes = runCli(git, rootPath, [
			"branch",
			"-a",
			"--format=%(HEAD)%x09%(refname:short)%x09%(upstream:short)",
		]);
		if (brRes.ok) {
			for (const row of brRes.stdout.split(/\r?\n/)) {
				if (!row.trim()) continue;
				const [headMark = "", name = "", upstream = ""] = row.split("\t");
				branches.push({
					name,
					current: headMark.trim() === "*",
					remote: name.startsWith("remotes/") || name.startsWith("origin/"),
					upstream: upstream || undefined,
				});
			}
		}

		const stRes = runCli(git, rootPath, ["stash", "list"]);
		if (stRes.ok) {
			for (const row of stRes.stdout.split(/\r?\n/)) {
				if (!row.trim()) continue;
				const idx = row.indexOf(":");
				stashes.push({
					ref: idx >= 0 ? row.slice(0, idx).trim() : row.trim(),
					message: idx >= 0 ? row.slice(idx + 1).trim() : "",
				});
			}
		}

		const tagRes = runCli(git, rootPath, ["tag", "--sort=-creatordate"]);
		if (tagRes.ok) {
			for (const t of tagRes.stdout.split(/\r?\n/).slice(0, 20)) {
				if (t.trim()) tags.push(t.trim());
			}
		}
	}

	let ghAuthenticated = false;
	let ghRepoSlug: string | null = null;
	let runs: GhWorkflowRun[] = [];
	let prs: GhPrItem[] = [];
	let issues: GhIssueItem[] = [];
	let releases: GhReleaseItem[] = [];

	if (gh && gitAvailable) {
		const auth = runCli(gh, rootPath, ["auth", "status"]);
		ghAuthenticated = auth.ok;
		if (ghAuthenticated) {
			const repoRes = runCli(gh, rootPath, [
				"repo",
				"view",
				"--json",
				"nameWithOwner",
			]);
			if (repoRes.ok) {
				try {
					ghRepoSlug = JSON.parse(repoRes.stdout).nameWithOwner ?? null;
				} catch {}
			}

			const runsRes = runCli(gh, rootPath, [
				"run",
				"list",
				"--limit",
				"15",
				"--json",
				"databaseId,displayTitle,workflowName,status,conclusion,headBranch,event,createdAt,url",
			]);
			if (runsRes.ok) {
				try {
					runs = JSON.parse(runsRes.stdout) as GhWorkflowRun[];
				} catch {}
			}

			const prRes = runCli(gh, rootPath, [
				"pr",
				"list",
				"--limit",
				"12",
				"--state",
				"all",
				"--json",
				"number,title,state,headRefName,author,url,isDraft,reviewDecision",
			]);
			if (prRes.ok) {
				try {
					const parsed = JSON.parse(prRes.stdout) as Array<any>;
					prs = parsed.map((p) => ({
						number: p.number,
						title: p.title,
						state: p.state,
						headRefName: p.headRefName,
						author: p.author?.login ?? "unknown",
						url: p.url,
						isDraft: Boolean(p.isDraft),
						reviewDecision: p.reviewDecision || undefined,
					}));
				} catch {}
			}

			const issRes = runCli(gh, rootPath, [
				"issue",
				"list",
				"--limit",
				"12",
				"--state",
				"open",
				"--json",
				"number,title,state,author,labels,url",
			]);
			if (issRes.ok) {
				try {
					const parsed = JSON.parse(issRes.stdout) as Array<any>;
					issues = parsed.map((i) => ({
						number: i.number,
						title: i.title,
						state: i.state,
						author: i.author?.login ?? "unknown",
						labels: Array.isArray(i.labels) ? i.labels.map((l: any) => l.name) : [],
						url: i.url,
					}));
				} catch {}
			}

			const relRes = runCli(gh, rootPath, [
				"release",
				"list",
				"--limit",
				"8",
				"--json",
				"tagName,name,isPrerelease,publishedAt,url",
			]);
			if (relRes.ok) {
				try {
					releases = JSON.parse(relRes.stdout) as GhReleaseItem[];
				} catch {}
			}
		}
	}

	return {
		gitAvailable,
		ghPath: gh,
		ghAuthenticated,
		ghRepoSlug,
		commits,
		branches,
		stashes,
		tags,
		runs,
		prs,
		issues,
		releases,
	};
}

export function runGitOrGhAction(
	rootPath: string,
	tool: "git" | "gh",
	args: string[],
): { ok: boolean; output: string } {
	const tc = resolveToolchains();
	const bin = tool === "gh" ? tc.ghPath : (tc.gitPath ?? "git");
	if (!bin) {
		return { ok: false, output: `${tool} executable not found on host.` };
	}
	const res = runCli(bin, rootPath, args);
	return {
		ok: res.ok,
		output: `${res.stdout}${res.stderr}`.trim() || (res.ok ? "Done." : "Command failed."),
	};
}
