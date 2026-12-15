import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

export interface EditorConfigSettings {
	indentStyle?: "space" | "tab";
	indentSize?: number;
	endOfLine?: "lf" | "crlf";
	trimTrailingWhitespace?: boolean;
	insertFinalNewline?: boolean;
}

export function resolveEditorConfigForFile(
	filePath: string,
	rootPath: string,
): EditorConfigSettings {
	const cfgPath = path.join(rootPath, ".editorconfig");
	if (!existsSync(cfgPath)) return {};
	const lines = readFileSync(cfgPath, "utf8").split(/\r?\n/);
	const fileName = path.basename(filePath);
	const settings: EditorConfigSettings = {};
	let active = false;

	for (const raw of lines) {
		const line = raw.trim();
		if (!line || line.startsWith("#") || line.startsWith(";")) continue;
		if (line.startsWith("[") && line.endsWith("]")) {
			const glob = line.slice(1, -1).trim();
			if (glob === "*") {
				active = true;
			} else if (glob.startsWith("*.{") && glob.endsWith("}")) {
				const exts = glob.slice(3, -1).split(",").map((s) => `.${s.trim()}`);
				active = exts.some((ext) => fileName.toLowerCase().endsWith(ext.toLowerCase()));
			} else if (glob.startsWith("*.")) {
				active = fileName.toLowerCase().endsWith(glob.slice(1).toLowerCase());
			} else {
				active = fileName.toLowerCase() === glob.toLowerCase();
			}
			continue;
		}
		if (!active) continue;
		const eq = line.indexOf("=");
		if (eq <= 0) continue;
		const k = line.slice(0, eq).trim().toLowerCase();
		const v = line.slice(eq + 1).trim().toLowerCase();
		if (k === "indent_style" && (v === "space" || v === "tab")) settings.indentStyle = v;
		else if (k === "indent_size") {
			const n = Number.parseInt(v, 10);
			if (n > 0) settings.indentSize = n;
		} else if (k === "end_of_line" && (v === "lf" || v === "crlf")) {
			settings.endOfLine = v;
		} else if (k === "trim_trailing_whitespace") {
			settings.trimTrailingWhitespace = v === "true";
		} else if (k === "insert_final_newline") {
			settings.insertFinalNewline = v === "true";
		}
	}
	return settings;
}

export function formatDocumentByLanguage(
	filePath: string,
	text: string,
	rootPath?: string,
): { formatted: string; formatterUsed: string; changed: boolean } {
	const ext = path.extname(filePath).toLowerCase();
	if (ext === ".json") {
		try {
			const pretty = `${JSON.stringify(JSON.parse(text), null, 2)}\n`;
			return { formatted: pretty, formatterUsed: "json-native", changed: pretty !== text };
		} catch {}
	}
	const runStdin = (exe: string, args: string[]) => {
		const res = Bun.spawnSync([exe, ...args], {
			cwd: rootPath || path.dirname(filePath),
			stdin: new TextEncoder().encode(text),
			stdout: "pipe",
			stderr: "pipe",
		});
		if (res.exitCode === 0) {
			const out = new TextDecoder().decode(res.stdout);
			return { formatted: out, formatterUsed: exe, changed: out !== text };
		}
		return null;
	};

	if ([".c", ".cpp", ".cc", ".cxx", ".h", ".hpp", ".hxx"].includes(ext)) {
		const cf = Bun.which("clang-format");
		if (cf) {
			const r = runStdin(cf, [`--assume-filename=${filePath}`]);
			if (r) return r;
		}
	}
	if (ext === ".rs") {
		const rf = Bun.which("rustfmt");
		if (rf) {
			const r = runStdin(rf, []);
			if (r) return r;
		}
	}
	if (ext === ".go") {
		const gf = Bun.which("gofmt");
		if (gf) {
			const r = runStdin(gf, []);
			if (r) return r;
		}
	}
	if (ext === ".py") {
		const ruff = Bun.which("ruff");
		if (ruff) {
			const r = runStdin(ruff, ["format", "--stdin-filename", filePath, "-"]);
			if (r) return r;
		}
	}
	if ([".ts", ".tsx", ".js", ".jsx", ".css", ".html", ".md", ".yaml", ".yml"].includes(ext)) {
		const biome = Bun.which("biome");
		if (biome) {
			const r = runStdin(biome, ["format", "--stdin-file-path", filePath]);
			if (r) return r;
		}
		const prettier = Bun.which("prettier");
		if (prettier) {
			const r = runStdin(prettier, ["--stdin-filepath", filePath]);
			if (r) return r;
		}
	}
	return { formatted: text, formatterUsed: "none", changed: false };
}

export interface LogEntryParsed {
	lineNo: number;
	raw: string;
	level: "ERROR" | "WARN" | "INFO" | "DEBUG";
	timestamp?: string;
	message?: string;
}

