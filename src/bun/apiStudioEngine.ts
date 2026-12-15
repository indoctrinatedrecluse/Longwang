import { randomUUID } from "node:crypto";
import type {
	ApiCollectionRunResult,
	ApiEnvVariable,
	ApiHttpResponse,
	ApiSavedRequest,
	ApiTestAssertionResult,
} from "../shared/studioTypes";

export function interpolateEnvVars(
	raw: string,
	vars: Record<string, string>,
): string {
	return (raw ?? "").replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (match, key: string) => {
		if (key === "$timestamp") return String(Math.floor(Date.now() / 1000));
		if (key === "$isoTimestamp") return new Date().toISOString();
		if (key === "$uuid" || key === "$guid") return randomUUID();
		return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match;
	});
}

export function envVariablesToRecord(list: ApiEnvVariable[] | undefined): Record<string, string> {
	const out: Record<string, string> = {};
	for (const v of list ?? []) {
		if (v.enabled && v.key.trim()) {
			out[v.key.trim()] = v.value ?? "";
		}
	}
	return out;
}

export function parseCurlCommand(rawCmd: string): Partial<ApiSavedRequest> {
	const cleaned = (rawCmd ?? "")
		.replace(/\\\r?\n/g, " ")
		.replace(/\^\r?\n/g, " ")
		.trim();
	const tokens: string[] = [];
	const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(cleaned)) !== null) {
		tokens.push((m[1] ?? m[2] ?? m[3] ?? "").replace(/\\"/g, '"'));
	}

	let method: ApiSavedRequest["method"] = "GET";
	let url = "";
	const headers: Record<string, string> = {};
	let body = "";
	let authType: ApiSavedRequest["authType"] = "none";
	let authConfig: Record<string, string> = {};

	for (let i = 0; i < tokens.length; i++) {
		const tok = tokens[i];
		if (tok === "curl") continue;
		if ((tok === "-X" || tok === "--request") && i + 1 < tokens.length) {
			const cand = tokens[++i].toUpperCase();
			if (["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(cand)) {
				method = cand as ApiSavedRequest["method"];
			}
			continue;
		}
		if ((tok === "-H" || tok === "--header") && i + 1 < tokens.length) {
			const h = tokens[++i];
			const colon = h.indexOf(":");
			if (colon > 0) {
				const k = h.slice(0, colon).trim();
				const v = h.slice(colon + 1).trim();
				headers[k] = v;
				if (k.toLowerCase() === "authorization" && v.toLowerCase().startsWith("bearer ")) {
					authType = "bearer";
					authConfig = { token: v.slice(7).trim() };
				}
			}
			continue;
		}
		if (
			(tok === "-d" || tok === "--data" || tok === "--data-raw" || tok === "--data-binary") &&
			i + 1 < tokens.length
		) {
			body = tokens[++i];
			if (method === "GET") method = "POST";
			continue;
		}
		if ((tok === "-u" || tok === "--user") && i + 1 < tokens.length) {
			const cred = tokens[++i];
			const idx = cred.indexOf(":");
			authType = "basic";
			authConfig = {
				username: idx >= 0 ? cred.slice(0, idx) : cred,
				password: idx >= 0 ? cred.slice(idx + 1) : "",
			};
			continue;
		}
		if (/^https?:\/\//i.test(tok) && !url) {
			url = tok;
		}
	}

	return {
		name: url ? `${method} ${url.replace(/^https?:\/\//i, "").slice(0, 36)}` : "Imported cURL",
		method,
		url,
		headersJson: JSON.stringify(headers, null, 2),
		body,
		bodyMode: body ? "json" : "none",
		authType,
		authConfigJson: JSON.stringify(authConfig),
	};
}

export function generateApiCodeSnippet(
	req: {
		method: string;
		url: string;
		headers: Record<string, string>;
		body?: string;
	},
	target: "curl" | "fetch" | "python" | "go" | "cpp-libcurl",
): string {
	const m = req.method.toUpperCase();
	const hdrEntries = Object.entries(req.headers);
	const body = req.body ?? "";

	if (target === "curl") {
		const parts = [`curl -X ${m} "${req.url}"`];
		for (const [k, v] of hdrEntries) parts.push(`  -H "${k}: ${v}"`);
		if (body && m !== "GET" && m !== "HEAD") {
			parts.push(`  -d '${body.replace(/'/g, "'\\''")}'`);
		}
		return parts.join(" \\\n");
	}
	if (target === "fetch") {
		return `const response = await fetch(${JSON.stringify(req.url)}, {
  method: ${JSON.stringify(m)},
  headers: ${JSON.stringify(req.headers, null, 2)},${
			body && m !== "GET" && m !== "HEAD" ? `\n  body: ${JSON.stringify(body)},` : ""
		}
});
const data = await response.text();
console.log(response.status, data);`;
	}
	if (target === "python") {
		return `import requests

resp = requests.request(
    ${JSON.stringify(m)},
    ${JSON.stringify(req.url)},
    headers=${JSON.stringify(req.headers, null, 4)},${
			body && m !== "GET" && m !== "HEAD" ? `\n    data=${JSON.stringify(body)},` : ""
		}
    timeout=30,
)
print(resp.status_code, resp.text)`;
	}
	if (target === "go") {
		return `package main
import ("fmt"; "io"; "net/http"; "strings")

func main() {
	req, _ := http.NewRequest(${JSON.stringify(m)}, ${JSON.stringify(req.url)}, strings.NewReader(${JSON.stringify(body)}))
${hdrEntries.map(([k, v]) => `\treq.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})`).join("\n")}
	res, err := http.DefaultClient.Do(req)
	if err != nil { panic(err) }
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	fmt.Println(res.StatusCode, string(b))
}`;
	}
	// cpp-libcurl
	return `#include <curl/curl.h>
#include <iostream>
#include <string>

int main() {
    CURL* curl = curl_easy_init();
    if (!curl) return 1;
    struct curl_slist* headers = nullptr;
${hdrEntries.map(([k, v]) => `    headers = curl_slist_append(headers, ${JSON.stringify(`${k}: ${v}`)});`).join("\n")}
    curl_easy_setopt(curl, CURLOPT_URL, ${JSON.stringify(req.url)});
    curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, ${JSON.stringify(m)});
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
${body && m !== "GET" && m !== "HEAD" ? `    std::string payload = ${JSON.stringify(body)};\n    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, payload.c_str());` : ""}
    CURLcode rc = curl_easy_perform(curl);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    return rc == CURLE_OK ? 0 : 1;
}`;
}

