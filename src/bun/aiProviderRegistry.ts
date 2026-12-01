import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import type {
	AiCredentialView,
	AiProviderId,
	AiProviderMeta,
	AiTestConnectionResult,
} from "../shared/aiTypes";
import { dpapiProtect, dpapiUnprotect } from "./nativeCore";
import type { SqliteStore } from "./sqliteStore";

export const AI_PROVIDER_CATALOG: AiProviderMeta[] = [
	{
		id: "openai",
		name: "OpenAI",
		defaultBaseUrl: "https://api.openai.com/v1",
		defaultModels: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "o3-mini", "o4-mini"],
		requiresKey: true,
		keyPlaceholder: "sk-proj-...",
	},
	{
		id: "openrouter",
		name: "OpenRouter",
		defaultBaseUrl: "https://openrouter.ai/api/v1",
		defaultModels: [
			"anthropic/claude-sonnet-4",
			"openai/gpt-4.1",
			"google/gemini-2.5-pro",
			"deepseek/deepseek-r1",
			"qwen/qwen-2.5-coder-32b-instruct",
		],
		requiresKey: true,
		keyPlaceholder: "sk-or-v1-...",
	},
	{
		id: "deepseek",
		name: "DeepSeek",
		defaultBaseUrl: "https://api.deepseek.com/v1",
		defaultModels: ["deepseek-chat", "deepseek-reasoner"],
		requiresKey: true,
		keyPlaceholder: "sk-...",
	},
	{
		id: "google",
		name: "Google AI Studio (Gemini)",
		defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
		defaultModels: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.5-flash-lite"],
		requiresKey: true,
		keyPlaceholder: "AIzaSy...",
	},
	{
		id: "anthropic",
		name: "Anthropic (Claude)",
		defaultBaseUrl: "https://api.anthropic.com/v1",
		defaultModels: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-20250219", "claude-3-5-haiku-20241022"],
		requiresKey: true,
		keyPlaceholder: "sk-ant-...",
	},
	{
		id: "groq",
		name: "Groq",
		defaultBaseUrl: "https://api.groq.com/openai/v1",
		defaultModels: ["llama-3.3-70b-versatile", "qwen-qwq-32b", "deepseek-r1-distill-llama-70b"],
		requiresKey: true,
		keyPlaceholder: "gsk_...",
	},
	{
		id: "mistral",
		name: "Mistral AI",
		defaultBaseUrl: "https://api.mistral.ai/v1",
		defaultModels: ["codestral-latest", "mistral-large-latest", "devstral-small-2505"],
		requiresKey: true,
		keyPlaceholder: "mistral-...",
	},
	{
		id: "xai",
		name: "xAI (Grok)",
		defaultBaseUrl: "https://api.x.ai/v1",
		defaultModels: ["grok-3-beta", "grok-3-mini-beta", "grok-2-1212"],
		requiresKey: true,
		keyPlaceholder: "xai-...",
	},
	{
		id: "together",
		name: "Together AI",
		defaultBaseUrl: "https://api.together.xyz/v1",
		defaultModels: [
			"Qwen/Qwen2.5-Coder-32B-Instruct",
			"deepseek-ai/DeepSeek-R1",
			"meta-llama/Llama-3.3-70B-Instruct-Turbo",
		],
		requiresKey: true,
		keyPlaceholder: "tgp_v1_...",
	},
	{
		id: "ollama",
		name: "Ollama (Local)",
		defaultBaseUrl: "http://127.0.0.1:11434/v1",
		defaultModels: ["qwen2.5-coder:14b", "deepseek-r1:14b", "llama3.2:latest"],
		requiresKey: false,
		keyPlaceholder: "(optional — leave empty for local Ollama)",
	},
	{
		id: "custom",
		name: "Custom OpenAI-Compatible",
		defaultBaseUrl: "http://127.0.0.1:8000/v1",
		defaultModels: ["default-model"],
		requiresKey: false,
		keyPlaceholder: "Optional Bearer token",
	},
];

