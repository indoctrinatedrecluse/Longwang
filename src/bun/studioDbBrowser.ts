import { Database } from "bun:sqlite";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type {
	DbDataSourceItem,
	DbQueryResult,
	DbTableSchema,
} from "../shared/studioTypes";
import { listWorkspaceFiles } from "./nativeCore";
import { resolveToolchains } from "./toolchainResolver";

export function discoverWorkspaceDatabases(
	rootPath: string,
	appDbPath?: string,
): DbDataSourceItem[] {
	const items: DbDataSourceItem[] = [];
	if (appDbPath && existsSync(appDbPath)) {
		try {
			items.push({
				path: appDbPath,
				relPath: "Longwang Internal State DB (.db)",
				kind: "sqlite",
				sizeBytes: statSync(appDbPath).size,
			});
		} catch {}
	}

	const files = listWorkspaceFiles(rootPath);
	for (const rel of files) {
		const lower = rel.toLowerCase();
		let kind: DbDataSourceItem["kind"] | null = null;
		if (lower.endsWith(".db") || lower.endsWith(".sqlite") || lower.endsWith(".sqlite3")) {
			kind = "sqlite";
		} else if (lower.endsWith(".duckdb")) {
			kind = "duckdb";
		} else if (lower.endsWith(".csv")) {
			kind = "csv";
		} else if (lower.endsWith(".tsv")) {
			kind = "tsv";
		}
		if (!kind) continue;
		const abs = join(rootPath, rel);
		try {
			items.push({
				path: abs,
				relPath: rel,
				kind,
				sizeBytes: statSync(abs).size,
			});
		} catch {}
	}
	return items;
}

function parseDelimitedText(text: string, delim: string): {
	columns: string[];
	rows: Array<Record<string, unknown>>;
} {
	const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
	if (lines.length === 0) return { columns: [], rows: [] };

	const splitRow = (line: string): string[] => {
		const cells: string[] = [];
		let cur = "";
		let inQuotes = false;
		for (let i = 0; i < line.length; i++) {
			const ch = line[i];
			if (ch === '"') {
				if (inQuotes && line[i + 1] === '"') {
					cur += '"';
					i++;
				} else {
					inQuotes = !inQuotes;
				}
			} else if (ch === delim && !inQuotes) {
				cells.push(cur);
				cur = "";
			} else {
				cur += ch;
			}
		}
		cells.push(cur);
		return cells;
	};

	const columns = splitRow(lines[0]).map((c, idx) => c.trim() || `col_${idx + 1}`);
	const rows: Array<Record<string, unknown>> = [];
	for (const ln of lines.slice(1, 501)) {
		const vals = splitRow(ln);
		const obj: Record<string, unknown> = {};
		columns.forEach((col, i) => {
			obj[col] = vals[i] ?? "";
		});
		rows.push(obj);
	}
	return { columns, rows };
}

export function inspectDbSchema(sourcePath: string): DbTableSchema[] {
	if (!existsSync(sourcePath)) return [];
	const lower = sourcePath.toLowerCase();
	if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
		const delim = lower.endsWith(".tsv") ? "\t" : ",";
		const parsed = parseDelimitedText(readFileSync(sourcePath, "utf8"), delim);
		return [
			{
				name: "CSV_DATA",
				kind: "csv",
				rowCount: parsed.rows.length,
				columns: parsed.columns.map((c) => ({ name: c, type: "TEXT" })),
			},
		];
	}

	if (lower.endsWith(".duckdb")) {
		const duckdb = resolveToolchains().duckdbPath;
		if (!duckdb) return [];
		try {
			const res = Bun.spawnSync(
				[duckdb, sourcePath, "-json", "-c", "SHOW TABLES"],
				{ stdout: "pipe", stderr: "pipe" },
			);
			if (res.exitCode === 0) {
				const arr = JSON.parse(res.stdout.toString()) as Array<{ name: string }>;
				return arr.map((r) => ({ name: r.name, kind: "table", columns: [] }));
			}
		} catch {}
		return [];
	}

	const db = new Database(sourcePath, { readonly: true });
	try {
		const objs = db
			.query(
				"SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
			)
			.all() as Array<{ name: string; type: "table" | "view" }>;
		return objs.map((obj) => {
			const cols = db
				.query(`PRAGMA table_info("${obj.name.replace(/"/g, '""')}")`)
				.all() as Array<{ name: string; type: string; pk: number; notnull: number }>;
			let rowCount: number | undefined;
			try {
				const cnt = db
					.query(`SELECT COUNT(*) as cnt FROM "${obj.name.replace(/"/g, '""')}"`)
					.get() as { cnt: number };
				rowCount = cnt?.cnt;
			} catch {}
			return {
				name: obj.name,
				kind: obj.type,
				rowCount,
				columns: cols.map((c) => ({
					name: c.name,
					type: c.type || "ANY",
					pk: c.pk > 0,
					notnull: c.notnull > 0,
				})),
			};
		});
	} finally {
		db.close(false);
	}
}