export function exportPostmanCollection(
	collectionName: string,
	requests: ApiSavedRequest[],
): string {
	const folders = new Map<string, any[]>();
	for (const req of requests) {
		const folder = req.folder || "Default";
		if (!folders.has(folder)) folders.set(folder, []);
		let parsedHdrs: Record<string, string> = {};
		try {
			parsedHdrs = JSON.parse(req.headersJson || "{}");
		} catch {}
		folders.get(folder)!.push({
			name: req.name,
			request: {
				method: req.method,
				header: Object.entries(parsedHdrs).map(([key, value]) => ({ key, value })),
				body: req.body
					? { mode: "raw", raw: req.body }
					: undefined,
				url: { raw: req.url },
			},
		});
	}
	return JSON.stringify(
		{
			info: {
				name: collectionName,
				schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
			},
			item: Array.from(folders.entries()).map(([name, item]) => ({ name, item })),
		},
		null,
		2,
	);
}

export function importPostmanOrOpenApi(
	rawText: string,
	workspaceRoot: string,
): ApiSavedRequest[] {
	const trimmed = (rawText ?? "").trim();
	if (!trimmed) return [];
	if (trimmed.toLowerCase().startsWith("curl ")) {
		const c = parseCurlCommand(trimmed);
		return [
			{
				id: randomUUID(),
				workspaceRoot,
				name: c.name ?? "Imported cURL",
				folder: "Imported",
				method: c.method ?? "GET",
				url: c.url ?? "",
				headersJson: c.headersJson ?? "{}",
				body: c.body ?? "",
				authType: c.authType ?? "none",
				authConfigJson: c.authConfigJson ?? "{}",
				bodyMode: c.bodyMode ?? "none",
				updatedAt: Date.now(),
			},
		];
	}

	const parsed = JSON.parse(trimmed) as any;
	const out: ApiSavedRequest[] = [];

	// Postman v2.0 / v2.1 collection
	if (Array.isArray(parsed?.item)) {
		const walk = (items: any[], folder: string) => {
			for (const entry of items) {
				if (Array.isArray(entry.item)) {
					walk(entry.item, entry.name || folder);
				} else if (entry.request) {
					const r = entry.request;
					const hdrs: Record<string, string> = {};
					for (const h of r.header ?? []) {
						if (h?.key) hdrs[String(h.key)] = String(h.value ?? "");
					}
					const rawUrl = typeof r.url === "string" ? r.url : String(r.url?.raw ?? "");
					const rawBody = typeof r.body?.raw === "string" ? r.body.raw : "";
					const m = String(r.method ?? "GET").toUpperCase();
					out.push({
						id: randomUUID(),
						workspaceRoot,
						name: String(entry.name || `${m} ${rawUrl}`).slice(0, 80),
						folder,
						method: (["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(m)
							? m
							: "GET") as ApiSavedRequest["method"],
						url: rawUrl,
						headersJson: JSON.stringify(hdrs, null, 2),
						body: rawBody,
						bodyMode: rawBody ? "json" : "none",
						updatedAt: Date.now(),
					});
				}
			}
		};
		walk(parsed.item, parsed.info?.name || "Postman");
		return out;
	}

	// OpenAPI 3.x / Swagger JSON
	if (parsed?.paths && typeof parsed.paths === "object") {
		const baseUrl = String(parsed.servers?.[0]?.url ?? "{{baseUrl}}").replace(/\/+$/, "");
		for (const [route, ops] of Object.entries<any>(parsed.paths)) {
			for (const [verb, op] of Object.entries<any>(ops ?? {})) {
				const m = verb.toUpperCase();
				if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(m)) continue;
				out.push({
					id: randomUUID(),
					workspaceRoot,
					name: String(op?.summary || op?.operationId || `${m} ${route}`).slice(0, 80),
					folder: String(op?.tags?.[0] ?? "OpenAPI"),
					method: m as ApiSavedRequest["method"],
					url: `${baseUrl}${route}`,
					headersJson: JSON.stringify({ Accept: "application/json" }, null, 2),
					body: "",
					bodyMode: m === "GET" || m === "HEAD" ? "none" : "json",
					updatedAt: Date.now(),
				});
			}
		}
	}
	return out;
}

