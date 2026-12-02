import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import type {
	DockerContainerItem,
	DockerImageItem,
	DockerWorkbenchSnapshot,
	EncodingTransformResult,
	EnvFileSnapshot,
	EnvVarRow,
	HostPortEntry,
	HostProcessEntry,
	SystemTelemetrySnapshot,
} from "../shared/studioTypes";
import { listWorkspaceFiles } from "./nativeCore";
import { resolveToolchains } from "./toolchainResolver";

export function computeEncodingTransforms(input: string): EncodingTransformResult {
	let base64Decode = "";
	try {
		base64Decode = Buffer.from(input.trim(), "base64").toString("utf8");
	} catch {
		base64Decode = "<invalid base64>";
	}
	let urlDecode = "";
	try {
		urlDecode = decodeURIComponent(input);
	} catch {
		urlDecode = "<invalid URL encoding>";
	}

	let jwtDecoded: string | undefined;
	const parts = input.trim().split(".");
	if (parts.length === 3 && parts[0].length > 3 && parts[1].length > 3) {
		try {
			const hdr = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
			const pay = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
			jwtDecoded = JSON.stringify({ header: hdr, payload: pay }, null, 2);
		} catch {}
	}

	return {
		base64Encode: Buffer.from(input, "utf8").toString("base64"),
		base64Decode,
		urlEncode: encodeURIComponent(input),
		urlDecode,
		hexEncode: Buffer.from(input, "utf8").toString("hex"),
		htmlEscape: input
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;"),
		md5: createHash("md5").update(input, "utf8").digest("hex"),
		sha1: createHash("sha1").update(input, "utf8").digest("hex"),
		sha256: createHash("sha256").update(input, "utf8").digest("hex"),
		sha512: createHash("sha512").update(input, "utf8").digest("hex"),
		jwtDecoded,
	};
}

function parseDotEnv(content: string): {
	vars: EnvVarRow[];
	duplicateKeys: string[];
} {
	const vars: EnvVarRow[] = [];
	const seen = new Set<string>();
	const dups = new Set<string>();
	const lines = content.split(/\r?\n/);

	lines.forEach((raw, idx) => {
		const t = raw.trim();
		if (!t || t.startsWith("#")) return;
		const clean = t.startsWith("export ") ? t.slice(7).trim() : t;
		const eq = clean.indexOf("=");
		if (eq <= 0) return;
		const key = clean.slice(0, eq).trim();
		let value = clean.slice(eq + 1).trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}
		if (seen.has(key)) dups.add(key);
		seen.add(key);
		vars.push({ key, value, line: idx + 1 });
	});

	return { vars, duplicateKeys: [...dups] };
}

export function discoverEnvFiles(rootPath: string): EnvFileSnapshot[] {
	if (!existsSync(rootPath)) return [];
	const foundPaths = new Set<string>();
	try {
		for (const entry of readdirSync(rootPath, { withFileTypes: true })) {
			if (entry.isFile() && entry.name.startsWith(".env")) {
				foundPaths.add(join(rootPath, entry.name));
			}
		}
	} catch {}

	for (const rel of listWorkspaceFiles(rootPath)) {
		const base = rel.split(/[/\\]/).pop() ?? "";
		if (base.startsWith(".env")) {
			foundPaths.add(join(rootPath, rel));
		}
	}

	const parsedList = [...foundPaths].map((fp) => {
		const content = readFileSync(fp, "utf8");
		const parsed = parseDotEnv(content);
		return {
			filePath: fp,
			relPath: relative(rootPath, fp) || fp,
			...parsed,
		};
	});

	const exampleKeys = new Set<string>();
	for (const p of parsedList) {
		if (p.relPath.endsWith(".example") || p.relPath.endsWith(".sample")) {
			for (const v of p.vars) exampleKeys.add(v.key);
		}
	}

	return parsedList.map((p) => {
		const keySet = new Set(p.vars.map((v) => v.key));
		const missingFromExample =
			exampleKeys.size > 0 && !p.relPath.endsWith(".example")
				? [...exampleKeys].filter((k) => !keySet.has(k))
				: [];
		return {
			filePath: p.filePath,
			relPath: p.relPath,
			vars: p.vars,
			missingFromExample,
			duplicateKeys: p.duplicateKeys,
		};
	});
}

