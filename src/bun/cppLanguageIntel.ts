import type { LspCompletionItem } from "../shared/rpcSchema";
import { getCppOutline, listWorkspaceFiles } from "./nativeCore";

interface CppStdEntry {
	symbol: string;
	detail: string;
	doc: string;
	insertText?: string;
	kind?: number;
}

const CPP23_STD_CATALOG: CppStdEntry[] = [
	{ symbol: "std::string", detail: "<string>", doc: "Owning heap-allocated UTF-8/byte string (`std::basic_string<char>`)." },
	{ symbol: "std::string_view", detail: "<string_view>", doc: "Non-owning contiguous read-only view over a character sequence (C++17)." },
	{ symbol: "std::vector", detail: "<vector>", doc: "Contiguous dynamic array container (`std::vector<T>`).", insertText: "std::vector<>" },
	{ symbol: "std::span", detail: "<span>", doc: "Non-owning contiguous view over an array or container slice (`std::span<T>`)." },
	{ symbol: "std::expected", detail: "<expected>", doc: "C++23 discriminated union holding either an expected value `T` or error `E` (`std::expected<T, E>`)." },
	{ symbol: "std::unexpected", detail: "<expected>", doc: "C++23 error wrapper returned from functions returning `std::expected<T, E>`." },
	{ symbol: "std::optional", detail: "<optional>", doc: "Nullable value wrapper (`std::optional<T>`)." },
	{ symbol: "std::variant", detail: "<variant>", doc: "Type-safe tagged union (`std::variant<Ts...>`)." },
	{ symbol: "std::unique_ptr", detail: "<memory>", doc: "Exclusive-ownership smart pointer (`std::make_unique<T>(...)`)." },
	{ symbol: "std::shared_ptr", detail: "<memory>", doc: "Reference-counted shared smart pointer (`std::make_shared<T>(...)`)." },
	{ symbol: "std::make_unique", detail: "<memory>", doc: "Constructs an object of type `T` wrapped in `std::unique_ptr<T>`." },
	{ symbol: "std::make_shared", detail: "<memory>", doc: "Constructs an object of type `T` wrapped in `std::shared_ptr<T>`." },
	{ symbol: "std::jthread", detail: "<thread>", doc: "C++20 joining thread with cooperative `std::stop_token` cancellation." },
	{ symbol: "std::stop_token", detail: "<stop_token>", doc: "Cooperative cancellation token paired with `std::jthread`." },
	{ symbol: "std::mutex", detail: "<mutex>", doc: "Mutual exclusion primitive for thread synchronization." },
	{ symbol: "std::lock_guard", detail: "<mutex>", doc: "RAII scoped mutex lock guard." },
	{ symbol: "std::unordered_map", detail: "<unordered_map>", doc: "Hash-table associative map (`std::unordered_map<K, V>`)." },
	{ symbol: "std::unordered_set", detail: "<unordered_set>", doc: "Hash-table unique key set (`std::unordered_set<T>`)." },
	{ symbol: "std::format", detail: "<format>", doc: "Type-safe Python-style string formatting (`std::format(\"{}\", x)`)." },
	{ symbol: "std::println", detail: "<print>", doc: "C++23 formatted output with newline (`std::println(\"{}\", x)`)." },
	{ symbol: "std::print", detail: "<print>", doc: "C++23 formatted output without trailing newline." },
	{ symbol: "std::ranges::sort", detail: "<algorithm>", doc: "Constrained C++20/23 range sorting algorithm." },
	{ symbol: "std::views::filter", detail: "<ranges>", doc: "Lazy range adaptor filtering elements by predicate." },
	{ symbol: "std::views::transform", detail: "<ranges>", doc: "Lazy range adaptor mapping each element." },
	{ symbol: "std::filesystem::path", detail: "<filesystem>", doc: "Cross-platform filesystem path representation (`std::filesystem`)." },
	{ symbol: "constexpr", detail: "C++ keyword", doc: "Evaluated at compile time when invoked in a constant expression context." },
	{ symbol: "consteval", detail: "C++20 keyword", doc: "Immediate function guaranteed to evaluate strictly at compile time." },
	{ symbol: "concept", detail: "C++20 keyword", doc: "Named compile-time constraint predicate on template parameters." },
	{ symbol: "requires", detail: "C++20 keyword", doc: "Constraint clause or requires-expression checking valid operations on types." },
	{ symbol: "noexcept", detail: "C++ keyword", doc: "Specifies that a function cannot throw exceptions (enables move optimizations)." },
	{ symbol: "[[nodiscard]]", detail: "C++17 attribute", doc: "Emits a compiler warning if the caller ignores the return value." },
];