export function filterJsonPath(jsonText: string, expr: string): string {
	const query = (expr ?? "").trim();
	if (!query || query === "$" || query === ".") return jsonText;
	try {
		let cur: any = JSON.parse(jsonText);
		const normalized = query.replace(/^\$\.?/, "").replace(/^\./, "");
		const parts = normalized.split(/\.|\[(\d+)\]/).filter(Boolean);
		for (const p of parts) {
			if (cur === null || cur === undefined) return "null";
			const idx = /^\d+$/.test(p) ? Number.parseInt(p, 10) : null;
			cur = idx !== null && Array.isArray(cur) ? cur[idx] : cur[p];
		}
		return typeof cur === "string" ? cur : JSON.stringify(cur, null, 2);
	} catch {
		return jsonText;
	}
}

export function runResponseAssertions(
	script: string,
	resp: ApiHttpResponse,
): { results: ApiTestAssertionResult[]; envUpdates: Record<string, string> } {
	const trimmed = (script ?? "").trim();
	if (!trimmed) return { results: [], envUpdates: {} };

	const results: ApiTestAssertionResult[] = [];
	const envUpdates: Record<string, string> = {};
	let parsedJson: any = undefined;
	try {
		parsedJson = JSON.parse(resp.body);
	} catch {}

	const resCtx = {
		status: resp.status,
		ok: resp.ok,
		elapsedMs: resp.elapsedMs,
		headers: resp.headers,
		body: resp.body,
		json: parsedJson,
	};
	const envCtx = {
		set: (k: string, v: unknown) => {
			envUpdates[String(k)] = String(v ?? "");
		},
	};
	const testFn = (name: string, fn: () => void) => {
		try {
			fn();
			results.push({ name, passed: true });
		} catch (e) {
			results.push({
				name,
				passed: false,
				message: e instanceof Error ? e.message : String(e),
			});
		}
	};
	const expectFn = (actual: unknown) => ({
		toBe: (expected: unknown) => {
			if (actual !== expected) {
				throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
			}
		},
		toContain: (sub: string) => {
			if (!String(actual ?? "").includes(sub)) {
				throw new Error(`Expected string to contain ${JSON.stringify(sub)}`);
			}
		},
		toBeTruthy: () => {
			if (!actual) throw new Error(`Expected truthy value, got ${JSON.stringify(actual)}`);
		},
		toBeLessThan: (n: number) => {
			if (typeof actual !== "number" || actual >= n) {
				throw new Error(`Expected ${actual} < ${n}`);
			}
		},
	});

	try {
		const runner = new Function("res", "env", "test", "expect", trimmed);
		runner(resCtx, envCtx, testFn, expectFn);
	} catch (err) {
		results.push({
			name: "Script execution",
			passed: false,
			message: err instanceof Error ? err.message : String(err),
		});
	}
	return { results, envUpdates };
}

