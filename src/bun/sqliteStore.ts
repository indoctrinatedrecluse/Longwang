import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { LicenseTier } from "../shared/extensionTypes";
import type {
	AiChatMessage,
	AiProviderId,
	AiThreadSummary,
} from "../shared/aiTypes";
import type { CppRunConfig, CppRunConfigMode } from "../shared/ideTypes";
import type {
	ApiEnvironmentRecord,
	ApiSavedRequest,
	EditorBookmarkItem,
	UserSnippetItem,
	WorkspaceTaskItem,
} from "../shared/studioTypes";
import type { CrdtSnapshotRecord, WrenPreset } from "../shared/rpcSchema";

const DEFAULT_WREN_PRESETS: WrenPreset[] = [
	{
		id: "dragon-banner",
		name: "Dragon Metrics & Summary",
		description: "Inspect line count, byte size, and TODO/FIXME markers via Wren",
		script: `var lines = Editor.lines
var todos = 0
for (line in lines) {
  if (line.contains("TODO") || line.contains("FIXME")) todos = todos + 1
}
System.print("Longwang Wren Inspector")
System.print("Lines: %(Editor.lineCount) | Bytes: %(Editor.length)")
System.print("Markers (TODO/FIXME): %(todos)")`,
	},
	{
		id: "trim-trailing-spaces",
		name: "Trim Trailing Whitespace",
		description: "Strip trailing spaces/tabs from every line in the active buffer",
		script: `var updated = Editor.transformLines {|line, idx|
  while (line.endsWith(" ") || line.endsWith("\\t")) {
    line = line[0...-1]
  }
  return line
}
System.print("Trimmed %(Editor.lineCount) lines.")`,
	},
	{
		id: "number-lines",
		name: "Annotate Line Numbers",
		description: "Prefix non-empty lines with 1-based line numbers (demo transform)",
		script: `Editor.transformLines {|line, idx|
  if (line.trim() == "") return line
  return "%(idx + 1): %(line)"
}
System.print("Annotated %(Editor.lineCount) lines.")`,
	},
	{
		id: "sort-unique-lines",
		name: "Sort & Deduplicate Lines",
		description: "Alphabetically sort lines and remove duplicates in Wren",
		script: `var seen = {}
var unique = []
for (line in Editor.lines) {
  if (!seen.containsKey(line)) {
    seen[line] = true
    unique.add(line)
  }
}
unique.sort()
Editor.setText(unique.join("\\n"))
System.print("Kept %(unique.count) unique sorted lines.")`,
	},
];

export class SqliteStore {
	private db: Database;
	readonly dbPath: string;

	constructor(dbDir = join(homedir(), ".longwang")) {
		mkdirSync(dbDir, { recursive: true });
		this.dbPath = join(dbDir, "longwang.db");
		this.db = new Database(this.dbPath, { create: true });
		this.migrate();
	}