export function executeDbQuery(
	sourcePath: string,
	sql: string,
): DbQueryResult {
	const t0 = performance.now();
	if (!existsSync(sourcePath)) {
		return {
			ok: false,
			columns: [],
			rows: [],
			rowCount: 0,
			elapsedMs: 0,
			error: `Database file not found: ${sourcePath}`,
		};
	}

	const lower = sourcePath.toLowerCase();
	if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
		const delim = lower.endsWith(".tsv") ? "\t" : ",";
		const parsed = parseDelimitedText(readFileSync(sourcePath, "utf8"), delim);
		// Query CSV in memory via temporary SQLite table so full SQL WHERE/ORDER/GROUP BY works!
		const mem = new Database(":memory:");
		try {
			const colDefs = parsed.columns
				.map((c) => `"${c.replace(/"/g, '""')}" TEXT`)
				.join(", ");
			mem.run(`CREATE TABLE csv_data (${colDefs || '"col" TEXT'})`);
			if (parsed.columns.length > 0 && parsed.rows.length > 0) {
				const placeholders = parsed.columns.map(() => "?").join(",");
				const stmt = mem.prepare(
					`INSERT INTO csv_data VALUES (${placeholders})`,
				);
				for (const r of parsed.rows) {
					stmt.run(...parsed.columns.map((c) => String(r[c] ?? "")));
				}
			}
			const q = sql.trim() || "SELECT * FROM csv_data LIMIT 100";
			const rows = mem.query(q).all() as Array<Record<string, unknown>>;
			const columns =
				rows.length > 0 ? Object.keys(rows[0]) : parsed.columns;
			return {
				ok: true,
				columns,
				rows: rows.slice(0, 300),
				rowCount: rows.length,
				elapsedMs: Math.round(performance.now() - t0),
			};
		} catch (err) {
			return {
				ok: false,
				columns: [],
				rows: [],
				rowCount: 0,
				elapsedMs: Math.round(performance.now() - t0),
				error: err instanceof Error ? err.message : String(err),
			};
		} finally {
			mem.close(false);
		}
	}

	if (lower.endsWith(".duckdb")) {
		const duckdb = resolveToolchains().duckdbPath;
		if (!duckdb) {
			return {
				ok: false,
				columns: [],
				rows: [],
				rowCount: 0,
				elapsedMs: 0,
				error: "duckdb.exe not installed on host PATH.",
			};
		}
		const res = Bun.spawnSync([duckdb, sourcePath, "-json", "-c", sql], {
			stdout: "pipe",
			stderr: "pipe",
		});
		if (res.exitCode !== 0) {
			return {
				ok: false,
				columns: [],
				rows: [],
				rowCount: 0,
				elapsedMs: Math.round(performance.now() - t0),
				error: res.stderr.toString(),
			};
		}
		const rows = JSON.parse(res.stdout.toString() || "[]") as Array<
			Record<string, unknown>
		>;
		return {
			ok: true,
			columns: rows.length > 0 ? Object.keys(rows[0]) : [],
			rows: rows.slice(0, 300),
			rowCount: rows.length,
			elapsedMs: Math.round(performance.now() - t0),
		};
	}

	const db = new Database(sourcePath);
	try {
		const trimmed = sql.trim();
		const isSelectLike = /^(SELECT|PRAGMA|EXPLAIN|WITH)\b/i.test(trimmed);
		if (isSelectLike) {
			const rows = db.query(trimmed).all() as Array<Record<string, unknown>>;
			const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
			return {
				ok: true,
				columns,
				rows: rows.slice(0, 300),
				rowCount: rows.length,
				elapsedMs: Math.round(performance.now() - t0),
			};
		}
		const runRes = db.run(trimmed);
		return {
			ok: true,
			columns: ["changes", "lastInsertRowid"],
			rows: [
				{
					changes: runRes.changes,
					lastInsertRowid: Number(runRes.lastInsertRowid),
				},
			],
			rowCount: 1,
			elapsedMs: Math.round(performance.now() - t0),
			message: `Statement applied (${runRes.changes} rows affected).`,
		};
	} catch (err) {
		return {
			ok: false,
			columns: [],
			rows: [],
			rowCount: 0,
			elapsedMs: Math.round(performance.now() - t0),
			error: err instanceof Error ? err.message : String(err),
		};
	} finally {
		db.close(false);
	}
}