export function getProviderMeta(providerId: AiProviderId): AiProviderMeta {
	return (
		AI_PROVIDER_CATALOG.find((item) => item.id === providerId) ??
		AI_PROVIDER_CATALOG[AI_PROVIDER_CATALOG.length - 1]
	);
}

export function normalizeBaseUrl(rawUrl: string | undefined, fallback: string): string {
	const trimmed = (rawUrl ?? "").trim();
	const effective = trimmed.length > 0 ? trimmed : fallback;
	return effective.replace(/\/+$/, "");
}

function decryptStoredKey(encryptedKey: string): string {
	if (!encryptedKey) return "";
	try {
		return dpapiUnprotect(encryptedKey);
	} catch {
		return "";
	}
}

export function getDecryptedApiKey(store: SqliteStore, providerId: AiProviderId): string {
	const row = store.getAiCredential(providerId);
	if (!row) return "";
	return decryptStoredKey(row.encryptedKey);
}

export function listCredentialViews(store: SqliteStore): AiCredentialView[] {
	const savedRows = new Map(store.listAiCredentials().map((r) => [r.providerId, r]));
	return AI_PROVIDER_CATALOG.map((meta) => {
		const saved = savedRows.get(meta.id);
		const decrypted = saved ? decryptStoredKey(saved.encryptedKey) : "";
		return {
			providerId: meta.id,
			apiKey: decrypted,
			hasKey: decrypted.length > 0,
			customBaseUrl: saved?.customBaseUrl ?? "",
			defaultModel: saved?.defaultModel || meta.defaultModels[0] || "",
			discoveredModels:
				saved && saved.discoveredModels.length > 0 ? saved.discoveredModels : meta.defaultModels,
		};
	});
}

export function saveCredentialConfig(
	store: SqliteStore,
	params: {
		providerId: AiProviderId;
		apiKey?: string;
		customBaseUrl?: string;
		defaultModel?: string;
		discoveredModels?: string[];
	},
): AiCredentialView {
	const meta = getProviderMeta(params.providerId);
	const existing = store.getAiCredential(params.providerId);
	let encryptedKey = existing?.encryptedKey ?? "";

	if (typeof params.apiKey === "string") {
		const trimmedKey = params.apiKey.trim();
		encryptedKey = trimmedKey.length > 0 ? dpapiProtect(trimmedKey) : "";
	}

	const customBaseUrl =
		typeof params.customBaseUrl === "string"
			? params.customBaseUrl.trim()
			: (existing?.customBaseUrl ?? "");
	const discoveredModels =
		params.discoveredModels && params.discoveredModels.length > 0
			? Array.from(new Set(params.discoveredModels.filter((m) => m.trim().length > 0)))
			: (existing?.discoveredModels ?? []);
	const defaultModel =
		typeof params.defaultModel === "string" && params.defaultModel.trim().length > 0
			? params.defaultModel.trim()
			: existing?.defaultModel || discoveredModels[0] || meta.defaultModels[0] || "";

	store.saveAiCredential(
		params.providerId,
		encryptedKey,
		customBaseUrl,
		defaultModel,
		discoveredModels,
	);

	const plain = decryptStoredKey(encryptedKey);
	return {
		providerId: meta.id,
		apiKey: plain,
		hasKey: plain.length > 0,
		customBaseUrl,
		defaultModel,
		discoveredModels: discoveredModels.length > 0 ? discoveredModels : meta.defaultModels,
	};
}

function dedupeSortModels(models: string[]): string[] {
	return Array.from(new Set(models.map((m) => m.trim()).filter(Boolean))).sort((a, b) =>
		a.localeCompare(b),
	);
}

