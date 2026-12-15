import {
	CheckCircle2,
	Copy,
	Download,
	Folder,
	Globe,
	KeyRound,
	Play,
	Plus,
	Save,
	Send,
	Trash2,
	Upload,
	XCircle,
} from "lucide-solid";
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import type {
	ApiCollectionRunResult,
	ApiEnvironmentRecord,
	ApiEnvVariable,
	ApiHttpResponse,
	ApiSavedRequest,
} from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface ApiClientPanelProps {
	workspaceRoot: string;
	onToast: (msg: string) => void;
}

interface KeyValueRow {
	key: string;
	value: string;
	enabled: boolean;
}

function generateSnippetClient(
	method: string,
	url: string,
	headersJson: string,
	body: string,
	lang: "curl" | "fetch" | "python" | "go" | "cpp",
): string {
	let hdrs: Record<string, string> = {};
	try {
		hdrs = JSON.parse(headersJson || "{}");
	} catch {}
	const m = method.toUpperCase();
	if (lang === "curl") {
		const lines = [`curl -X ${m} "${url}"`];
		for (const [k, v] of Object.entries(hdrs)) lines.push(`  -H "${k}: ${v}"`);
		if (body && m !== "GET" && m !== "HEAD") lines.push(`  -d '${body.replace(/'/g, "'\\''")}'`);
		return lines.join(" \\\n");
	}
	if (lang === "fetch") {
		return `const res = await fetch(${JSON.stringify(url)}, {\n  method: ${JSON.stringify(m)},\n  headers: ${JSON.stringify(hdrs, null, 2)},${body && m !== "GET" ? `\n  body: ${JSON.stringify(body)},` : ""}\n});\nconsole.log(res.status, await res.text());`;
	}
	if (lang === "python") {
		return `import requests\nresp = requests.request(${JSON.stringify(m)}, ${JSON.stringify(url)}, headers=${JSON.stringify(hdrs)}, ${body && m !== "GET" ? `data=${JSON.stringify(body)}, ` : ""}timeout=30)\nprint(resp.status_code, resp.text)`;
	}
	if (lang === "go") {
		return `req, _ := http.NewRequest(${JSON.stringify(m)}, ${JSON.stringify(url)}, strings.NewReader(${JSON.stringify(body)}))\nres, err := http.DefaultClient.Do(req)`;
	}
	return `#include <curl/curl.h>\n// curl_easy_setopt(curl, CURLOPT_URL, ${JSON.stringify(url)});\n// curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, ${JSON.stringify(m)});`;
}

function filterJsonClient(raw: string, expr: string): string {
	const q = expr.trim();
	if (!q || q === "$" || q === ".") return raw;
	try {
		let cur: any = JSON.parse(raw);
		const parts = q.replace(/^\$\.?/, "").replace(/^\./, "").split(/\.|\[(\d+)\]/).filter(Boolean);
		for (const p of parts) {
			if (cur === null || cur === undefined) return "null";
			cur = /^\d+$/.test(p) && Array.isArray(cur) ? cur[Number(p)] : cur[p];
		}
		return typeof cur === "string" ? cur : JSON.stringify(cur, null, 2);
	} catch {
		return raw;
	}
}