	private migrate(): void {
		this.db.run("PRAGMA journal_mode = WAL;");
		this.db.run(`
			CREATE TABLE IF NOT EXISTS workspaces (
				path TEXT PRIMARY KEY,
				last_opened_at TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS session_state (
				key TEXT PRIMARY KEY,
				value TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS crdt_snapshots (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				file_path TEXT NOT NULL,
				label TEXT NOT NULL,
				created_at TEXT NOT NULL,
				bytes_length INTEGER NOT NULL,
				snapshot_base64 TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_crdt_file ON crdt_snapshots(file_path, id DESC);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS wren_presets (
				id TEXT PRIMARY KEY,
				name TEXT NOT NULL,
				description TEXT NOT NULL,
				script TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS extension_states (
				id TEXT PRIMARY KEY,
				enabled INTEGER NOT NULL,
				updated_at TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS extension_overrides (
				conflict_key TEXT PRIMARY KEY,
				winner_id TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS extension_licenses (
				id TEXT PRIMARY KEY,
				entitled INTEGER NOT NULL,
				tier TEXT NOT NULL,
				license_key TEXT,
				updated_at TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS workspace_sessions (
				workspace_root TEXT PRIMARY KEY,
				open_files TEXT NOT NULL,
				active_file TEXT,
				updated_at TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS ai_credentials (
				provider_id TEXT PRIMARY KEY,
				encrypted_key TEXT NOT NULL,
				custom_base_url TEXT NOT NULL,
				default_model TEXT NOT NULL,
				discovered_models TEXT NOT NULL,
				updated_at TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS ai_threads (
				id TEXT PRIMARY KEY,
				title TEXT NOT NULL,
				workspace_root TEXT NOT NULL,
				provider_id TEXT NOT NULL,
				model TEXT NOT NULL,
				mode TEXT NOT NULL,
				updated_at TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS ai_messages (
				id TEXT PRIMARY KEY,
				thread_id TEXT NOT NULL,
				role TEXT NOT NULL,
				content TEXT NOT NULL,
				reasoning TEXT,
				meta_json TEXT,
				created_at TEXT NOT NULL
			);
		`);
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_ai_msg_thread ON ai_messages(thread_id, created_at ASC);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS cpp_run_configs (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				name TEXT NOT NULL,
				mode TEXT NOT NULL,
				target_name TEXT,
				executable_path TEXT,
				args TEXT NOT NULL DEFAULT '',
				cwd TEXT,
				build_config TEXT NOT NULL DEFAULT 'Debug',
				cpp_standard TEXT NOT NULL DEFAULT 'c++23',
				updated_at INTEGER NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS api_saved_requests (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				name TEXT NOT NULL,
				folder TEXT NOT NULL DEFAULT 'Default',
				method TEXT NOT NULL,
				url TEXT NOT NULL,
				headers_json TEXT NOT NULL,
				body TEXT NOT NULL,
				query_params_json TEXT NOT NULL DEFAULT '[]',
				auth_type TEXT NOT NULL DEFAULT 'none',
				auth_config_json TEXT NOT NULL DEFAULT '{}',
				body_mode TEXT NOT NULL DEFAULT 'json',
				graphql_vars_json TEXT NOT NULL DEFAULT '{}',
				test_script TEXT NOT NULL DEFAULT '',
				updated_at INTEGER NOT NULL
			);
		`);
		for (const colDef of [
			"folder TEXT NOT NULL DEFAULT 'Default'",
			"query_params_json TEXT NOT NULL DEFAULT '[]'",
			"auth_type TEXT NOT NULL DEFAULT 'none'",
			"auth_config_json TEXT NOT NULL DEFAULT '{}'",
			"body_mode TEXT NOT NULL DEFAULT 'json'",
			"graphql_vars_json TEXT NOT NULL DEFAULT '{}'",
			"test_script TEXT NOT NULL DEFAULT ''",
		]) {
			try {
				this.db.run(`ALTER TABLE api_saved_requests ADD COLUMN ${colDef};`);
			} catch {
				// column already exists
			}
		}
		this.db.run(`
			CREATE TABLE IF NOT EXISTS api_environments (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				name TEXT NOT NULL,
				variables_json TEXT NOT NULL,
				updated_at INTEGER NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS local_file_history (
				id TEXT PRIMARY KEY,
				file_path TEXT NOT NULL,
				content TEXT NOT NULL,
				byte_length INTEGER NOT NULL,
				created_at INTEGER NOT NULL
			);
		`);
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_local_hist_file ON local_file_history(file_path, created_at DESC);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS ssh_profiles (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				name TEXT NOT NULL,
				host TEXT NOT NULL,
				port INTEGER NOT NULL DEFAULT 22,
				username TEXT NOT NULL,
				key_path TEXT NOT NULL DEFAULT '',
				remote_dir TEXT NOT NULL DEFAULT '~',
				updated_at INTEGER NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS cron_jobs (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				name TEXT NOT NULL,
				expression TEXT NOT NULL,
				command TEXT NOT NULL,
				enabled INTEGER NOT NULL DEFAULT 1,
				last_run_at INTEGER,
				last_status TEXT
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS custom_tasks (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				name TEXT NOT NULL,
				command TEXT NOT NULL,
				cwd TEXT NOT NULL,
				detail TEXT
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS editor_bookmarks (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				file_path TEXT NOT NULL,
				line INTEGER NOT NULL,
				label TEXT NOT NULL,
				note TEXT NOT NULL DEFAULT '',
				created_at INTEGER NOT NULL
			);
		`);
		this.db.run(`
			CREATE TABLE IF NOT EXISTS user_snippets (
				id TEXT PRIMARY KEY,
				workspace_root TEXT NOT NULL,
				label TEXT NOT NULL,
				language TEXT NOT NULL,
				prefix TEXT NOT NULL,
				body TEXT NOT NULL,
				description TEXT NOT NULL DEFAULT '',
				updated_at INTEGER NOT NULL
			);
		`);

		const countRow = this.db
			.query("SELECT COUNT(*) as c FROM wren_presets")
			.get() as { c: number };
		if (countRow.c === 0) {
			const insert = this.db.prepare(
				"INSERT INTO wren_presets (id, name, description, script) VALUES (?, ?, ?, ?)",
			);
			for (const p of DEFAULT_WREN_PRESETS) {
				insert.run(p.id, p.name, p.description, p.script);
			}
		}
	}

	recordWorkspace(path: string): void {
		this.db
			.prepare(
				"INSERT INTO workspaces (path, last_opened_at) VALUES (?, ?) ON CONFLICT(path) DO UPDATE SET last_opened_at = excluded.last_opened_at",
			)
			.run(path, new Date().toISOString());
		this.setSession("workspaceRoot", path);
	}

	getRecentWorkspaces(limit = 8): string[] {
		const rows = this.db
			.query("SELECT path FROM workspaces ORDER BY last_opened_at DESC LIMIT ?")
			.all(limit) as Array<{ path: string }>;
		return rows.map((r) => r.path);
	}

	setSession(key: string, value: string): void {
		this.db
			.prepare(
				"INSERT INTO session_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
			)
			.run(key, value);
	}

	getSession(key: string): string | null {
		const row = this.db
			.query("SELECT value FROM session_state WHERE key = ?")
			.get(key) as { value: string } | null;
		return row?.value ?? null;
	}

	private normalizeRootKey(root: string): string {
		return root.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
	}

	saveOpenTabs(
		openFiles: string[],
		activeFile: string | null,
		workspaceRoot?: string,
	): void {
		this.setSession("openFiles", JSON.stringify(openFiles));
		this.setSession("activeFile", activeFile ?? "");
		if (workspaceRoot && workspaceRoot.trim().length > 0) {
			const norm = this.normalizeRootKey(workspaceRoot);
			this.db
				.prepare(
					"INSERT INTO workspace_sessions (workspace_root, open_files, active_file, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(workspace_root) DO UPDATE SET open_files = excluded.open_files, active_file = excluded.active_file, updated_at = excluded.updated_at",
				)
				.run(
					norm,
					JSON.stringify(openFiles),
					activeFile ?? "",
					new Date().toISOString(),
				);
		}
	}

	getOpenTabs(
		workspaceRoot?: string,
	): { openFiles: string[]; activeFile: string | null } {
		let rawFiles: string | null = null;
		let active: string | null = null;

		if (workspaceRoot && workspaceRoot.trim().length > 0) {
			const norm = this.normalizeRootKey(workspaceRoot);
			const row = this.db
				.query(
					"SELECT open_files, active_file FROM workspace_sessions WHERE workspace_root = ?",
				)
				.get(norm) as { open_files: string; active_file: string | null } | null;
			if (row) {
				rawFiles = row.open_files;
				active = row.active_file;
			} else {
				// First time opening this workspace: start clean instead of leaking tabs from another workspace
				return { openFiles: [], activeFile: null };
			}
		} else {
			rawFiles = this.getSession("openFiles");
			active = this.getSession("activeFile");
		}

		let openFiles: string[] = [];
		if (rawFiles) {
			try {
				const parsed = JSON.parse(rawFiles);
				if (Array.isArray(parsed)) {
					openFiles = parsed.filter((x) => typeof x === "string");
				}
			} catch {
				openFiles = [];
			}
		}
		return {
			openFiles,
			activeFile: active && active.length > 0 ? active : null,
		};
	}

	saveCrdtSnapshot(
		filePath: string,
		label: string,
		snapshotBase64: string,
	): CrdtSnapshotRecord[] {
		const bytesLength = Math.floor((snapshotBase64.length * 3) / 4);
		this.db
			.prepare(
				"INSERT INTO crdt_snapshots (file_path, label, created_at, bytes_length, snapshot_base64) VALUES (?, ?, ?, ?, ?)",
			)
			.run(
				filePath,
				label,
				new Date().toISOString(),
				bytesLength,
				snapshotBase64,
			);
		return this.listCrdtSnapshots(filePath);
	}

	listCrdtSnapshots(filePath: string, limit = 25): CrdtSnapshotRecord[] {
		const rows = this.db
			.query(
				"SELECT id, file_path as filePath, label, created_at as createdAt, bytes_length as bytesLength, snapshot_base64 as snapshotBase64 FROM crdt_snapshots WHERE file_path = ? ORDER BY id DESC LIMIT ?",
			)
			.all(filePath, limit) as CrdtSnapshotRecord[];
		return rows;
	}

	listWrenPresets(): WrenPreset[] {
		return this.db
			.query("SELECT id, name, description, script FROM wren_presets ORDER BY rowid ASC")
			.all() as WrenPreset[];
	}

	saveWrenPreset(preset: WrenPreset): WrenPreset[] {
		this.db
			.prepare(
				"INSERT INTO wren_presets (id, name, description, script) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, script = excluded.script",
			)
			.run(preset.id, preset.name, preset.description, preset.script);
		return this.listWrenPresets();
	}

	getExtensionEnabled(id: string): boolean | null {
		const row = this.db
			.query("SELECT enabled FROM extension_states WHERE id = ?")
			.get(id) as { enabled: number } | null;
		return row ? row.enabled !== 0 : null;
	}

	setExtensionEnabled(id: string, enabled: boolean): void {
		this.db
			.prepare(
				"INSERT INTO extension_states (id, enabled, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at",
			)
			.run(id, enabled ? 1 : 0, new Date().toISOString());
	}

	getExtensionOverrides(): Record<string, string> {
		const rows = this.db
			.query("SELECT conflict_key, winner_id FROM extension_overrides")
			.all() as Array<{ conflict_key: string; winner_id: string }>;
		const map: Record<string, string> = {};
		for (const r of rows) {
			map[r.conflict_key] = r.winner_id;
		}
		return map;
	}

	setExtensionOverride(conflictKey: string, winnerId: string | null): void {
		if (!winnerId) {
			this.db
				.prepare("DELETE FROM extension_overrides WHERE conflict_key = ?")
				.run(conflictKey);
			return;
		}
		this.db
			.prepare(
				"INSERT INTO extension_overrides (conflict_key, winner_id) VALUES (?, ?) ON CONFLICT(conflict_key) DO UPDATE SET winner_id = excluded.winner_id",
			)
			.run(conflictKey, winnerId);
	}

	getExtensionLicense(
		id: string,
	): { entitled: boolean; tier: LicenseTier } | null {
		const row = this.db
			.query("SELECT entitled, tier FROM extension_licenses WHERE id = ?")
			.get(id) as { entitled: number; tier: LicenseTier } | null;
		return row ? { entitled: row.entitled !== 0, tier: row.tier } : null;
	}

	setExtensionLicense(
		id: string,
		entitled: boolean,
		tier: LicenseTier,
		licenseKey?: string,
	): void {
		this.db
			.prepare(
				"INSERT INTO extension_licenses (id, entitled, tier, license_key, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET entitled = excluded.entitled, tier = excluded.tier, license_key = COALESCE(excluded.license_key, extension_licenses.license_key), updated_at = excluded.updated_at",
			)
			.run(id, entitled ? 1 : 0, tier, licenseKey ?? null, new Date().toISOString());
	}

	saveAiCredential(
		providerId: string,
		encryptedKey: string,
		customBaseUrl: string,
		defaultModel: string,
		discoveredModels: string[],
	): void {
		this.db
			.prepare(
				`INSERT INTO ai_credentials (provider_id, encrypted_key, custom_base_url, default_model, discovered_models, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?)
				 ON CONFLICT(provider_id) DO UPDATE SET
				   encrypted_key = excluded.encrypted_key,
				   custom_base_url = excluded.custom_base_url,
				   default_model = excluded.default_model,
				   discovered_models = excluded.discovered_models,
				   updated_at = excluded.updated_at`,
			)
			.run(
				providerId,
				encryptedKey,
				customBaseUrl,
				defaultModel,
				JSON.stringify(discoveredModels),
				new Date().toISOString(),
			);
	}

	getAiCredential(providerId: string): {
		encryptedKey: string;
		customBaseUrl: string;
		defaultModel: string;
		discoveredModels: string[];
	} | null {
		const row = this.db
			.query(
				"SELECT encrypted_key, custom_base_url, default_model, discovered_models FROM ai_credentials WHERE provider_id = ?",
			)
			.get(providerId) as {
			encrypted_key: string;
			custom_base_url: string;
			default_model: string;
			discovered_models: string;
		} | null;
		if (!row) return null;
		let models: string[] = [];
		try {
			const p = JSON.parse(row.discovered_models);
			if (Array.isArray(p)) models = p.filter((x) => typeof x === "string");
		} catch {}
		return {
			encryptedKey: row.encrypted_key,
			customBaseUrl: row.custom_base_url,
			defaultModel: row.default_model,
			discoveredModels: models,
		};
	}

	listAiCredentials(): Array<{
		providerId: AiProviderId;
		encryptedKey: string;
		customBaseUrl: string;
		defaultModel: string;
		discoveredModels: string[];
	}> {
		const rows = this.db
			.query(
				"SELECT provider_id, encrypted_key, custom_base_url, default_model, discovered_models FROM ai_credentials",
			)
			.all() as Array<{
			provider_id: AiProviderId;
			encrypted_key: string;
			custom_base_url: string;
			default_model: string;
			discovered_models: string;
		}>;
		return rows.map((r) => {
			let models: string[] = [];
			try {
				const p = JSON.parse(r.discovered_models);
				if (Array.isArray(p)) models = p.filter((x) => typeof x === "string");
			} catch {}
			return {
				providerId: r.provider_id,
				encryptedKey: r.encrypted_key,
				customBaseUrl: r.custom_base_url,
				defaultModel: r.default_model,
				discoveredModels: models,
			};
		});
	}

	saveAiThread(thread: AiThreadSummary): void {
		this.db
			.prepare(
				`INSERT INTO ai_threads (id, title, workspace_root, provider_id, model, mode, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   title = excluded.title,
				   workspace_root = excluded.workspace_root,
				   provider_id = excluded.provider_id,
				   model = excluded.model,
				   mode = excluded.mode,
				   updated_at = excluded.updated_at`,
			)
			.run(
				thread.id,
				thread.title,
				thread.workspaceRoot,
				thread.providerId,
				thread.model,
				thread.mode,
				thread.updatedAt,
			);
	}

	listAiThreads(workspaceRoot?: string, limit = 30): AiThreadSummary[] {
		const sql = workspaceRoot
			? "SELECT id, title, workspace_root as workspaceRoot, provider_id as providerId, model, mode, updated_at as updatedAt FROM ai_threads WHERE workspace_root = ? ORDER BY updated_at DESC LIMIT ?"
			: "SELECT id, title, workspace_root as workspaceRoot, provider_id as providerId, model, mode, updated_at as updatedAt FROM ai_threads ORDER BY updated_at DESC LIMIT ?";
		return (
			workspaceRoot
				? this.db.query(sql).all(workspaceRoot, limit)
				: this.db.query(sql).all(limit)
		) as AiThreadSummary[];
	}

	deleteAiThread(threadId: string): void {
		this.db.prepare("DELETE FROM ai_messages WHERE thread_id = ?").run(threadId);
		this.db.prepare("DELETE FROM ai_threads WHERE id = ?").run(threadId);
	}

	appendAiMessage(threadId: string, msg: AiChatMessage): void {
		const meta = JSON.stringify({
			toolCalls: msg.toolCalls ?? [],
			writes: msg.writes ?? [],
			commands: msg.commands ?? [],
			providerId: msg.providerId,
			model: msg.model,
		});
		this.db
			.prepare(
				`INSERT INTO ai_messages (id, thread_id, role, content, reasoning, meta_json, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   content = excluded.content,
				   reasoning = excluded.reasoning,
				   meta_json = excluded.meta_json`,
			)
			.run(
				msg.id,
				threadId,
				msg.role,
				msg.content,
				msg.reasoning ?? "",
				meta,
				msg.createdAt,
			);
	}

	getAiMessages(threadId: string): AiChatMessage[] {
		const rows = this.db
			.query(
				"SELECT id, role, content, reasoning, meta_json, created_at FROM ai_messages WHERE thread_id = ? ORDER BY rowid ASC",
			)
			.all(threadId) as Array<{
			id: string;
			role: "user" | "assistant";
			content: string;
			reasoning: string | null;
			meta_json: string | null;
			created_at: string;
		}>;
		return rows.map((r) => {
			let meta: any = {};
			if (r.meta_json) {
				try {
					meta = JSON.parse(r.meta_json);
				} catch {}
			}
			return {
				id: r.id,
				role: r.role,
				content: r.content,
				reasoning: r.reasoning || undefined,
				toolCalls: meta.toolCalls,
				writes: meta.writes,
				commands: meta.commands,
				providerId: meta.providerId,
				model: meta.model,
				createdAt: r.created_at,
			};
		});
	}

	listCppRunConfigs(workspaceRoot: string): CppRunConfig[] {
		const rows = this.db
			.query(
				`SELECT id, workspace_root as workspaceRoot, name, mode, target_name as targetName,
				        executable_path as executablePath, args, cwd, build_config as buildConfig,
				        cpp_standard as cppStandard, updated_at as updatedAt
				 FROM cpp_run_configs WHERE workspace_root = ? ORDER BY updated_at DESC`,
			)
			.all(workspaceRoot) as Array<{
			id: string;
			workspaceRoot: string;
			name: string;
			mode: string;
			targetName: string | null;
			executablePath: string | null;
			args: string;
			cwd: string | null;
			buildConfig: string;
			cppStandard: string;
			updatedAt: number;
		}>;
		return rows.map((r) => ({
			id: r.id,
			workspaceRoot: r.workspaceRoot,
			name: r.name,
			mode: (r.mode === "cmake-target" || r.mode === "executable"
				? r.mode
				: "active-file") as CppRunConfigMode,
			targetName: r.targetName ?? undefined,
			executablePath: r.executablePath ?? undefined,
			args: r.args ?? "",
			cwd: r.cwd ?? undefined,
			buildConfig: (r.buildConfig === "Release" || r.buildConfig === "RelWithDebInfo"
				? r.buildConfig
				: "Debug") as CppRunConfig["buildConfig"],
			cppStandard: (r.cppStandard === "c++20" || r.cppStandard === "c++17"
				? r.cppStandard
				: "c++23") as CppRunConfig["cppStandard"],
			updatedAt: r.updatedAt,
		}));
	}

	saveCppRunConfig(cfg: CppRunConfig): CppRunConfig[] {
		this.db
			.prepare(
				`INSERT INTO cpp_run_configs
				 (id, workspace_root, name, mode, target_name, executable_path, args, cwd, build_config, cpp_standard, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   name = excluded.name,
				   mode = excluded.mode,
				   target_name = excluded.target_name,
				   executable_path = excluded.executable_path,
				   args = excluded.args,
				   cwd = excluded.cwd,
				   build_config = excluded.build_config,
				   cpp_standard = excluded.cpp_standard,
				   updated_at = excluded.updated_at`,
			)
			.run(
				cfg.id,
				cfg.workspaceRoot,
				cfg.name,
				cfg.mode,
				cfg.targetName ?? null,
				cfg.executablePath ?? null,
				cfg.args ?? "",
				cfg.cwd ?? null,
				cfg.buildConfig,
				cfg.cppStandard,
				cfg.updatedAt || Date.now(),
			);
		return this.listCppRunConfigs(cfg.workspaceRoot);
	}

	deleteCppRunConfig(workspaceRoot: string, id: string): CppRunConfig[] {
		this.db
			.prepare("DELETE FROM cpp_run_configs WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listCppRunConfigs(workspaceRoot);
	}

	listApiRequests(workspaceRoot: string): ApiSavedRequest[] {
		return this.db
			.query(
				`SELECT id, workspace_root as workspaceRoot, name, folder, method, url,
				        headers_json as headersJson, body,
				        query_params_json as queryParamsJson,
				        auth_type as authType,
				        auth_config_json as authConfigJson,
				        body_mode as bodyMode,
				        graphql_vars_json as graphqlVarsJson,
				        test_script as testScript,
				        updated_at as updatedAt
				 FROM api_saved_requests WHERE workspace_root = ? ORDER BY folder ASC, updated_at DESC`,
			)
			.all(workspaceRoot) as ApiSavedRequest[];
	}

	saveApiRequest(req: ApiSavedRequest): ApiSavedRequest[] {
		this.db
			.prepare(
				`INSERT INTO api_saved_requests (
					id, workspace_root, name, folder, method, url, headers_json, body,
					query_params_json, auth_type, auth_config_json, body_mode, graphql_vars_json, test_script, updated_at
				 )
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   name = excluded.name,
				   folder = excluded.folder,
				   method = excluded.method,
				   url = excluded.url,
				   headers_json = excluded.headers_json,
				   body = excluded.body,
				   query_params_json = excluded.query_params_json,
				   auth_type = excluded.auth_type,
				   auth_config_json = excluded.auth_config_json,
				   body_mode = excluded.body_mode,
				   graphql_vars_json = excluded.graphql_vars_json,
				   test_script = excluded.test_script,
				   updated_at = excluded.updated_at`,
			)
			.run(
				req.id,
				req.workspaceRoot,
				req.name,
				req.folder ?? "Default",
				req.method,
				req.url,
				req.headersJson,
				req.body,
				req.queryParamsJson ?? "[]",
				req.authType ?? "none",
				req.authConfigJson ?? "{}",
				req.bodyMode ?? "json",
				req.graphqlVarsJson ?? "{}",
				req.testScript ?? "",
				req.updatedAt || Date.now(),
			);
		return this.listApiRequests(req.workspaceRoot);
	}

	deleteApiRequest(workspaceRoot: string, id: string): ApiSavedRequest[] {
		this.db
			.prepare("DELETE FROM api_saved_requests WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listApiRequests(workspaceRoot);
	}

	listApiEnvironments(workspaceRoot: string): ApiEnvironmentRecord[] {
		const rows = this.db
			.query(
				`SELECT id, workspace_root as workspaceRoot, name, variables_json as variablesJson, updated_at as updatedAt
				 FROM api_environments WHERE workspace_root = ? ORDER BY name ASC`,
			)
			.all(workspaceRoot) as Array<{
			id: string;
			workspaceRoot: string;
			name: string;
			variablesJson: string;
			updatedAt: number;
		}>;
		return rows.map((r) => {
			let variables: ApiEnvironmentRecord["variables"] = [];
			try {
				variables = JSON.parse(r.variablesJson);
			} catch {
				variables = [];
			}
			return {
				id: r.id,
				workspaceRoot: r.workspaceRoot,
				name: r.name,
				variables,
				updatedAt: r.updatedAt,
			};
		});
	}

	saveApiEnvironment(env: ApiEnvironmentRecord): ApiEnvironmentRecord[] {
		this.db
			.prepare(
				`INSERT INTO api_environments (id, workspace_root, name, variables_json, updated_at)
				 VALUES (?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   name = excluded.name,
				   variables_json = excluded.variables_json,
				   updated_at = excluded.updated_at`,
			)
			.run(
				env.id,
				env.workspaceRoot,
				env.name,
				JSON.stringify(env.variables ?? []),
				env.updatedAt || Date.now(),
			);
		return this.listApiEnvironments(env.workspaceRoot);
	}

	deleteApiEnvironment(workspaceRoot: string, id: string): ApiEnvironmentRecord[] {
		this.db
			.prepare("DELETE FROM api_environments WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listApiEnvironments(workspaceRoot);
	}

	listCustomTasks(workspaceRoot: string): WorkspaceTaskItem[] {
		const rows = this.db
			.query(
				`SELECT id, name, command, cwd, detail FROM custom_tasks WHERE workspace_root = ? ORDER BY name ASC`,
			)
			.all(workspaceRoot) as Array<{
			id: string;
			name: string;
			command: string;
			cwd: string;
			detail: string | null;
		}>;
		return rows.map((r) => ({
			id: r.id,
			name: r.name,
			command: r.command,
			cwd: r.cwd,
			source: "custom" as const,
			detail: r.detail ?? undefined,
		}));
	}

	saveCustomTask(workspaceRoot: string, task: WorkspaceTaskItem): WorkspaceTaskItem[] {
		this.db
			.prepare(
				`INSERT INTO custom_tasks (id, workspace_root, name, command, cwd, detail)
				 VALUES (?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   name = excluded.name,
				   command = excluded.command,
				   cwd = excluded.cwd,
				   detail = excluded.detail`,
			)
			.run(task.id, workspaceRoot, task.name, task.command, task.cwd, task.detail ?? null);
		return this.listCustomTasks(workspaceRoot);
	}

	deleteCustomTask(workspaceRoot: string, id: string): WorkspaceTaskItem[] {
		this.db
			.prepare("DELETE FROM custom_tasks WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listCustomTasks(workspaceRoot);
	}

	listBookmarks(workspaceRoot: string): EditorBookmarkItem[] {
		return this.db
			.query(
				`SELECT id, workspace_root as workspaceRoot, file_path as filePath, line, label, note, created_at as createdAt
				 FROM editor_bookmarks WHERE workspace_root = ? ORDER BY created_at DESC`,
			)
			.all(workspaceRoot) as EditorBookmarkItem[];
	}

	saveBookmark(item: EditorBookmarkItem): EditorBookmarkItem[] {
		this.db
			.prepare(
				`INSERT INTO editor_bookmarks (id, workspace_root, file_path, line, label, note, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   line = excluded.line,
				   label = excluded.label,
				   note = excluded.note`,
			)
			.run(
				item.id,
				item.workspaceRoot,
				item.filePath,
				item.line,
				item.label,
				item.note,
				item.createdAt || Date.now(),
			);
		return this.listBookmarks(item.workspaceRoot);
	}

	deleteBookmark(workspaceRoot: string, id: string): EditorBookmarkItem[] {
		this.db
			.prepare("DELETE FROM editor_bookmarks WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listBookmarks(workspaceRoot);
	}

	listUserSnippets(workspaceRoot: string): UserSnippetItem[] {
		return this.db
			.query(
				`SELECT id, workspace_root as workspaceRoot, label, language, prefix, body, description, updated_at as updatedAt
				 FROM user_snippets WHERE workspace_root = ? ORDER BY updated_at DESC`,
			)
			.all(workspaceRoot) as UserSnippetItem[];
	}

	saveUserSnippet(item: UserSnippetItem): UserSnippetItem[] {
		this.db
			.prepare(
				`INSERT INTO user_snippets (id, workspace_root, label, language, prefix, body, description, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   label = excluded.label,
				   language = excluded.language,
				   prefix = excluded.prefix,
				   body = excluded.body,
				   description = excluded.description,
				   updated_at = excluded.updated_at`,
			)
			.run(
				item.id,
				item.workspaceRoot,
				item.label,
				item.language,
				item.prefix,
				item.body,
				item.description,
				item.updatedAt || Date.now(),
			);
		return this.listUserSnippets(item.workspaceRoot);
	}

	deleteUserSnippet(workspaceRoot: string, id: string): UserSnippetItem[] {
		this.db
			.prepare("DELETE FROM user_snippets WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listUserSnippets(workspaceRoot);
	}

	saveLocalFileRevision(filePath: string, content: string): void {
		const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		this.db
			.prepare(
				`INSERT INTO local_file_history (id, file_path, content, byte_length, created_at)
				 VALUES (?, ?, ?, ?, ?)`,
			)
			.run(id, filePath, content, Buffer.byteLength(content, "utf8"), Date.now());
		this.db
			.prepare(
				`DELETE FROM local_file_history
				 WHERE file_path = ? AND id NOT IN (
				   SELECT id FROM local_file_history WHERE file_path = ? ORDER BY created_at DESC LIMIT 30
				 )`,
			)
			.run(filePath, filePath);
	}

	listLocalFileRevisions(filePath: string): Array<{
		id: string;
		filePath: string;
		content: string;
		byteLength: number;
		createdAt: number;
	}> {
		return this.db
			.query(
				`SELECT id, file_path as filePath, content, byte_length as byteLength, created_at as createdAt
				 FROM local_file_history WHERE file_path = ? ORDER BY created_at DESC LIMIT 30`,
			)
			.all(filePath) as Array<{
			id: string;
			filePath: string;
			content: string;
			byteLength: number;
			createdAt: number;
		}>;
	}

	listSshProfiles(workspaceRoot: string): Array<{
		id: string;
		workspaceRoot: string;
		name: string;
		host: string;
		port: number;
		username: string;
		keyPath: string;
		remoteDir: string;
		updatedAt: number;
	}> {
		return this.db
			.query(
				`SELECT id, workspace_root as workspaceRoot, name, host, port, username,
				        key_path as keyPath, remote_dir as remoteDir, updated_at as updatedAt
				 FROM ssh_profiles WHERE workspace_root = ? ORDER BY name ASC`,
			)
			.all(workspaceRoot) as any[];
	}

	saveSshProfile(p: {
		id: string;
		workspaceRoot: string;
		name: string;
		host: string;
		port: number;
		username: string;
		keyPath: string;
		remoteDir: string;
	}) {
		this.db
			.prepare(
				`INSERT INTO ssh_profiles (id, workspace_root, name, host, port, username, key_path, remote_dir, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   name = excluded.name, host = excluded.host, port = excluded.port,
				   username = excluded.username, key_path = excluded.key_path,
				   remote_dir = excluded.remote_dir, updated_at = excluded.updated_at`,
			)
			.run(
				p.id,
				p.workspaceRoot,
				p.name,
				p.host,
				p.port || 22,
				p.username,
				p.keyPath || "",
				p.remoteDir || "~",
				Date.now(),
			);
		return this.listSshProfiles(p.workspaceRoot);
	}

	deleteSshProfile(workspaceRoot: string, id: string) {
		this.db
			.prepare("DELETE FROM ssh_profiles WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listSshProfiles(workspaceRoot);
	}

	listCronJobs(workspaceRoot: string): Array<{
		id: string;
		workspaceRoot: string;
		name: string;
		expression: string;
		command: string;
		enabled: boolean;
		lastRunAt: number | null;
		lastStatus: string | null;
	}> {
		const rows = this.db
			.query(
				`SELECT id, workspace_root as workspaceRoot, name, expression, command,
				        enabled, last_run_at as lastRunAt, last_status as lastStatus
				 FROM cron_jobs WHERE workspace_root = ? ORDER BY name ASC`,
			)
			.all(workspaceRoot) as any[];
		return rows.map((r) => ({ ...r, enabled: Boolean(r.enabled) }));
	}

	saveCronJob(job: {
		id: string;
		workspaceRoot: string;
		name: string;
		expression: string;
		command: string;
		enabled: boolean;
		lastRunAt?: number | null;
		lastStatus?: string | null;
	}) {
		this.db
			.prepare(
				`INSERT INTO cron_jobs (id, workspace_root, name, expression, command, enabled, last_run_at, last_status)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET
				   name = excluded.name, expression = excluded.expression, command = excluded.command,
				   enabled = excluded.enabled, last_run_at = COALESCE(excluded.last_run_at, cron_jobs.last_run_at),
				   last_status = COALESCE(excluded.last_status, cron_jobs.last_status)`,
			)
			.run(
				job.id,
				job.workspaceRoot,
				job.name,
				job.expression,
				job.command,
				job.enabled ? 1 : 0,
				job.lastRunAt ?? null,
				job.lastStatus ?? null,
			);
		return this.listCronJobs(job.workspaceRoot);
	}

	deleteCronJob(workspaceRoot: string, id: string) {
		this.db
			.prepare("DELETE FROM cron_jobs WHERE id = ? AND workspace_root = ?")
			.run(id, workspaceRoot);
		return this.listCronJobs(workspaceRoot);
	}

	close(): void {
		this.db.close(true);
	}
}