export async function executeStudioApiRequest(params: {
	method: string;
	url: string;
	headersJson?: string;
	body?: string;
	queryParamsJson?: string;
	authType?: "none" | "bearer" | "basic" | "apikey";
	authConfigJson?: string;
	bodyMode?: "none" | "json" | "raw" | "urlencoded" | "graphql";
	graphqlVarsJson?: string;
	testScript?: string;
	envVars?: Record<string, string>;
}): Promise<ApiHttpResponse> {
	const envVars = params.envVars ?? {};
	const method = (params.method || "GET").toUpperCase();
	let resolvedUrl = interpolateEnvVars(params.url || "", envVars).trim();
	const started = performance.now();

	try {
		const qp = JSON.parse(params.queryParamsJson || "[]") as Array<{
			key: string;
			value: string;
			enabled?: boolean;
		}>;
		if (Array.isArray(qp) && qp.length > 0) {
			const u = new URL(resolvedUrl);
			for (const row of qp) {
				if (row.enabled !== false && row.key?.trim()) {
					u.searchParams.set(
						interpolateEnvVars(row.key.trim(), envVars),
						interpolateEnvVars(row.value ?? "", envVars),
					);
				}
			}
			resolvedUrl = u.toString();
		}
	} catch {
		// keep raw URL if not parseable yet
	}

	const headers: Record<string, string> = {};
	try {
		const parsed = JSON.parse(params.headersJson || "{}");
		if (parsed && typeof parsed === "object") {
			for (const [k, v] of Object.entries(parsed)) {
				headers[interpolateEnvVars(k, envVars)] = interpolateEnvVars(String(v), envVars);
			}
		}
	} catch {
		// ignore malformed json
	}

	try {
		const authCfg = JSON.parse(params.authConfigJson || "{}") as Record<string, string>;
		if (params.authType === "bearer" && authCfg.token) {
			headers.Authorization = `Bearer ${interpolateEnvVars(authCfg.token, envVars)}`;
		} else if (params.authType === "basic" && (authCfg.username || authCfg.password)) {
			const rawCred = `${interpolateEnvVars(authCfg.username ?? "", envVars)}:${interpolateEnvVars(authCfg.password ?? "", envVars)}`;
			headers.Authorization = `Basic ${Buffer.from(rawCred, "utf8").toString("base64")}`;
		} else if (params.authType === "apikey" && authCfg.key && authCfg.value) {
			const k = interpolateEnvVars(authCfg.key, envVars);
			const v = interpolateEnvVars(authCfg.value, envVars);
			if (authCfg.in === "query") {
				const u = new URL(resolvedUrl);
				u.searchParams.set(k, v);
				resolvedUrl = u.toString();
			} else {
				headers[k] = v;
			}
		}
	} catch {}

	let effectiveBody: string | undefined;
	if (method !== "GET" && method !== "HEAD" && params.bodyMode !== "none") {
		if (params.bodyMode === "graphql") {
			let varsObj: unknown = {};
			try {
				varsObj = JSON.parse(interpolateEnvVars(params.graphqlVarsJson || "{}", envVars));
			} catch {}
			effectiveBody = JSON.stringify({
				query: interpolateEnvVars(params.body || "", envVars),
				variables: varsObj,
			});
			if (!headers["Content-Type"] && !headers["content-type"]) {
				headers["Content-Type"] = "application/json";
			}
		} else {
			effectiveBody = interpolateEnvVars(params.body || "", envVars);
			if (
				params.bodyMode === "json" &&
				!headers["Content-Type"] &&
				!headers["content-type"]
			) {
				headers["Content-Type"] = "application/json";
			} else if (
				params.bodyMode === "urlencoded" &&
				!headers["Content-Type"] &&
				!headers["content-type"]
			) {
				headers["Content-Type"] = "application/x-www-form-urlencoded";
			}
		}
	}

	try {
		const res = await fetch(resolvedUrl, {
			method,
			headers,
			body: effectiveBody,
			signal: AbortSignal.timeout(30_000),
		});
		const buf = await res.arrayBuffer();
		const text = new TextDecoder().decode(buf);
		const elapsedMs = Math.round(performance.now() - started);
		const respHeaders: Record<string, string> = {};
		res.headers.forEach((v, k) => {
			respHeaders[k] = v;
		});
		const baseResp: ApiHttpResponse = {
			ok: res.ok,
			status: res.status,
			statusText: res.statusText,
			elapsedMs,
			byteLength: buf.byteLength,
			headers: respHeaders,
			body: text,
			contentType: res.headers.get("content-type") ?? "",
			resolvedUrl,
		};
		const { results, envUpdates } = runResponseAssertions(params.testScript || "", baseResp);
		return {
			...baseResp,
			testResults: results.length > 0 ? results : undefined,
			updatedEnvVars: Object.keys(envUpdates).length > 0 ? envUpdates : undefined,
		};
	} catch (error) {
		return {
			ok: false,
			status: 0,
			statusText: "Request Error",
			elapsedMs: Math.round(performance.now() - started),
			byteLength: 0,
			headers: {},
			body: "",
			contentType: "",
			resolvedUrl,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export async function runApiCollection(params: {
	requests: ApiSavedRequest[];
	envVars: Record<string, string>;
}): Promise<ApiCollectionRunResult> {
	const items: ApiCollectionRunResult["items"] = [];
	const mutableVars = { ...params.envVars };
	let passed = 0;
	let failed = 0;

	for (const req of params.requests) {
		const res = await executeStudioApiRequest({
			method: req.method,
			url: req.url,
			headersJson: req.headersJson,
			body: req.body,
			queryParamsJson: req.queryParamsJson,
			authType: req.authType,
			authConfigJson: req.authConfigJson,
			bodyMode: req.bodyMode,
			graphqlVarsJson: req.graphqlVarsJson,
			testScript: req.testScript,
			envVars: mutableVars,
		});
		if (res.updatedEnvVars) {
			Object.assign(mutableVars, res.updatedEnvVars);
		}
		const testsOk = (res.testResults ?? []).every((t) => t.passed);
		const itemOk = res.ok && testsOk && !res.error;
		if (itemOk) passed++;
		else failed++;
		items.push({
			id: req.id,
			name: req.name,
			method: req.method,
			status: res.status,
			elapsedMs: res.elapsedMs,
			ok: itemOk,
			testResults: res.testResults ?? [],
			error: res.error,
		});
	}
	return {
		total: items.length,
		passed,
		failed,
		items,
	};
}