export function tailAndParseLogFile(
	filePath: string,
	maxLines = 250,
	levelFilter?: string,
): { ok: boolean; sizeBytes: number; entries: LogEntryParsed[]; error?: string } {
	if (!existsSync(filePath)) {
		return { ok: false, sizeBytes: 0, entries: [], error: `File not found: ${filePath}` };
	}
	const sizeBytes = statSync(filePath).size;
	const raw = readFileSync(filePath, "utf8");
	const lines = raw.split(/\r?\n/);
	const startIdx = Math.max(0, lines.length - maxLines);
	const entries: LogEntryParsed[] = [];

	for (let i = startIdx; i < lines.length; i++) {
		const text = lines[i];
		if (!text.trim()) continue;
		let level: LogEntryParsed["level"] = "INFO";
		let timestamp: string | undefined;
		let message: string | undefined;
		if (text.trimStart().startsWith("{")) {
			try {
				const obj = JSON.parse(text);
				const lvl = String(obj.level ?? obj.severity ?? "INFO").toUpperCase();
				if (lvl.includes("ERR") || lvl.includes("FATAL")) level = "ERROR";
				else if (lvl.includes("WARN")) level = "WARN";
				else if (lvl.includes("DEBUG") || lvl.includes("TRACE")) level = "DEBUG";
				timestamp = obj.timestamp || obj.time || obj.ts;
				message = obj.msg || obj.message || text;
			} catch {}
		} else {
			if (/\b(ERROR|FATAL|EXCEPTION|FAIL)\b/i.test(text)) level = "ERROR";
			else if (/\bWARN(?:ING)?\b/i.test(text)) level = "WARN";
			else if (/\bDEBUG|TRACE\b/i.test(text)) level = "DEBUG";
		}
		if (levelFilter && levelFilter !== "ALL" && level !== levelFilter) continue;
		entries.push({ lineNo: i + 1, raw: text, level, timestamp, message });
	}
	return { ok: true, sizeBytes, entries };
}

export function computeNextCronRuns(expr: string, count = 8, fromDate = new Date()): string[] {
	const parts = expr.trim().split(/\s+/);
	if (parts.length !== 5) return [];

	const matchField = (field: string, value: number): boolean => {
		if (field === "*") return true;
		for (const seg of field.split(",")) {
			if (seg.startsWith("*/")) {
				const step = Number.parseInt(seg.slice(2), 10);
				if (step > 0 && value % step === 0) return true;
			} else if (seg.includes("-")) {
				const [a, b] = seg.split("-").map((x) => Number.parseInt(x, 10));
				if (!Number.isNaN(a) && !Number.isNaN(b) && value >= a && value <= b) return true;
			} else {
				const n = Number.parseInt(seg, 10);
				if (n === value) return true;
			}
		}
		return false;
	};

	const out: string[] = [];
	const cursor = new Date(fromDate.getTime());
	cursor.setSeconds(0, 0);
	cursor.setMinutes(cursor.getMinutes() + 1);

	for (let iter = 0; iter < 50_000 && out.length < count; iter++) {
		if (
			matchField(parts[0], cursor.getMinutes()) &&
			matchField(parts[1], cursor.getHours()) &&
			matchField(parts[2], cursor.getDate()) &&
			matchField(parts[3], cursor.getMonth() + 1) &&
			matchField(parts[4], cursor.getDay())
		) {
			out.push(cursor.toLocaleString());
		}
		cursor.setMinutes(cursor.getMinutes() + 1);
	}
	return out;
}