export async function testAndFetchModels(
	store: SqliteStore,
	providerId: AiProviderId,
	apiKeyOverride?: string,
	customUrlOverride?: string,
): Promise<AiTestConnectionResult> {
	const meta = getProviderMeta(providerId);
	const saved = store.getAiCredential(providerId);
	const effectiveKey =
		typeof apiKeyOverride === "string"
			? apiKeyOverride.trim()
			: decryptStoredKey(saved?.encryptedKey ?? "");
	const effectiveUrl = normalizeBaseUrl(
		customUrlOverride ?? saved?.customBaseUrl,
		meta.defaultBaseUrl,
	);

	if (meta.requiresKey && !effectiveKey) {
		return {
			ok: false,
			providerId,
			endpointUsed: effectiveUrl,
			models: saved?.discoveredModels.length ? saved.discoveredModels : meta.defaultModels,
			latencyMs: 0,
			message: `API key is required for ${meta.name}.`,
		};
	}

	const started = performance.now();
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 15_000);

	try {
		let models: string[] = [];

		if (providerId === "google") {
			const url = `${effectiveUrl}/models?key=${encodeURIComponent(effectiveKey)}`;
			const resp = await fetch(url, { signal: controller.signal });
			if (!resp.ok) {
				const errBody = await resp.text().catch(() => "");
				throw new Error(`HTTP ${resp.status}: ${errBody.slice(0, 220) || resp.statusText}`);
			}
			const json = (await resp.json()) as {
				models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
			};
			models = (json.models ?? [])
				.filter(
					(m) =>
						!m.supportedGenerationMethods ||
						m.supportedGenerationMethods.includes("generateContent"),
				)
				.map((m) => (m.name ?? "").replace(/^models\//, ""))
				.filter(Boolean);
		} else if (providerId === "anthropic") {
			const modelsEndpoint = effectiveUrl.endsWith("/v1")
				? `${effectiveUrl}/models`
				: `${effectiveUrl}/v1/models`;
			const resp = await fetch(modelsEndpoint, {
				headers: {
					"x-api-key": effectiveKey,
					"anthropic-version": "2023-06-01",
				},
				signal: controller.signal,
			});
			if (!resp.ok) {
				const errBody = await resp.text().catch(() => "");
				throw new Error(`HTTP ${resp.status}: ${errBody.slice(0, 220) || resp.statusText}`);
			}
			const json = (await resp.json()) as { data?: Array<{ id?: string }> };
			models = (json.data ?? []).map((m) => m.id ?? "").filter(Boolean);
		} else if (providerId === "ollama") {
			const rootUrl = effectiveUrl.replace(/\/v1$/, "");
			let fetched = false;
			try {
				const resp = await fetch(`${rootUrl}/api/tags`, { signal: controller.signal });
				if (resp.ok) {
					const json = (await resp.json()) as { models?: Array<{ name?: string }> };
					models = (json.models ?? []).map((m) => m.name ?? "").filter(Boolean);
					fetched = true;
				}
			} catch {
				// fallback to /v1/models below
			}
			if (!fetched) {
				const resp = await fetch(`${effectiveUrl}/models`, {
					headers: effectiveKey ? { Authorization: `Bearer ${effectiveKey}` } : undefined,
					signal: controller.signal,
				});
				if (!resp.ok) {
					throw new Error(`HTTP ${resp.status} from Ollama (${effectiveUrl})`);
				}
				const json = (await resp.json()) as { data?: Array<{ id?: string }> };
				models = (json.data ?? []).map((m) => m.id ?? "").filter(Boolean);
			}
		} else {
			const headers: Record<string, string> = {};
			if (effectiveKey) {
				headers.Authorization = `Bearer ${effectiveKey}`;
			}
			if (providerId === "openrouter") {
				headers["HTTP-Referer"] = "https://github.com/indoctrinatedrecluse/Longwang";
				headers["X-Title"] = "Longwang IDE";
			}
			const resp = await fetch(`${effectiveUrl}/models`, {
				headers,
				signal: controller.signal,
			});
			if (!resp.ok) {
				const errBody = await resp.text().catch(() => "");
				throw new Error(`HTTP ${resp.status}: ${errBody.slice(0, 220) || resp.statusText}`);
			}
			const json = (await resp.json()) as {
				data?: Array<{ id?: string }>;
				models?: Array<{ id?: string; name?: string }>;
			};
			if (Array.isArray(json.data)) {
				models = json.data.map((m) => m.id ?? "").filter(Boolean);
			} else if (Array.isArray(json.models)) {
				models = json.models.map((m) => m.id ?? m.name ?? "").filter(Boolean);
			}
		}

		const uniqueModels = dedupeSortModels(models);
		const latencyMs = Math.round(performance.now() - started);

		if (uniqueModels.length > 0 && saved) {
			store.saveAiCredential(
				providerId,
				saved.encryptedKey,
				saved.customBaseUrl,
				uniqueModels.includes(saved.defaultModel) ? saved.defaultModel : uniqueModels[0],
				uniqueModels,
			);
		}

		return {
			ok: true,
			providerId,
			endpointUsed: effectiveUrl,
			models: uniqueModels.length > 0 ? uniqueModels : meta.defaultModels,
			latencyMs,
			message:
				uniqueModels.length > 0
					? `Connected to ${meta.name} (${uniqueModels.length} models loaded in ${latencyMs} ms).`
					: `Connected to ${meta.name} (${latencyMs} ms), using curated default model list.`,
		};
	} catch (error) {
		const latencyMs = Math.round(performance.now() - started);
		const msg = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			providerId,
			endpointUsed: effectiveUrl,
			models: saved?.discoveredModels.length ? saved.discoveredModels : meta.defaultModels,
			latencyMs,
			message: `Connection failed (${effectiveUrl}): ${msg}`,
		};
	} finally {
		clearTimeout(timeout);
	}
}

