import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { WorkspaceTaskItem } from "../shared/studioTypes";
import { inspectCppWorkspace } from "./cppIde";
import type { SqliteStore } from "./sqliteStore";

export function discoverWorkspaceTasks(
	rootPath: string,
	store: SqliteStore,
): WorkspaceTaskItem[] {
	const tasks: WorkspaceTaskItem[] = [...store.listCustomTasks(rootPath)];

	// 1. package.json scripts
	const pkgPath = join(rootPath, "package.json");
	if (existsSync(pkgPath)) {
		try {
			const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
			for (const [name, script] of Object.entries(pkg.scripts ?? {})) {
				tasks.push({
					id: `pkg:${name}`,
					name: `npm/bun: ${name}`,
					command: `bun run ${name}`,
					cwd: rootPath,
					source: "package.json",
					detail: String(script),
				});
			}
		} catch {}
	}

	// 2. .vscode/tasks.json
	const vsTasksPath = join(rootPath, ".vscode", "tasks.json");
	if (existsSync(vsTasksPath)) {
		try {
			const raw = readFileSync(vsTasksPath, "utf8").replace(/^\s*\/\/.*$/gm, "");
			const parsed = JSON.parse(raw);
			for (const t of parsed.tasks ?? []) {
				if (!t?.label) continue;
				const cmd = [t.command, ...(Array.isArray(t.args) ? t.args : [])]
					.filter(Boolean)
					.join(" ");
				if (!cmd) continue;
				tasks.push({
					id: `vscode:${t.label}`,
					name: String(t.label),
					command: cmd,
					cwd: t.options?.cwd || rootPath,
					source: "vscode-tasks",
					detail: t.group?.kind || t.type,
				});
			}
		} catch {}
	}

	// 3. scripts/*.ps1
	const scriptsDir = join(rootPath, "scripts");
	if (existsSync(scriptsDir)) {
		try {
			for (const entry of readdirSync(scriptsDir, { withFileTypes: true })) {
				if (entry.isFile() && entry.name.toLowerCase().endsWith(".ps1")) {
					tasks.push({
						id: `ps1:${entry.name}`,
						name: `PowerShell: ${entry.name}`,
						command: `powershell -ExecutionPolicy Bypass -File "${join("scripts", entry.name)}"`,
						cwd: rootPath,
						source: "powershell",
						detail: join("scripts", entry.name),
					});
				}
			}
		} catch {}
	}

	// 4. CMake / CTest
	const cpp = inspectCppWorkspace(rootPath);
	if (cpp.cmakeRoot && cpp.buildDir) {
		tasks.push({
			id: "cmake:build-release",
			name: "CMake: Build Release",
			command: `cmake --build "${cpp.buildDir}" --config Release`,
			cwd: cpp.cmakeRoot,
			source: "cmake",
			detail: basename(cpp.cmakeRoot),
		});
		if (cpp.hasTests) {
			tasks.push({
				id: "cmake:ctest",
				name: "CTest: Run All",
				command: `ctest --test-dir "${cpp.buildDir}" --output-on-failure`,
				cwd: cpp.cmakeRoot,
				source: "cmake",
			});
		}
	}

	// 5. Cargo / Go / Makefile
	if (existsSync(join(rootPath, "Cargo.toml"))) {
		tasks.push(
			{ id: "cargo:build", name: "Cargo Build", command: "cargo build", cwd: rootPath, source: "cargo" },
			{ id: "cargo:test", name: "Cargo Test", command: "cargo test", cwd: rootPath, source: "cargo" },
		);
	}
	if (existsSync(join(rootPath, "go.mod"))) {
		tasks.push(
			{ id: "go:build", name: "Go Build", command: "go build ./...", cwd: rootPath, source: "go" },
			{ id: "go:test", name: "Go Test", command: "go test ./...", cwd: rootPath, source: "go" },
		);
	}
	if (existsSync(join(rootPath, "Makefile"))) {
		tasks.push({ id: "make:all", name: "Make (default)", command: "make", cwd: rootPath, source: "makefile" });
	}

	return tasks;
}

export async function runWorkspaceTaskCaptured(params: {
	command: string;
	cwd: string;
}): Promise<{ ok: boolean; exitCode: number; elapsedMs: number; output: string }> {
	const t0 = performance.now();
	const proc = Bun.spawn(["powershell.exe", "-NoProfile", "-Command", params.command], {
		cwd: params.cwd,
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
		exitCode: code,
		elapsedMs: Math.round(performance.now() - t0),
		output: `${out}\n${err}`.trim(),
	};
}
