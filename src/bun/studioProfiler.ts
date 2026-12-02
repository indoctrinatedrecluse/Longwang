import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import type { FlameHotspot, ProfilerResult } from "../shared/studioTypes";
import { inspectCppWorkspace } from "./cppIde";
import { resolveGnuStdFlag, resolveToolchains } from "./toolchainResolver";

export function parseTimeTraceJson(jsonText: string): {
	totalMs: number;
	hotspots: FlameHotspot[];
} {
	const parsed = JSON.parse(jsonText);
	const events: Array<any> = Array.isArray(parsed)
		? parsed
		: Array.isArray(parsed.traceEvents)
			? parsed.traceEvents
			: [];

	const agg = new Map<string, { totalUs: number; count: number; cat: string }>();
	let maxRootUs = 0;

	for (const ev of events) {
		if (ev.ph !== "X" || typeof ev.dur !== "number") continue;
		const name = String(ev.args?.detail || ev.name || "unknown");
		const cat = String(ev.cat || "phase");
		if (ev.name === "Total ExecuteCompiler") {
			maxRootUs = Math.max(maxRootUs, ev.dur);
		}
		const key = `${cat}::${name}`;
		const cur = agg.get(key) ?? { totalUs: 0, count: 0, cat };
		cur.totalUs += ev.dur;
		cur.count += 1;
		agg.set(key, cur);
	}

	const totalUs =
		maxRootUs ||
		[...agg.values()].reduce((acc, v) => Math.max(acc, v.totalUs), 1);
	const totalMs = Math.round((totalUs / 1000) * 100) / 100;

	const hotspots: FlameHotspot[] = [...agg.entries()]
		.map(([k, v]) => {
			const ms = Math.round((v.totalUs / 1000) * 100) / 100;
			const name = k.split("::").slice(1).join("::");
			return {
				name,
				category: v.cat,
				totalMs: ms,
				count: v.count,
				pct: Math.min(100, Math.round((v.totalUs / totalUs) * 1000) / 10),
			};
		})
		.sort((a, b) => b.totalMs - a.totalMs)
		.slice(0, 30);

	return { totalMs, hotspots };
}

export async function runClangTimeTrace(
	filePath: string,
	cppStandard: "c++23" | "c++20" | "c++17" = "c++23",
): Promise<ProfilerResult> {
	const tc = resolveToolchains();
	const clang =
		tc.compilers.find((c) => c.kind === "clang")?.cxxPath ?? tc.clangPath;
	if (!clang) {
		return {
			ok: false,
			mode: "clang-ftime-trace",
			totalMs: 0,
			hotspots: [],
			summary:
				"Clang++ (needed for -ftime-trace) was not found. Install LLVM or Visual Studio Clang.",
		};
	}

	const outDir = join(tmpdir(), "longwang_prof");
	mkdirSync(outDir, { recursive: true });
	const stem = basename(filePath, extname(filePath));
	const objOut = join(outDir, `${stem}.o`);
	const traceJson = join(outDir, `${stem}.json`);

	const stdFlag = resolveGnuStdFlag(clang, cppStandard);
	const proc = Bun.spawn(
		[clang, stdFlag, "-O2", "-ftime-trace", "-c", filePath, "-o", objOut],
		{ stdout: "pipe", stderr: "pipe" },
	);
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);

	if (code !== 0 || !existsSync(traceJson)) {
		return {
			ok: false,
			mode: "clang-ftime-trace",
			totalMs: 0,
			hotspots: [],
			summary: `Clang -ftime-trace failed (exit ${code})`,
			rawLog: `${out}\n${err}`.trim(),
		};
	}

	const { totalMs, hotspots } = parseTimeTraceJson(readFileSync(traceJson, "utf8"));
	return {
		ok: true,
		mode: "clang-ftime-trace",
		totalMs,
		hotspots,
		summary: `Compiled ${stem} with -ftime-trace (${totalMs}ms total, top ${hotspots.length} events)`,
	};
}