export function resolveLanguageModel(
	store: SqliteStore,
	providerId: AiProviderId,
	requestedModel?: string,
): { model: LanguageModel; modelId: string; providerMeta: AiProviderMeta; baseUrl: string } {
	const meta = getProviderMeta(providerId);
	const saved = store.getAiCredential(providerId);
	const apiKey = decryptStoredKey(saved?.encryptedKey ?? "");
	const baseUrl = normalizeBaseUrl(saved?.customBaseUrl, meta.defaultBaseUrl);
	const modelId =
		(requestedModel ?? "").trim() ||
		saved?.defaultModel ||
		saved?.discoveredModels[0] ||
		meta.defaultModels[0];

	if (!modelId) {
		throw new Error(`No model selected for provider ${meta.name}.`);
	}
	if (meta.requiresKey && !apiKey) {
		throw new Error(
			`Missing API key for ${meta.name}. Open AI Vault Credentials to configure your key.`,
		);
	}

	if (providerId === "openai") {
		const openai = createOpenAI({
			apiKey,
			baseURL: baseUrl,
		});
		const model =
			baseUrl === meta.defaultBaseUrl ? openai(modelId) : openai.chat(modelId);
		return { model, modelId, providerMeta: meta, baseUrl };
	}

	if (providerId === "anthropic") {
		const anthropic = createAnthropic({
			apiKey,
			baseURL: baseUrl,
		});
		return { model: anthropic(modelId), modelId, providerMeta: meta, baseUrl };
	}

	if (providerId === "google") {
		const google = createGoogle({
			apiKey,
			baseURL: baseUrl,
		});
		return { model: google(modelId), modelId, providerMeta: meta, baseUrl };
	}

	const headers: Record<string, string> = {};
	if (providerId === "openrouter") {
		headers["HTTP-Referer"] = "https://github.com/indoctrinatedrecluse/Longwang";
		headers["X-Title"] = "Longwang IDE";
	}

	const compatible = createOpenAICompatible({
		name: providerId,
		baseURL: baseUrl,
		apiKey: apiKey || "ollama",
		headers: Object.keys(headers).length > 0 ? headers : undefined,
	});
	return { model: compatible.chatModel(modelId), modelId, providerMeta: meta, baseUrl };
}
