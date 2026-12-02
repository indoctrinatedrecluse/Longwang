import type { ApiHttpResponse } from "../shared/studioTypes";

export async function executeApiHttpRequest(params: {
	method: string;
	url: string;
	headersJson: string;
	body?: string;
}): Promise<ApiHttpResponse> {
	const t0 = performance.now();
	const ac = new AbortController();
	const timer = setTimeout(() => ac.abort(), 15_000);
	try {
		let headers: Record<string, string> = {};
		if (params.headersJson.trim()) {
			const parsed = JSON.parse(params.headersJson);
			if (parsed && typeof parsed === "object") {
				for (const [k, v] of Object.entries(parsed)) {
					headers[k] = String(v);
				}
			}
		}

		const upper = params.method.toUpperCase();
		const hasBody = upper !== "GET" && upper !== "HEAD" && Boolean(params.body);

		const res = await fetch(params.url, {
			method: upper,
			headers,
			body: hasBody ? params.body : undefined,
			signal: ac.signal,
		});
		const elapsedMs = Math.round(performance.now() - t0);
		const rawText = await res.text();
		const byteLength = Buffer.byteLength(rawText, "utf8");
		const contentType = res.headers.get("content-type") ?? "text/plain";

		let body = rawText;
		if (contentType.includes("json")) {
			try {
				body = JSON.stringify(JSON.parse(rawText), null, 2);
			} catch {}
		}

		const respHeaders: Record<string, string> = {};
		res.headers.forEach((v, k) => {
			respHeaders[k] = v;
		});

		return {
			ok: res.ok,
			status: res.status,
			statusText: res.statusText,
			elapsedMs,
			byteLength,
			headers: respHeaders,
			body,
			contentType,
		};
	} catch (err) {
		return {
			ok: false,
			status: 0,
			statusText: "Request Error",
			elapsedMs: Math.round(performance.now() - t0),
			byteLength: 0,
			headers: {},
			body: "",
			contentType: "text/plain",
			error: err instanceof Error ? err.message : String(err),
		};
	} finally {
		clearTimeout(timer);
	}
}