export function analyzeNinjaBuildLog(rootPath: string): ProfilerResult {
	const cpp = inspectCppWorkspace(rootPath);
	const candidates = [
		cpp.buildDir ? join(cpp.buildDir, ".ninja_log") : "",
		join(rootPath, "build", ".ninja_log"),
		join(rootPath, "native", "build", ".ninja_log"),
	].filter(Boolean);

	const logPath = candidates.find((p) => existsSync(p));
	if (!logPath) {
		return {
			ok: false,
			mode: "ninja-log",
			totalMs: 0,
			hotspots: [],
			summary: "No .ninja_log found in build directory. Build with Ninja first.",
		};
	}

	const rows = readFileSync(logPath, "utf8").split(/\r?\n/);
	const latest = new Map<string, number>();
	for (const line of rows) {
		if (!line || line.startsWith("#")) continue;
		const parts = line.split("\t");
		if (parts.length < 4) continue;
		const start = Number.parseInt(parts[0], 10);
		const end = Number.parseInt(parts[1], 10);
		const outTarget = parts[3];
		if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
			latest.set(outTarget, end - start);
		}
	}

	const entries = [...latest.entries()].sort((a, b) => b[1] - a[1]);
	const totalMs = entries.reduce((acc, [, ms]) => acc + ms, 0);
	const hotspots: FlameHotspot[] = entries.slice(0, 25).map(([target, ms]) => ({
		name: target.split(/[/\\]/).pop() ?? target,
		category: target.endsWith(".exe") || target.endsWith(".dll") ? "link" : "compile",
		totalMs: ms,
		count: 1,
		pct: totalMs > 0 ? Math.round((ms / totalMs) * 1000) / 10 : 0,
		detail: target,
	}));

	return {
		ok: true,
		mode: "ninja-log",
		totalMs,
		hotspots,
		summary: `Parsed ${entries.length} targets from ${logPath} (cumulative ${totalMs}ms)`,
	};
}

export async function runMicroBenchmark(params: {
	cwd: string;
	command: string;
	iterations?: number;
}): Promise<ProfilerResult> {
	const count = Math.max(2, Math.min(20, params.iterations ?? 5));
	const samples: number[] = [];
	let lastLog = "";
	for (let i = 0; i < count; i++) {
		const t0 = performance.now();
		const proc = Bun.spawn(
			["powershell.exe", "-NoProfile", "-Command", params.command],
			{ cwd: params.cwd, stdout: "pipe", stderr: "pipe" },
		);
		const [out, err, code] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		const dt = Math.round((performance.now() - t0) * 100) / 100;
		samples.push(dt);
		lastLog = `${out}${err}`.trim();
		if (code !== 0) {
			return {
				ok: false,
				mode: "micro-bench",
				totalMs: dt,
				hotspots: [],
				summary: `Benchmark aborted on run #${i + 1} (exit ${code})`,
				rawLog: lastLog,
			};
		}
	}

	const sorted = [...samples].sort((a, b) => a - b);
	const minMs = sorted[0];
	const maxMs = sorted[sorted.length - 1];
	const meanMs =
		Math.round((samples.reduce((a, b) => a + b, 0) / samples.length) * 100) / 100;
	const medianMs = sorted[Math.floor(sorted.length / 2)];
	const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
	const totalMs = Math.round(samples.reduce((a, b) => a + b, 0) * 100) / 100;

	return {
		ok: true,
		mode: "micro-bench",
		totalMs,
		hotspots: samples.map((ms, idx) => ({
			name: `Run #${idx + 1}`,
			category: "iteration",
			totalMs: ms,
			count: 1,
			pct: maxMs > 0 ? Math.round((ms / maxMs) * 1000) / 10 : 100,
		})),
		summary: `${count} runs · min ${minMs}ms · median ${medianMs}ms · p95 ${p95Ms}ms · max ${maxMs}ms`,
		rawLog: lastLog,
		benchStats: { iterations: count, minMs, meanMs, medianMs, p95Ms, maxMs },
	};
}
