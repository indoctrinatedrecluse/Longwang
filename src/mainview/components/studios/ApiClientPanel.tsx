import { Globe, Play, Save, Send, Trash2 } from "lucide-solid";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { ApiHttpResponse, ApiSavedRequest } from "../../../shared/studioTypes";
import { hostRpc } from "../../lib/rpcClient";

export interface ApiClientPanelProps {
	workspaceRoot: string;
	onToast: (msg: string) => void;
}

export default function ApiClientPanel(props: ApiClientPanelProps) {
	const [mode, setMode] = createSignal<"http" | "ws">("http");
	const [method, setMethod] = createSignal<ApiSavedRequest["method"]>("GET");
	const [url, setUrl] = createSignal("https://api.github.com/repos/recluse-dev/Longwang/releases/latest");
	const [reqName, setReqName] = createSignal("GitHub Latest Release");
	const [headersJson, setHeadersJson] = createSignal('{\n  "Accept": "application/json"\n}');
	const [body, setBody] = createSignal("");
	const [sending, setSending] = createSignal(false);
	const [response, setResponse] = createSignal<ApiHttpResponse | null>(null);
	const [respTab, setRespTab] = createSignal<"body" | "headers">("body");
	const [savedList, setSavedList] = createSignal<ApiSavedRequest[]>([]);

	// WebSocket live client
	const [wsUrl, setWsUrl] = createSignal("wss://echo.websocket.events");
	const [wsConnected, setWsConnected] = createSignal(false);
	const [wsMsg, setWsMsg] = createSignal('{"ping": "longwang"}');
	const [wsLogs, setWsLogs] = createSignal<string[]>([]);
	let ws: WebSocket | null = null;

	async function loadSaved() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioApiList({ rootPath: props.workspaceRoot });
		setSavedList(res.requests);
	}

	onMount(() => void loadSaved());
	createEffect(() => {
		void props.workspaceRoot;
		void loadSaved();
	});
	onCleanup(() => {
		try {
			ws?.close();
		} catch {}
	});

	async function handleSendHttp(e: Event) {
		e.preventDefault();
		if (!url().trim()) return;
		setSending(true);
		try {
			const res = await hostRpc.studioApiExecute({
				method: method(),
				url: url().trim(),
				headersJson: headersJson(),
				body: body(),
			});
			setResponse(res);
		} finally {
			setSending(false);
		}
	}

	async function handleSaveRequest() {
		if (!props.workspaceRoot) return;
		const res = await hostRpc.studioApiSave({
			request: {
				id: crypto.randomUUID(),
				workspaceRoot: props.workspaceRoot,
				name: reqName().trim() || `${method()} ${url().slice(0, 32)}`,
				method: method(),
				url: url().trim(),
				headersJson: headersJson(),
				body: body(),
				updatedAt: Date.now(),
			},
		});
		setSavedList(res.requests);
		props.onToast("Saved API request to workspace collection");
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
				setWsLogs((p) => [...p.slice(-80), `<< ${String(ev.data)}`]);
			};
			ws.onerror = () => {
				setWsLogs((p) => [...p, "[WebSocket Error]"]);
			};
			ws.onclose = () => {
				setWsConnected(false);
				setWsLogs((p) => [...p, "[Disconnected]"]);
			};
		} catch (err) {
			props.onToast(String(err));
		}
	}

	return (
		<div class="flex flex-col h-full min-h-0 text-xs">
			<div class="p-3 border-b border-[var(--lw-border)] space-y-2 shrink-0">
				<div class="flex items-center justify-between">
					<div>
						<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold flex items-center gap-1">
							<Globe class="w-3.5 h-3.5" />
							REST / WebSocket Client
						</div>
						<div class="text-[11px] text-[var(--lw-muted)]">
							Saved Collections · Live Latency · Headers &amp; Frames
						</div>
					</div>
				</div>
				<div class="grid grid-cols-2 gap-1 bg-[var(--lw-bg-void)] p-0.5 rounded border border-[var(--lw-border)] text-[10.5px]">
					<button
						type="button"
						onClick={() => setMode("http")}
						class={`py-1 rounded font-medium ${mode() === "http" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-jade)]" : "text-[var(--lw-muted)]"}`}
					>
						HTTP REST
					</button>
					<button
						type="button"
						onClick={() => setMode("ws")}
						class={`py-1 rounded font-medium ${mode() === "ws" ? "bg-[var(--lw-bg-elevated)] text-[var(--lw-amber)]" : "text-[var(--lw-muted)]"}`}
					>
						WebSocket Live
					</button>
				</div>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-3">
				<Show when={mode() === "http"}>
					<form onSubmit={handleSendHttp} class="space-y-1.5">
						<div class="flex gap-1">
							<select
								value={method()}
								onChange={(e) => setMethod(e.currentTarget.value as ApiSavedRequest["method"])}
								class="px-1.5 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[var(--lw-amber)] font-semibold"
							>
								<option value="GET">GET</option>
								<option value="POST">POST</option>
								<option value="PUT">PUT</option>
								<option value="PATCH">PATCH</option>
								<option value="DELETE">DELETE</option>
								<option value="HEAD">HEAD</option>
							</select>
							<input
								type="text"
								value={url()}
								onInput={(e) => setUrl(e.currentTarget.value)}
								placeholder="https://..."
								class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							/>
							<button
								type="submit"
								disabled={sending()}
								class="px-2.5 py-1 rounded bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-1"
							>
								<Send class="w-3 h-3" />
								{sending() ? "..." : "Send"}
							</button>
						</div>

						<div class="flex gap-1">
							<input
								type="text"
								value={reqName()}
								onInput={(e) => setReqName(e.currentTarget.value)}
								placeholder="Collection item name..."
								class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[11px]"
							/>
							<button
								type="button"
								onClick={() => void handleSaveRequest()}
								class="px-2 py-1 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[var(--lw-amber)] flex items-center gap-1 text-[10.5px]"
							>
								<Save class="w-3 h-3" />
								Save
							</button>
						</div>

						<textarea
							rows={2}
							value={headersJson()}
							onInput={(e) => setHeadersJson(e.currentTarget.value)}
							placeholder="Headers JSON..."
							class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px]"
						/>
						<Show when={method() !== "GET" && method() !== "HEAD"}>
							<textarea
								rows={3}
								value={body()}
								onInput={(e) => setBody(e.currentTarget.value)}
								placeholder="Request Body (JSON / raw text)..."
								class="w-full p-1.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px]"
							/>
						</Show>
					</form>

					<Show when={savedList().length > 0}>
						<div class="space-y-1">
							<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)] font-semibold">
								Saved Requests ({savedList().length})
							</div>
							<div class="max-h-28 overflow-y-auto lw-scroll space-y-1">
								<For each={savedList()}>
									{(item) => (
										<div class="flex items-center justify-between gap-1 px-2 py-1 rounded border border-[var(--lw-border)]/70 bg-[var(--lw-bg-void)]">
											<button
												type="button"
												onClick={() => {
													setMethod(item.method);
													setUrl(item.url);
													setReqName(item.name);
													setHeadersJson(item.headersJson);
													setBody(item.body);
												}}
												class="min-w-0 flex-1 text-left truncate"
											>
												<span class="font-mono-code text-[var(--lw-amber)] mr-1.5">
													{item.method}
												</span>
												<span>{item.name}</span>
											</button>
											<button
												type="button"
												onClick={() =>
													void hostRpc
														.studioApiDelete({
															rootPath: props.workspaceRoot,
															id: item.id,
														})
														.then((r) => setSavedList(r.requests))
												}
												class="text-[var(--lw-muted)] hover:text-rose-400"
											>
												<Trash2 class="w-3 h-3" />
											</button>
										</div>
									)}
								</For>
							</div>
						</div>
					</Show>

					<Show when={response()}>
						{(res) => (
							<div class="space-y-1.5">
								<div class="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono-code">
									<span
										class={
											res().ok
												? "text-[var(--lw-jade)] font-semibold"
												: "text-rose-400 font-semibold"
										}
									>
										{res().status} {res().statusText}
									</span>
									<span class="text-[var(--lw-muted)]">
										{res().elapsedMs}ms · {res().byteLength} B
									</span>
								</div>
								<div class="flex gap-1 text-[10px]">
									<button
										type="button"
										onClick={() => setRespTab("body")}
										class={`px-2 py-0.5 rounded border ${respTab() === "body" ? "border-[var(--lw-jade)] text-[var(--lw-jade)]" : "border-[var(--lw-border)]"}`}
									>
										Body
									</button>
									<button
										type="button"
										onClick={() => setRespTab("headers")}
										class={`px-2 py-0.5 rounded border ${respTab() === "headers" ? "border-[var(--lw-amber)] text-[var(--lw-amber)]" : "border-[var(--lw-border)]"}`}
									>
										Headers ({Object.keys(res().headers).length})
									</button>
								</div>
								<pre class="max-h-56 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code whitespace-pre-wrap break-all">
									{res().error
										? res().error
										: respTab() === "body"
											? res().body
											: JSON.stringify(res().headers, null, 2)}
								</pre>
							</div>
						)}
					</Show>
				</Show>

				<Show when={mode() === "ws"}>
					<div class="space-y-2">
						<div class="flex gap-1">
							<input
								type="text"
								value={wsUrl()}
								onInput={(e) => setWsUrl(e.currentTarget.value)}
								class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							/>
							<button
								type="button"
								onClick={toggleWebSocket}
								class={`px-2.5 py-1 rounded font-semibold text-[11px] flex items-center gap-1 ${
									wsConnected()
										? "border border-rose-500/50 text-rose-400"
										: "bg-[var(--lw-jade)] text-[#041014]"
								}`}
							>
								{wsConnected() ? "Close" : "Connect"}
							</button>
						</div>
						<div class="flex gap-1">
							<input
								type="text"
								value={wsMsg()}
								onInput={(e) => setWsMsg(e.currentTarget.value)}
								placeholder="Message frame..."
								class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px]"
							/>
							<button
								type="button"
								disabled={!wsConnected()}
								onClick={() => {
									ws?.send(wsMsg());
									setWsLogs((p) => [...p.slice(-80), `>> ${wsMsg()}`]);
								}}
								class="px-2 py-1 rounded border border-[var(--lw-amber)] text-[var(--lw-amber)] disabled:opacity-45 flex items-center gap-1"
							>
								<Play class="w-3 h-3" />
								Send
							</button>
						</div>
						<pre class="h-56 overflow-y-auto lw-scroll p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] text-[10.5px] font-mono-code whitespace-pre-wrap break-all">
							{wsLogs().join("\n") || "WebSocket frame stream ready."}
						</pre>
					</div>
				</Show>
			</div>
		</div>
	);
}
