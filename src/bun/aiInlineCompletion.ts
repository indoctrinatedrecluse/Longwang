import { generateText } from "ai";
import type { AiProviderId } from "../shared/aiTypes";
import { resolveLanguageModel } from "./aiProviderRegistry";
import type { SqliteStore } from "./sqliteStore";

export interface InlineCompletionParams {
	providerId: AiProviderId;
	modelId?: string;
	filePath: string;
	languageId: string;
	prefix: string;
	suffix: string;
}

export interface InlineCompletionResult {
	ok: boolean;
	suggestion: string;
	modelId?: string;
	error?: string;
}

export function buildInlineCompletionPrompt(params: {
	filePath: string;
	languageId: string;
	prefix: string;
	suffix: string;
}): { system: string; prompt: string } {
	const prefixTail =
		params.prefix.length > 2400 ? params.prefix.slice(-2400) : params.prefix;
	const suffixHead =
		params.suffix.length > 800 ? params.suffix.slice(0, 800) : params.suffix;
	const fileName = params.filePath.split(/[/\\]/).pop() ?? params.filePath;

	return {
		system: [
			"You are a fast fill-in-the-middle code completion engine.",
			"Output ONLY the exact code snippet that replaces <CURSOR> so <PREFIX><OUTPUT><SUFFIX> compiles cleanly.",
			"Never wrap your answer in markdown backticks, never add explanations, never repeat the prefix tail, and keep completions concise (1-6 lines max).",
		].join(" "),
		prompt: [
			`File: ${fileName} (${params.languageId})`,
			"<PREFIX>",
			prefixTail,
			"</PREFIX>",
			"<SUFFIX>",
			suffixHead,
			"</SUFFIX>",
			"Completion at <CURSOR>:",
		].join("\n"),
	};
}

export function cleanInlineCompletionText(
	raw: string,
	prefix: string,
	suffix: string,
): string {
	let text = raw.replace(/\r\n/g, "\n");
	// Strip markdown fenced code blocks if model wrapped it anyway
	const fenceMatch = /^```[a-zA-Z0-9_+-]*\n([\s\S]*?)\n?```$/.exec(text.trim());
	if (fenceMatch) {
		text = fenceMatch[1];
	} else {
		text = text.replace(/^```[a-zA-Z0-9_+-]*\n?/, "").replace(/\n?```$/, "");
	}

	// Remove accidental echo of current line's prefix before cursor
	const lastNl = prefix.lastIndexOf("\n");
	const currentLinePrefix = lastNl >= 0 ? prefix.slice(lastNl + 1) : prefix;
	if (
		currentLinePrefix.trim().length >= 3 &&
		text.startsWith(currentLinePrefix)
	) {
		text = text.slice(currentLinePrefix.length);
	}

	// Trim leading empty lines if suffix already sits on same line
	const trimmed = text.replace(/\s+$/g, "");
	if (!trimmed) return "";

	// Avoid duplicating immediate non-empty suffix tokens
	const nextLineHead = suffix.split("\n")[0]?.trim();
	if (nextLineHead && nextLineHead.length >= 2 && trimmed.endsWith(nextLineHead)) {
		const cut = trimmed.slice(0, trimmed.length - nextLineHead.length);
		return cut.replace(/\s+$/g, "");
	}

	// Cap runaway completions to at most 8 lines
	const lines = trimmed.split("\n");
	if (lines.length > 8) {
		return lines.slice(0, 8).join("\n");
	}
	return trimmed;
}

export async function generateInlineCompletion(
	store: SqliteStore,
	params: InlineCompletionParams,
): Promise<InlineCompletionResult> {
	const ac = new AbortController();
	const timer = setTimeout(() => ac.abort(), 6500);
	try {
		const { model, modelId } = resolveLanguageModel(
			store,
			params.providerId,
			params.modelId,
		);
		const { system, prompt } = buildInlineCompletionPrompt(params);
		const result = await generateText({
			model,
			system,
			prompt,
			maxOutputTokens: 120,
			temperature: 0.15,
			abortSignal: ac.signal,
		});
		const suggestion = cleanInlineCompletionText(
			result.text ?? "",
			params.prefix,
			params.suffix,
		);
		return { ok: true, suggestion, modelId };
	} catch (err) {
		return {
			ok: false,
			suggestion: "",
			error: err instanceof Error ? err.message : String(err),
		};
	} finally {
		clearTimeout(timer);
	}
}