export async function auditWorkspaceDependencies(rootPath: string): Promise<{
	ecosystems: Array<{
		ecosystem: "node/bun" | "rust" | "python" | "cpp";
		manifestFile: string;
		dependencies: Array<{ name: string; version: string; kind: "prod" | "dev" }>;
		auditSummary: string;
	}>;
}> {
	const ecosystems: Array<{
		ecosystem: "node/bun" | "rust" | "python" | "cpp";
		manifestFile: string;
		dependencies: Array<{ name: string; version: string; kind: "prod" | "dev" }>;
		auditSummary: string;
	}> = [];

	const pkgPath = path.join(rootPath, "package.json");
	if (existsSync(pkgPath)) {
		try {
			const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
			const deps: Array<{ name: string; version: string; kind: "prod" | "dev" }> = [];
			for (const [k, v] of Object.entries<string>(pkg.dependencies ?? {})) {
				deps.push({ name: k, version: String(v), kind: "prod" });
			}
			for (const [k, v] of Object.entries<string>(pkg.devDependencies ?? {})) {
				deps.push({ name: k, version: String(v), kind: "dev" });
			}
			ecosystems.push({
				ecosystem: "node/bun",
				manifestFile: "package.json",
				dependencies: deps,
				auditSummary: `${deps.length} declared JS/TS package(s)`,
			});
		} catch {}
	}

	const cargoPath = path.join(rootPath, "Cargo.toml");
	if (existsSync(cargoPath)) {
		const text = readFileSync(cargoPath, "utf8");
		const deps: Array<{ name: string; version: string; kind: "prod" | "dev" }> = [];
		let inDeps = false;
		for (const ln of text.split(/\r?\n/)) {
			const t = ln.trim();
			if (t.startsWith("[")) {
				inDeps = t === "[dependencies]" || t === "[dev-dependencies]";
				continue;
			}
			if (inDeps && t.includes("=")) {
				const [name, ver] = t.split("=").map((s) => s.trim());
				deps.push({ name, version: ver.replace(/["']/g, ""), kind: "prod" });
			}
		}
		ecosystems.push({
			ecosystem: "rust",
			manifestFile: "Cargo.toml",
			dependencies: deps,
			auditSummary: `${deps.length} Cargo crate(s)`,
		});
	}

	const reqPath = path.join(rootPath, "requirements.txt");
	if (existsSync(reqPath)) {
		const deps = readFileSync(reqPath, "utf8")
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter((l) => l && !l.startsWith("#"))
			.map((l) => {
				const [name, version = "*"] = l.split(/==|>=|<=|~=/);
				return { name: name.trim(), version: version.trim(), kind: "prod" as const };
			});
		ecosystems.push({
			ecosystem: "python",
			manifestFile: "requirements.txt",
			dependencies: deps,
			auditSummary: `${deps.length} Python requirement(s)`,
		});
	}

	const vcpkgPath = path.join(rootPath, "vcpkg.json");
	if (existsSync(vcpkgPath)) {
		try {
			const v = JSON.parse(readFileSync(vcpkgPath, "utf8"));
			const deps = (v.dependencies ?? []).map((d: any) => ({
				name: typeof d === "string" ? d : String(d.name),
				version: typeof d === "object" ? String(d["version>="] ?? "latest") : "latest",
				kind: "prod" as const,
			}));
			ecosystems.push({
				ecosystem: "cpp",
				manifestFile: "vcpkg.json",
				dependencies: deps,
				auditSummary: `${deps.length} vcpkg C++ port(s)`,
			});
		} catch {}
	}

	return { ecosystems };
}

export async function runSshRemoteCommand(params: {
	host: string;
	port: number;
	username: string;
	keyPath?: string;
	command: string;
}): Promise<{ ok: boolean; exitCode: number; output: string }> {
	const sshExe = Bun.which("ssh");
	if (!sshExe) {
		return { ok: false, exitCode: -1, output: "OpenSSH client (`ssh`) not found on PATH." };
	}
	const args = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-p", String(params.port || 22)];
	if (params.keyPath?.trim()) {
		args.push("-i", params.keyPath.trim());
	}
	args.push(`${params.username}@${params.host}`, params.command);
	const proc = Bun.spawn([sshExe, ...args], { stdout: "pipe", stderr: "pipe" });
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return {
		ok: exitCode === 0,
		exitCode,
		output: `${stdout}${stderr ? `\n${stderr}` : ""}`.trim(),
	};
}

export async function getGhCommunitySnapshot(rootPath: string): Promise<{
	ghAvailable: boolean;
	prs: Array<{ number: number; title: string; state: string; author: string; url: string }>;
	issues: Array<{ number: number; title: string; state: string; author: string; url: string }>;
	gists: Array<{ id: string; description: string; public: boolean; url: string }>;
	error?: string;
}> {
	const gh = Bun.which("gh");
	if (!gh) {
		return { ghAvailable: false, prs: [], issues: [], gists: [], error: "`gh` CLI not found on PATH." };
	}
	const runJson = async (args: string[]) => {
		const p = Bun.spawn([gh, ...args], { cwd: rootPath, stdout: "pipe", stderr: "pipe" });
		const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
		if (code !== 0) return [];
		try {
			return JSON.parse(out);
		} catch {
			return [];
		}
	};
	const [prsRaw, issuesRaw, gistsRaw] = await Promise.all([
		runJson(["pr", "list", "--limit", "15", "--json", "number,title,state,author,url"]),
		runJson(["issue", "list", "--limit", "15", "--json", "number,title,state,author,url"]),
		runJson(["gist", "list", "--limit", "10"]),
	]);
	return {
		ghAvailable: true,
		prs: (Array.isArray(prsRaw) ? prsRaw : []).map((p: any) => ({
			number: Number(p.number),
			title: String(p.title ?? ""),
			state: String(p.state ?? "OPEN"),
			author: String(p.author?.login ?? ""),
			url: String(p.url ?? ""),
		})),
		issues: (Array.isArray(issuesRaw) ? issuesRaw : []).map((i: any) => ({
			number: Number(i.number),
			title: String(i.title ?? ""),
			state: String(i.state ?? "OPEN"),
			author: String(i.author?.login ?? ""),
			url: String(i.url ?? ""),
		})),
		gists: Array.isArray(gistsRaw) ? gistsRaw : [],
	};
}