export default function ApiClientPanel(props: ApiClientPanelProps) {
	const [protocol, setProtocol] = createSignal<"http" | "ws" | "sse">("http");
	const [reqId, setReqId] = createSignal<string>(crypto.randomUUID());
	const [reqName, setReqName] = createSignal("GitHub Latest Release");
	const [folder, setFolder] = createSignal("Default");
	const [method, setMethod] = createSignal<ApiSavedRequest["method"]>("GET");
	const [url, setUrl] = createSignal(
		"https://api.github.com/repos/indoctrinatedrecluse/Longwang/releases/latest",
	);
	const [queryParams, setQueryParams] = createSignal<KeyValueRow[]>([]);
	const [headersJson, setHeadersJson] = createSignal('{\n  "Accept": "application/json"\n}');
	const [authType, setAuthType] = createSignal<"none" | "bearer" | "basic" | "apikey">("none");
	const [authToken, setAuthToken] = createSignal("");
	const [authUser, setAuthUser] = createSignal("");
	const [authPass, setAuthPass] = createSignal("");
	const [apiKeyName, setApiKeyName] = createSignal("X-API-Key");
	const [apiKeyValue, setApiKeyValue] = createSignal("");
	const [apiKeyIn, setApiKeyIn] = createSignal<"header" | "query">("header");
	const [bodyMode, setBodyMode] = createSignal<"none" | "json" | "raw" | "urlencoded" | "graphql">("json");
	const [body, setBody] = createSignal("");
	const [graphqlVars, setGraphqlVars] = createSignal("{}");
	const [testScript, setTestScript] = createSignal(
		'test("Status is 2xx", () => {\n  expect(res.ok).toBeTruthy();\n});',
	);

	const [reqTab, setReqTab] = createSignal<"params" | "auth" | "headers" | "body" | "tests" | "code">("params");
	const [codeLang, setCodeLang] = createSignal<"curl" | "fetch" | "python" | "go" | "cpp">("curl");

	const [sending, setSending] = createSignal(false);
	const [response, setResponse] = createSignal<ApiHttpResponse | null>(null);
	const [prevResponseBody, setPrevResponseBody] = createSignal<string | null>(null);
	const [respTab, setRespTab] = createSignal<"body" | "headers" | "tests" | "diff">("body");
	const [jsonFilter, setJsonFilter] = createSignal("");

	// Collections & Environments
	const [savedList, setSavedList] = createSignal<ApiSavedRequest[]>([]);
	const [envs, setEnvs] = createSignal<ApiEnvironmentRecord[]>([]);
	const [activeEnvId, setActiveEnvId] = createSignal<string>("");
	const [envEditorOpen, setEnvEditorOpen] = createSignal(false);
	const [editingEnvName, setEditingEnvName] = createSignal("Local");
	const [editingEnvVars, setEditingEnvVars] = createSignal<ApiEnvVariable[]>([
		{ key: "baseUrl", value: "http://localhost:3000", enabled: true },
	]);
	const [importModalOpen, setImportModalOpen] = createSignal(false);
	const [importText, setImportText] = createSignal("");
	const [collectionRun, setCollectionRun] = createSignal<ApiCollectionRunResult | null>(null);
	const [runningCollection, setRunningCollection] = createSignal(false);

	// WebSocket & SSE
	const [wsUrl, setWsUrl] = createSignal("wss://echo.websocket.events");
	const [wsConnected, setWsConnected] = createSignal(false);
	const [wsMsg, setWsMsg] = createSignal('{"ping": "longwang"}');
	const [wsLogs, setWsLogs] = createSignal<string[]>([]);
	let ws: WebSocket | null = null;
	const [sseUrl, setSseUrl] = createSignal("https://sse.dev/test");
	const [sseConnected, setSseConnected] = createSignal(false);
	const [sseEvents, setSseEvents] = createSignal<string[]>([]);
	let sseSource: EventSource | null = null;

	async function loadAll() {
		if (!props.workspaceRoot) return;
		const [reqs, envRes] = await Promise.all([
			hostRpc.studioApiList({ rootPath: props.workspaceRoot }),
			hostRpc.studioApiEnvList({ rootPath: props.workspaceRoot }),
		]);
		setSavedList(reqs.requests);
		setEnvs(envRes.environments);
	}

	onMount(() => void loadAll());
	createEffect(() => {
		void props.workspaceRoot;
		void loadAll();
	});
	onCleanup(() => {
		try { ws?.close(); } catch {}
		try { sseSource?.close(); } catch {}
	});

	const groupedCollection = createMemo(() => {
		const map = new Map<string, ApiSavedRequest[]>();
		for (const item of savedList()) {
			const f = item.folder || "Default";
			if (!map.has(f)) map.set(f, []);
			map.get(f)!.push(item);
		}
		return Array.from(map.entries());
	});

	const authConfigJson = () => {
		if (authType() === "bearer") return JSON.stringify({ token: authToken() });
		if (authType() === "basic") return JSON.stringify({ username: authUser(), password: authPass() });
		if (authType() === "apikey") return JSON.stringify({ key: apiKeyName(), value: apiKeyValue(), in: apiKeyIn() });
		return "{}";
	};

	const filteredRespBody = createMemo(() => {
		const raw = response()?.body ?? "";
		if (!raw) return "";
		return filterJsonClient(raw, jsonFilter());
	});

	async function handleSendHttp(e: Event) {
		e.preventDefault();
		if (!url().trim()) return;
		setSending(true);
		try {
			if (response()?.body) setPrevResponseBody(response()!.body);
			const res = await hostRpc.studioApiExecute({
				method: method(),
				url: url().trim(),
				headersJson: headersJson(),
				body: body(),
				queryParamsJson: JSON.stringify(queryParams()),
				authType: authType(),
				authConfigJson: authConfigJson(),
				bodyMode: bodyMode(),
				graphqlVarsJson: graphqlVars(),
				testScript: testScript(),
				envId: activeEnvId() || undefined,
				rootPath: props.workspaceRoot,
			});
			setResponse(res);
			if (res.updatedEnvVars) {
				await loadAll();
			}
		} finally {
			setSending(false);
		}
	}

	async function handleSaveRequest() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioApiSave({
			request: {
				id: reqId(),
				workspaceRoot: props.workspaceRoot,
				name: reqName().trim() || `${method()} ${url().slice(0, 32)}`,
				folder: folder().trim() || "Default",
				method: method(),
				url: url().trim(),
				headersJson: headersJson(),
				body: body(),
				queryParamsJson: JSON.stringify(queryParams()),
				authType: authType(),
				authConfigJson: authConfigJson(),
				bodyMode: bodyMode(),
				graphqlVarsJson: graphqlVars(),
				testScript: testScript(),
				updatedAt: Date.now(),
			},
		});
		setSavedList(res.requests);
		props.onToast("Saved request to API Studio collection");
	}

	function loadSavedRequest(req: ApiSavedRequest) {
		setReqId(req.id);
		setReqName(req.name);
		setFolder(req.folder || "Default");
		setMethod(req.method);
		setUrl(req.url);
		setHeadersJson(req.headersJson || "{}");
		setBody(req.body || "");
		setBodyMode(req.bodyMode ?? "json");
		setGraphqlVars(req.graphqlVarsJson ?? "{}");
		setTestScript(req.testScript ?? "");
		setAuthType(req.authType ?? "none");
		try {
			setQueryParams(JSON.parse(req.queryParamsJson || "[]"));
		} catch {
			setQueryParams([]);
		}
		try {
			const cfg = JSON.parse(req.authConfigJson || "{}");
			setAuthToken(cfg.token ?? "");
			setAuthUser(cfg.username ?? "");
			setAuthPass(cfg.password ?? "");
			setApiKeyName(cfg.key ?? "X-API-Key");
			setApiKeyValue(cfg.value ?? "");
			setApiKeyIn(cfg.in === "query" ? "query" : "header");
		} catch {}
	}

	async function handleImport() {
		if (!importText().trim() || !props.workspaceRoot) return;
		const res = await hostRpc.studioApiImport({
			rootPath: props.workspaceRoot,
			rawText: importText(),
		});
		if (res.error) {
			props.onToast(`Import error: ${res.error}`);
			return;
		}
		setSavedList(res.requests);
		setImportModalOpen(false);
		setImportText("");
		props.onToast(`Imported ${res.importedCount} API request(s)`);
	}

	async function handleExportPostman() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioApiExportPostman({ rootPath: props.workspaceRoot });
		await navigator.clipboard?.writeText(res.json);
		props.onToast("Copied Postman v2.1 collection JSON to clipboard");
	}

	async function handleRunCollection() {
		if (!props.workspaceRoot) return;
		setRunningCollection(true);
		try {
			const res = await hostRpc.studioApiRunCollection({
				rootPath: props.workspaceRoot,
				envId: activeEnvId() || undefined,
			});
			setCollectionRun(res);
			props.onToast(`Collection run: ${res.passed}/${res.total} passed`);
		} finally {
			setRunningCollection(false);
		}
	}

	function toggleWebSocket() {
		if (wsConnected()) {
			ws?.close();
			ws = null;
			setWsConnected(false);
			return;
		}
		try {
			ws = new WebSocket(wsUrl().trim());
			setWsLogs((p) => [...p, `[Connecting to ${wsUrl()}...]`]);
			ws.onopen = () => {
				setWsConnected(true);
				setWsLogs((p) => [...p, "[Connected]"]);
			};
			ws.onmessage = (ev) => {
				setWsLogs((p) => [...p.slice(-100), `<< ${String(ev.data)}`]);
			};
			ws.onerror = () => setWsLogs((p) => [...p, "[WebSocket Error]"]);
			ws.onclose = () => {
				setWsConnected(false);
				setWsLogs((p) => [...p, "[Closed]"]);
			};
		} catch (e) {
			setWsLogs((p) => [...p, `[Error: ${String(e)}]`]);
		}
	}

	function toggleSse() {
		if (sseConnected()) {
			sseSource?.close();
			sseSource = null;
			setSseConnected(false);
			return;
		}
		try {
			sseSource = new EventSource(sseUrl().trim());
			setSseEvents((p) => [...p, `[Subscribed to ${sseUrl()}]`]);
			sseSource.onopen = () => setSseConnected(true);
			sseSource.onmessage = (ev) => {
				setSseEvents((p) => [...p.slice(-100), `${new Date().toLocaleTimeString()} · ${ev.data}`]);
			};
			sseSource.onerror = () => setSseEvents((p) => [...p, "[SSE stream error / closed]"]);
		} catch (e) {
			setSseEvents((p) => [...p, `[SSE error: ${String(e)}]`]);
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="px-3 py-2 border-b border-[var(--lw-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
				<div class="flex items-center gap-1.5">
					<Globe class="w-4 h-4 text-[var(--lw-jade)]" />
					<span class="text-xs font-semibold tracking-wide">API Studio Pro</span>
				</div>
				<div class="flex flex-wrap items-center gap-1 text-[10px]">
					<For each={["http", "ws", "sse"] as const}>
						{(p) => (
							<button
								type="button"
								onClick={() => setProtocol(p)}
								class={`px-2 py-0.5 rounded uppercase border ${
									protocol() === p
										? "border-[var(--lw-jade)] bg-[var(--lw-jade)]/15 text-[var(--lw-jade)]"
										: "border-[var(--lw-border)] text-[var(--lw-muted)]"
								}`}
							>
								{p}
							</button>
						)}
					</For>
					<button
						type="button"
						title="Import cURL, Postman v2.1, or OpenAPI JSON"
						onClick={() => setImportModalOpen((v) => !v)}
						class="px-1.5 py-0.5 rounded lw-btn-theme flex items-center gap-1"
					>
						<Upload class="w-3 h-3 text-[var(--lw-amber)]" />
						Import
					</button>
					<button
						type="button"
						title="Export Collection as Postman v2.1 JSON"
						onClick={() => void handleExportPostman()}
						class="px-1.5 py-0.5 rounded lw-btn-theme flex items-center gap-1"
					>
						<Download class="w-3 h-3" />
						Export
					</button>
				</div>
			</div>

			{/* Environment Selector Bar */}
			<div class="px-2.5 py-1.5 border-b border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)]/60 flex items-center justify-between gap-1.5 text-[10px] shrink-0">
				<select
					aria-label="Active API Environment"
					value={activeEnvId()}
					onChange={(e) => setActiveEnvId(e.currentTarget.value)}
					class="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] text-[var(--lw-jade)]"
				>
					<option value="">No Environment</option>
					<For each={envs()}>{(env) => <option value={env.id}>Env: {env.name} ({env.variables.length})</option>}</For>
				</select>
				<button
					type="button"
					onClick={() => {
						const cur = envs().find((e) => e.id === activeEnvId());
						if (cur) {
							setEditingEnvName(cur.name);
							setEditingEnvVars([...cur.variables]);
						} else {
							setEditingEnvName("Local");
							setEditingEnvVars([{ key: "baseUrl", value: "http://localhost:3000", enabled: true }]);
						}
						setEnvEditorOpen((v) => !v);
					}}
					class="px-2 py-0.5 rounded lw-btn-theme"
				>
					Env Vars
				</button>
				<button
					type="button"
					disabled={runningCollection() || savedList().length === 0}
					onClick={() => void handleRunCollection()}
					class="px-2 py-0.5 rounded lw-btn-amber disabled:opacity-40 flex items-center gap-1"
				>
					<Play class="w-3 h-3" />
					{runningCollection() ? "Running…" : "Run All"}
				</button>
			</div>

			<Show when={importModalOpen()}>
				<div class="p-2.5 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1.5 text-[11px] shrink-0">
					<div class="font-semibold text-[var(--lw-amber)]">
						Paste cURL command, Postman v2.1 JSON, or OpenAPI 3.x JSON
					</div>
					<textarea
						rows={4}
						value={importText()}
						onInput={(e) => setImportText(e.currentTarget.value)}
						placeholder="curl -X POST https://api.example.com/v1/users -H 'Authorization: Bearer ...' -d '{...}'"
						class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] font-mono-code text-[10.5px]"
					/>
					<div class="flex justify-end gap-1.5">
						<button type="button" onClick={() => setImportModalOpen(false)} class="px-2 py-0.5 rounded lw-btn-theme">
							Cancel
						</button>
						<button type="button" onClick={() => void handleImport()} class="px-2 py-0.5 rounded lw-btn-amber">
							Import Into Collection
						</button>
					</div>
				</div>
			</Show>

			<Show when={envEditorOpen()}>
				<div class="p-2.5 border-b border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-1.5 text-[10.5px] shrink-0">
					<div class="flex items-center gap-1.5">
						<input
							type="text"
							value={editingEnvName()}
							onInput={(e) => setEditingEnvName(e.currentTarget.value)}
							placeholder="Environment Name"
							class="flex-1 px-2 py-0.5 rounded bg-[var(--lw-bg-panel)] border border-[var(--lw-border)]"
						/>
						<button
							type="button"
							onClick={() =>
								setEditingEnvVars((v) => [...v, { key: "", value: "", enabled: true }])
							}
							class="px-2 py-0.5 rounded lw-btn-theme"
						>
							+ Var
						</button>
					</div>
					<div class="max-h-28 overflow-y-auto lw-scroll space-y-1">
						<For each={editingEnvVars()}>
							{(row, idx) => (
								<div class="flex items-center gap-1">
									<input
										type="text"
										value={row.key}
										onInput={(e) =>
											setEditingEnvVars((prev) =>
												prev.map((x, i) => (i === idx() ? { ...x, key: e.currentTarget.value } : x)),
											)
										}
										placeholder="key"
										class="w-1/3 px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] font-mono-code"
									/>
									<input
										type="text"
										value={row.value}
										onInput={(e) =>
											setEditingEnvVars((prev) =>
												prev.map((x, i) => (i === idx() ? { ...x, value: e.currentTarget.value } : x)),
											)
										}
										placeholder="value"
										class="flex-1 px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] font-mono-code"
									/>
								</div>
							)}
						</For>
					</div>
					<div class="flex justify-end gap-1.5">
						<button type="button" onClick={() => setEnvEditorOpen(false)} class="px-2 py-0.5 rounded lw-btn-theme">
							Close
						</button>
						<button
							type="button"
							onClick={async () => {
								const id = activeEnvId() || crypto.randomUUID();
								const res = await hostRpc.studioApiEnvSave({
									environment: {
										id,
										workspaceRoot: props.workspaceRoot,
										name: editingEnvName() || "Default",
										variables: editingEnvVars(),
										updatedAt: Date.now(),
									},
								});
								setEnvs(res.environments);
								setActiveEnvId(id);
								setEnvEditorOpen(false);
								props.onToast("Saved API environment variables");
							}}
							class="px-2 py-0.5 rounded lw-btn-amber"
						>
							Save Env
						</button>
					</div>
				</div>
			</Show>

			<Show when={collectionRun()}>
				{(cr) => (
					<div class="p-2 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[10.5px] space-y-1 shrink-0 max-h-32 overflow-y-auto lw-scroll">
						<div class="flex items-center justify-between font-semibold">
							<span>
								Collection Run: <span class="text-emerald-400">{cr().passed} passed</span> ·{" "}
								<span class="text-rose-400">{cr().failed} failed</span>
							</span>
							<button type="button" onClick={() => setCollectionRun(null)} class="text-[var(--lw-muted)]">
								Dismiss
							</button>
						</div>
						<For each={cr().items}>
							{(it) => (
								<div class="flex items-center justify-between font-mono-code">
									<span class="truncate">
										{it.ok ? "✓" : "✗"} [{it.method}] {it.name}
									</span>
									<span class={it.ok ? "text-emerald-400" : "text-rose-400"}>
										{it.status || "ERR"} · {it.elapsedMs}ms
									</span>
								</div>
							)}
						</For>
					</div>
				)}
			</Show>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5 min-h-0">
				<Show when={protocol() === "http"}>
					<form onSubmit={(e) => void handleSendHttp(e)} class="space-y-1.5">
						<div class="flex gap-1">
							<select
								value={method()}
								onChange={(e) => setMethod(e.currentTarget.value as ApiSavedRequest["method"])}
								class="px-1.5 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[var(--lw-amber)]"
							>
								<For each={["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] as const}>
									{(m) => <option value={m}>{m}</option>}
								</For>
							</select>
							<input
								type="text"
								value={url()}
								onInput={(e) => setUrl(e.currentTarget.value)}
								placeholder="https://... or {{baseUrl}}/endpoint"
								class="flex-1 min-w-0 px-2 py-1 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] focus:border-[var(--lw-jade)] outline-none"
							/>
							<button
								type="submit"
								disabled={sending()}
								class="px-2.5 py-1 text-xs rounded lw-btn-amber flex items-center gap-1 shrink-0"
							>
								<Send class="w-3 h-3" />
								{sending() ? "…" : "Send"}
							</button>
						</div>

						<div class="flex gap-1">
							<input
								type="text"
								value={folder()}
								onInput={(e) => setFolder(e.currentTarget.value)}
								placeholder="Folder"
								class="w-24 px-2 py-1 text-[11px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
							/>
							<input
								type="text"
								value={reqName()}
								onInput={(e) => setReqName(e.currentTarget.value)}
								placeholder="Request name..."
								class="flex-1 min-w-0 px-2 py-1 text-[11px] rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
							/>
							<button
								type="button"
								onClick={() => {
									setReqId(crypto.randomUUID());
									setReqName("New Request");
								}}
								title="New Request"
								class="px-1.5 py-1 text-[11px] rounded lw-btn-theme"
							>
								<Plus class="w-3 h-3" />
							</button>
							<button
								type="button"
								onClick={() => void handleSaveRequest()}
								class="px-2 py-1 text-[11px] rounded lw-btn-theme flex items-center gap-1"
							>
								<Save class="w-3 h-3 text-[var(--lw-jade)]" />
								Save
							</button>
						</div>
					</form>

					{/* Postman Request Sub-tabs */}
					<div class="flex flex-wrap gap-1 border-b border-[var(--lw-border)]/70 pb-1 text-[10px]">
						<For each={["params", "auth", "headers", "body", "tests", "code"] as const}>
							{(t) => (
								<button
									type="button"
									onClick={() => setReqTab(t)}
									class={`px-2 py-0.5 rounded uppercase ${
										reqTab() === t
											? "bg-[var(--lw-jade)]/20 text-[var(--lw-jade)] font-semibold"
											: "text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
									}`}
								>
									{t}
								</button>
							)}
						</For>
					</div>

					<Show when={reqTab() === "params"}>
						<div class="space-y-1">
							<div class="flex justify-between items-center text-[10px] text-[var(--lw-muted)]">
								<span>Query Parameters (supports {"{{var}}"})</span>
								<button
									type="button"
									onClick={() =>
										setQueryParams((p) => [...p, { key: "", value: "", enabled: true }])
									}
									class="px-1.5 py-0.5 rounded lw-btn-theme"
								>
									+ Param
								</button>
							</div>
							<For each={queryParams()}>
								{(row, idx) => (
									<div class="flex items-center gap-1 text-[11px]">
										<input
											type="checkbox"
											checked={row.enabled}
											onChange={(e) =>
												setQueryParams((prev) =>
													prev.map((x, i) =>
														i === idx() ? { ...x, enabled: e.currentTarget.checked } : x,
													),
												)
											}
										/>
										<input
											type="text"
											value={row.key}
											onInput={(e) =>
												setQueryParams((prev) =>
													prev.map((x, i) => (i === idx() ? { ...x, key: e.currentTarget.value } : x)),
												)
											}
											placeholder="key"
											class="w-1/3 px-1.5 py-0.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code"
										/>
										<input
											type="text"
											value={row.value}
											onInput={(e) =>
												setQueryParams((prev) =>
													prev.map((x, i) => (i === idx() ? { ...x, value: e.currentTarget.value } : x)),
												)
											}
											placeholder="value"
											class="flex-1 px-1.5 py-0.5 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code"
										/>
									</div>
								)}
							</For>
						</div>
					</Show>

					<Show when={reqTab() === "auth"}>
						<div class="space-y-1.5 text-[11px]">
							<div class="flex items-center gap-2">
								<KeyRound class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
								<select
									value={authType()}
									onChange={(e) => setAuthType(e.currentTarget.value as any)}
									class="flex-1 px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]"
								>
									<option value="none">No Auth</option>
									<option value="bearer">Bearer Token</option>
									<option value="basic">Basic Auth</option>
									<option value="apikey">API Key (Header / Query)</option>
								</select>
							</div>
							<Show when={authType() === "bearer"}>
								<input
									type="text"
									value={authToken()}
									onInput={(e) => setAuthToken(e.currentTarget.value)}
									placeholder="Bearer token or {{accessToken}}"
									class="w-full px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code"
								/>
							</Show>
							<Show when={authType() === "basic"}>
								<div class="grid grid-cols-2 gap-1.5">
									<input
										type="text"
										value={authUser()}
										onInput={(e) => setAuthUser(e.currentTarget.value)}
										placeholder="Username"
										class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code"
									/>
									<input
										type="password"
										value={authPass()}
										onInput={(e) => setAuthPass(e.currentTarget.value)}
										placeholder="Password"
										class="px-2 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code"
									/>
								</div>
							</Show>
							<Show when={authType() === "apikey"}>
								<div class="grid grid-cols-3 gap-1">
									<input
										type="text"
										value={apiKeyName()}
										onInput={(e) => setApiKeyName(e.currentTarget.value)}
										placeholder="Key"
										class="px-1.5 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code"
									/>
									<input
										type="text"
										value={apiKeyValue()}
										onInput={(e) => setApiKeyValue(e.currentTarget.value)}
										placeholder="Value"
										class="px-1.5 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)] font-mono-code"
									/>
									<select
										value={apiKeyIn()}
										onChange={(e) => setApiKeyIn(e.currentTarget.value as "header" | "query")}
										class="px-1.5 py-1 rounded bg-[var(--lw-bg-void)] border border-[var(--lw-border)]"
									>
										<option value="header">Header</option>
										<option value="query">Query</option>
									</select>
								</div>
							</Show>
						</div>
					</Show>

					<Show when={reqTab() === "headers"}>
						<textarea
							rows={3}
							value={headersJson()}
							onInput={(e) => setHeadersJson(e.currentTarget.value)}
							spellcheck={false}
							class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] font-mono-code"
						/>
					</Show>

					<Show when={reqTab() === "body"}>
						<div class="space-y-1.5">
							<div class="flex gap-1 text-[10px]">
								<For each={["none", "json", "graphql", "urlencoded", "raw"] as const}>
									{(bm) => (
										<button
											type="button"
											onClick={() => setBodyMode(bm)}
											class={`px-1.5 py-0.5 rounded uppercase border ${
												bodyMode() === bm
													? "border-[var(--lw-amber)] text-[var(--lw-amber)]"
													: "border-[var(--lw-border)] text-[var(--lw-muted)]"
											}`}
										>
											{bm}
										</button>
									)}
								</For>
							</div>
							<Show when={bodyMode() !== "none"}>
								<textarea
									rows={4}
									value={body()}
									onInput={(e) => setBody(e.currentTarget.value)}
									spellcheck={false}
									placeholder={
										bodyMode() === "graphql"
											? "query { viewer { login } }"
											: '{"hello": "longwang"}'
									}
									class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px] font-mono-code"
								/>
							</Show>
							<Show when={bodyMode() === "graphql"}>
								<textarea
									rows={2}
									value={graphqlVars()}
									onInput={(e) => setGraphqlVars(e.currentTarget.value)}
									spellcheck={false}
									placeholder='GraphQL Variables JSON: {"id": 1}'
									class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code"
								/>
							</Show>
						</div>
					</Show>

					<Show when={reqTab() === "tests"}>
						<textarea
							rows={4}
							value={testScript()}
							onInput={(e) => setTestScript(e.currentTarget.value)}
							spellcheck={false}
							placeholder='test("200 OK", () => { expect(res.status).toBe(200); });'
							class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code text-[var(--lw-jade)]"
						/>
					</Show>

					<Show when={reqTab() === "code"}>
						<div class="space-y-1.5">
							<div class="flex items-center justify-between gap-1 text-[10px]">
								<div class="flex gap-1">
									<For each={["curl", "fetch", "python", "go", "cpp"] as const}>
										{(lang) => (
											<button
												type="button"
												onClick={() => setCodeLang(lang)}
												class={`px-1.5 py-0.5 rounded uppercase border ${
													codeLang() === lang
														? "border-[var(--lw-jade)] text-[var(--lw-jade)]"
														: "border-[var(--lw-border)] text-[var(--lw-muted)]"
												}`}
											>
												{lang}
											</button>
										)}
									</For>
								</div>
								<button
									type="button"
									onClick={() => {
										void navigator.clipboard?.writeText(
											generateSnippetClient(method(), url(), headersJson(), body(), codeLang()),
										);
										props.onToast("Copied generated client snippet");
									}}
									class="px-1.5 py-0.5 rounded lw-btn-theme flex items-center gap-1"
								>
									<Copy class="w-3 h-3" />
									Copy
								</button>
							</div>
							<pre class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code overflow-x-auto max-h-36">
								{generateSnippetClient(method(), url(), headersJson(), body(), codeLang())}
							</pre>
						</div>
					</Show>

					<Show when={response()}>
						{(resp) => (
							<div class="rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] p-2 space-y-1.5">
								<div class="flex items-center justify-between text-[11px] font-mono-code">
									<span class={resp().ok ? "text-emerald-400 font-semibold" : "text-rose-400 font-semibold"}>
										{resp().status} {resp().statusText}
									</span>
									<span class="text-[var(--lw-muted)]">
										{resp().elapsedMs}ms · {resp().byteLength} B
									</span>
								</div>
								<div class="flex flex-wrap items-center justify-between gap-1 text-[10px]">
									<div class="flex gap-1">
										<For each={["body", "headers", "tests", "diff"] as const}>
											{(rt) => (
												<button
													type="button"
													onClick={() => setRespTab(rt)}
													class={`px-1.5 py-0.5 rounded uppercase ${
														respTab() === rt
															? "bg-[var(--lw-jade)]/20 text-[var(--lw-jade)]"
															: "text-[var(--lw-muted)]"
													}`}
												>
													{rt}
													{rt === "tests" && resp().testResults ? ` (${resp().testResults!.length})` : ""}
												</button>
											)}
										</For>
									</div>
									<Show when={respTab() === "body"}>
										<input
											type="text"
											value={jsonFilter()}
											onInput={(e) => setJsonFilter(e.currentTarget.value)}
											placeholder="JSON filter e.g. $.tag_name"
											class="px-1.5 py-0.5 rounded bg-[var(--lw-bg-panel)] border border-[var(--lw-border)] font-mono-code w-36"
										/>
									</Show>
								</div>
								<Show when={resp().error}>
									<div class="text-[11px] text-rose-400">{resp().error}</div>
								</Show>
								<Show when={respTab() === "body"}>
									<pre class="max-h-48 overflow-auto lw-scroll text-[10.5px] font-mono-code whitespace-pre-wrap break-all m-0">
										{filteredRespBody()}
									</pre>
								</Show>
								<Show when={respTab() === "headers"}>
									<pre class="max-h-40 overflow-auto lw-scroll text-[10.5px] font-mono-code m-0">
										{JSON.stringify(resp().headers, null, 2)}
									</pre>
								</Show>
								<Show when={respTab() === "tests"}>
									<div class="space-y-1 text-[10.5px] font-mono-code">
										<Show
											when={(resp().testResults?.length ?? 0) > 0}
											fallback={<div class="text-[var(--lw-muted)]">No test assertions ran.</div>}
										>
											<For each={resp().testResults ?? []}>
												{(tr) => (
													<div class="flex items-center gap-1.5">
														{tr.passed ? (
															<CheckCircle2 class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
														) : (
															<XCircle class="w-3.5 h-3.5 text-rose-400 shrink-0" />
														)}
														<span class={tr.passed ? "text-emerald-300" : "text-rose-300"}>
															{tr.name}
															{tr.message ? ` — ${tr.message}` : ""}
														</span>
													</div>
												)}
											</For>
										</Show>
									</div>
								</Show>
								<Show when={respTab() === "diff"}>
									<div class="grid grid-cols-2 gap-1.5 text-[10px] font-mono-code max-h-40 overflow-auto lw-scroll">
										<pre class="p-1 rounded bg-[var(--lw-bg-panel)] whitespace-pre-wrap break-all">
											{prevResponseBody() ?? "(No previous response)"}
										</pre>
										<pre class="p-1 rounded bg-[var(--lw-bg-panel)] whitespace-pre-wrap break-all text-[var(--lw-jade)]">
											{resp().body}
										</pre>
									</div>
								</Show>
							</div>
						)}
					</Show>

					{/* Saved Collection Tree */}
					<Show when={groupedCollection().length > 0}>
						<div class="space-y-1.5 pt-1 border-t border-[var(--lw-border)]">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold">
								Workspace Collection ({savedList().length})
							</div>
							<For each={groupedCollection()}>
								{([folderName, items]) => (
									<div class="space-y-1">
										<div class="flex items-center gap-1 text-[10px] font-semibold text-[var(--lw-muted)]">
											<Folder class="w-3 h-3 text-[var(--lw-amber)]" />
											<span>{folderName}</span>
										</div>
										<For each={items}>
											{(item) => (
												<div class="flex items-center justify-between gap-1 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]">
													<button
														type="button"
														onClick={() => loadSavedRequest(item)}
														class="flex-1 min-w-0 text-left truncate hover:text-[var(--lw-jade)] font-mono-code"
													>
														<span class="text-[var(--lw-amber)] mr-1">{item.method}</span>
														{item.name}
													</button>
													<button
														type="button"
														onClick={async () => {
															const res = await hostRpc.studioApiDelete({
																rootPath: props.workspaceRoot,
																id: item.id,
															});
															setSavedList(res.requests);
														}}
														class="text-[var(--lw-muted)] hover:text-rose-400"
													>
														<Trash2 class="w-3 h-3" />
													</button>
												</div>
											)}
										</For>
									</div>
								)}
							</For>
						</div>
					</Show>
				</Show>

				<Show when={protocol() === "ws"}>
					<div class="space-y-2">
						<div class="flex gap-1">
							<input
								type="text"
								value={wsUrl()}
								onInput={(e) => setWsUrl(e.currentTarget.value)}
								class="flex-1 px-2 py-1 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
							/>
							<button
								type="button"
								onClick={toggleWebSocket}
								class={`px-2.5 py-1 text-xs rounded ${wsConnected() ? "lw-btn-theme text-rose-400" : "lw-btn-amber"}`}
							>
								{wsConnected() ? "Disconnect" : "Connect"}
							</button>
						</div>
						<div class="flex gap-1">
							<input
								type="text"
								value={wsMsg()}
								onInput={(e) => setWsMsg(e.currentTarget.value)}
								class="flex-1 px-2 py-1 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
							/>
							<button
								type="button"
								disabled={!wsConnected()}
								onClick={() => {
									ws?.send(wsMsg());
									setWsLogs((p) => [...p, `>> ${wsMsg()}`]);
								}}
								class="px-2.5 py-1 text-xs rounded lw-btn-theme disabled:opacity-40 flex items-center gap-1"
							>
								<Play class="w-3 h-3 text-[var(--lw-jade)]" />
								Send
							</button>
						</div>
						<div class="rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] p-2 h-52 overflow-y-auto lw-scroll text-[11px] font-mono-code space-y-0.5">
							<For each={wsLogs()}>{(line) => <div>{line}</div>}</For>
						</div>
					</div>
				</Show>

				<Show when={protocol() === "sse"}>
					<div class="space-y-2">
						<div class="flex gap-1">
							<input
								type="text"
								value={sseUrl()}
								onInput={(e) => setSseUrl(e.currentTarget.value)}
								placeholder="https://.../events"
								class="flex-1 px-2 py-1 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)]"
							/>
							<button
								type="button"
								onClick={toggleSse}
								class={`px-2.5 py-1 text-xs rounded ${sseConnected() ? "lw-btn-theme text-rose-400" : "lw-btn-amber"}`}
							>
								{sseConnected() ? "Stop SSE" : "Subscribe"}
							</button>
						</div>
						<div class="rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] p-2 h-52 overflow-y-auto lw-scroll text-[11px] font-mono-code space-y-0.5">
							<For each={sseEvents()}>{(line) => <div>{line}</div>}</For>
						</div>
					</div>
				</Show>
			</div>
		</div>
	);
}