const STD_HEADERS = [
	"algorithm", "array", "atomic", "cassert", "chrono", "cmath", "concepts",
	"cstddef", "cstdint", "cstring", "expected", "filesystem", "format",
	"fstream", "functional", "iostream", "map", "memory", "mutex", "optional",
	"print", "ranges", "regex", "set", "span", "sstream", "stop_token",
	"string", "string_view", "thread", "tuple", "type_traits",
	"unordered_map", "unordered_set", "utility", "variant", "vector",
];

export function getCppCompletions(
	sourceText: string,
	lineIdx: number,
	character: number,
	workspaceRoot?: string,
): LspCompletionItem[] {
	const lines = sourceText.split(/\r?\n/);
	const lineText = lines[lineIdx] ?? "";
	const beforeCursor = lineText.slice(0, character);

	// 1. #include <...> or #include "..."
	const incMatch = /^\s*#\s*include\s*([<"])([^>"]*)$/.exec(beforeCursor);
	if (incMatch) {
		const isSys = incMatch[1] === "<";
		const prefix = incMatch[2].toLowerCase();
		if (isSys) {
			return STD_HEADERS.filter((h) => h.startsWith(prefix)).map((h) => ({
				label: h,
				detail: "C++ Standard Header",
				insertText: `${h}>`,
			}));
		}
		if (workspaceRoot) {
			return listWorkspaceFiles(workspaceRoot, 1000)
				.filter((f) => /\.(h|hh|hpp|hxx)$/i.test(f))
				.filter((f) => !prefix || f.toLowerCase().includes(prefix))
				.slice(0, 30)
				.map((f) => ({
					label: f,
					detail: "Workspace Header",
					insertText: `${f}"`,
				}));
		}
	}

	// 2. Symbols from current buffer via C++23 native outline + C++23 STL catalog
	const outline = getCppOutline(sourceText);
	const wordMatch = /[\w:~]+$/.exec(beforeCursor);
	const needle = (wordMatch?.[0] ?? "").toLowerCase();

	const localItems: LspCompletionItem[] = outline.symbols
		.filter((s) => !needle || s.name.toLowerCase().includes(needle))
		.map((s) => ({
			label: s.name,
			detail: `${s.kind} (line ${s.line})`,
		}));

	const stdItems: LspCompletionItem[] = CPP23_STD_CATALOG.filter(
		(e) => !needle || e.symbol.toLowerCase().includes(needle),
	).map((e) => ({
		label: e.symbol,
		detail: e.detail,
		insertText: e.insertText,
	}));

	const seen = new Set<string>();
	const merged: LspCompletionItem[] = [];
	for (const item of [...localItems, ...stdItems]) {
		if (!seen.has(item.label)) {
			seen.add(item.label);
			merged.push(item);
		}
	}
	return merged.slice(0, 50);
}

export function getCppHoverMarkdown(
	sourceText: string,
	lineIdx: number,
	character: number,
): string | null {
	const lines = sourceText.split(/\r?\n/);
	const lineText = lines[lineIdx] ?? "";
	if (!lineText) return null;

	// Extract token around cursor (including std:: prefix and [[nodiscard]])
	let start = Math.min(character, lineText.length);
	let end = start;
	const isTokenChar = (ch: string) => /[A-Za-z0-9_:~]/.test(ch);
	while (start > 0 && isTokenChar(lineText[start - 1])) start--;
	while (end < lineText.length && isTokenChar(lineText[end])) end++;
	const token = lineText.slice(start, end);
	if (!token) return null;

	const stdHit = CPP23_STD_CATALOG.find(
		(e) =>
			e.symbol === token ||
			e.symbol === `std::${token}` ||
			e.symbol.endsWith(`::${token}`),
	);
	if (stdHit) {
		return `${stdHit.symbol}  (${stdHit.detail})\n${stdHit.doc}`;
	}

	const outline = getCppOutline(sourceText);
	const symHit = outline.symbols.find(
		(s) => s.name === token || s.name.endsWith(`::${token}`),
	);
	if (symHit) {
		return `${symHit.kind} ${symHit.name} (line ${symHit.line})\n${symHit.detail}`;
	}

	return null;
}