export function saveEnvFileVars(
	filePath: string,
	vars: Array<{ key: string; value: string }>,
): { ok: boolean; error?: string } {
	try {
		const body = vars
			.filter((v) => v.key.trim().length > 0)
			.map((v) => {
				const needsQuotes = /[\s#"']/.test(v.value);
				const val = needsQuotes ? `"${v.value.replace(/"/g, '\\"')}"` : v.value;
				return `${v.key.trim()}=${val}`;
			})
			.join("\n");
		writeFileSync(filePath, `${body}\n`, "utf8");
		return { ok: true };
	} catch (err) {
		return { ok: false, error: err instanceof Error ? err.message : String(err) };
	}
}

export async function getHostSystemTelemetry(): Promise<SystemTelemetrySnapshot> {
	const psScript = `
$procs = @{}
Get-Process | ForEach-Object { $procs[$_.Id] = $_ }
$ports = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Select-Object -First 40 | ForEach-Object {
  $pn = if ($procs.ContainsKey([int]$_.OwningProcess)) { $procs[[int]$_.OwningProcess].ProcessName } else { "pid_$($_.OwningProcess)" }
  [PSCustomObject]@{ localAddress = $_.LocalAddress; localPort = [int]$_.LocalPort; state = $_.State.ToString(); pid = [int]$_.OwningProcess; processName = $pn }
})
$topProcs = @(Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 35 | ForEach-Object {
  [PSCustomObject]@{ pid = [int]$_.Id; name = $_.ProcessName; cpuSeconds = [math]::Round([double]$_.CPU, 1); memoryMb = [math]::Round($_.WorkingSet64 / 1MB, 1) }
})
[PSCustomObject]@{ ports = $ports; processes = $topProcs } | ConvertTo-Json -Depth 3 -Compress
`;
	try {
		const proc = Bun.spawn(
			["powershell.exe", "-NoProfile", "-Command", psScript],
			{ stdout: "pipe", stderr: "pipe" },
		);
		const [out, err, code] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		if (code !== 0 || !out.trim()) {
			return { ports: [], processes: [], error: err.trim() || "Telemetry failed" };
		}
		const parsed = JSON.parse(out.trim()) as {
			ports?: HostPortEntry | HostPortEntry[];
			processes?: HostProcessEntry | HostProcessEntry[];
		};
		const ports = Array.isArray(parsed.ports)
			? parsed.ports
			: parsed.ports
				? [parsed.ports]
				: [];
		const processes = Array.isArray(parsed.processes)
			? parsed.processes
			: parsed.processes
				? [parsed.processes]
				: [];
		return { ports, processes };
	} catch (err) {
		return {
			ports: [],
			processes: [],
			error: err instanceof Error ? err.message : String(err),
		};
	}
}

export function killHostProcess(pid: number): { ok: boolean; error?: string } {
	if (!Number.isInteger(pid) || pid <= 4) {
		return { ok: false, error: "Invalid or protected PID" };
	}
	const res = Bun.spawnSync(
		["powershell.exe", "-NoProfile", "-Command", `Stop-Process -Id ${pid} -Force`],
		{ stdout: "pipe", stderr: "pipe" },
	);
	return res.exitCode === 0
		? { ok: true }
		: { ok: false, error: res.stderr.toString().trim() || "Kill failed" };
}

export function getDockerWorkbenchSnapshot(rootPath: string): DockerWorkbenchSnapshot {
	const tc = resolveToolchains();
	const docker = tc.dockerPath;
	const wsFiles = listWorkspaceFiles(rootPath);
	const dockerfiles = wsFiles.filter((f) => {
		const base = (f.split(/[/\\]/).pop() ?? "").toLowerCase();
		return base === "dockerfile" || base.startsWith("dockerfile.");
	});
	const composeFiles = wsFiles.filter((f) => {
		const base = (f.split(/[/\\]/).pop() ?? "").toLowerCase();
		return (
			base === "docker-compose.yml" ||
			base === "docker-compose.yaml" ||
			base === "compose.yml" ||
			base === "compose.yaml"
		);
	});

	if (!docker) {
		return {
			dockerPath: null,
			daemonRunning: false,
			composeFiles,
			dockerfiles,
			containers: [],
			images: [],
		};
	}

	const psRes = Bun.spawnSync(
		[docker, "ps", "-a", "--format", "{{json .}}"],
		{ cwd: rootPath, stdout: "pipe", stderr: "pipe" },
	);
	if (psRes.exitCode !== 0) {
		return {
			dockerPath: docker,
			daemonRunning: false,
			composeFiles,
			dockerfiles,
			containers: [],
			images: [],
			error: psRes.stderr.toString().trim() || "Docker daemon not running",
		};
	}

	const containers: DockerContainerItem[] = [];
	for (const line of psRes.stdout.toString().split(/\r?\n/)) {
		if (!line.trim()) continue;
		try {
			const c = JSON.parse(line);
			containers.push({
				id: String(c.ID ?? ""),
				name: String(c.Names ?? ""),
				image: String(c.Image ?? ""),
				status: String(c.Status ?? ""),
				state: String(c.State ?? ""),
				ports: String(c.Ports ?? ""),
			});
		} catch {}
	}

	const images: DockerImageItem[] = [];
	const imgRes = Bun.spawnSync(
		[docker, "images", "--format", "{{json .}}"],
		{ cwd: rootPath, stdout: "pipe", stderr: "pipe" },
	);
	if (imgRes.exitCode === 0) {
		for (const line of imgRes.stdout.toString().split(/\r?\n/)) {
			if (!line.trim()) continue;
			try {
				const img = JSON.parse(line);
				images.push({
					id: String(img.ID ?? ""),
					repository: String(img.Repository ?? ""),
					tag: String(img.Tag ?? ""),
					size: String(img.Size ?? ""),
				});
			} catch {}
		}
	}

	return {
		dockerPath: docker,
		daemonRunning: true,
		composeFiles,
		dockerfiles,
		containers,
		images,
	};
}

export async function runDockerCliAction(
	rootPath: string,
	args: string[],
): Promise<{ ok: boolean; output: string }> {
	const docker = resolveToolchains().dockerPath;
	if (!docker) return { ok: false, output: "Docker CLI not installed." };
	const proc = Bun.spawn([docker, ...args], {
		cwd: rootPath,
		stdout: "pipe",
		stderr: "pipe",
	});
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return {
		ok: code === 0,
		output: `${out}\n${err}`.trim() || (code === 0 ? "Done." : `Exit ${code}`),
	};
}
