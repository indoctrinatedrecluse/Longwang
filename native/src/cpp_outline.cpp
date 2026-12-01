#include "cpp_outline.hpp"
#include "json_util.hpp"

#include <algorithm>
#include <cctype>
#include <sstream>
#include <string>
#include <vector>

namespace lw {

namespace {

struct IncludeItem {
    std::string header;
    bool system;
    size_t line;
};

struct SymbolItem {
    std::string kind;
    std::string name;
    size_t line;
    std::string detail;
};

bool is_ident_char(unsigned char c) {
    return std::isalnum(c) != 0 || c == '_' || c == ':' || c == '~';
}

bool is_ident_start(unsigned char c) {
    return std::isalpha(c) != 0 || c == '_' || c == '~';
}

std::string trim_sv(std::string_view sv) {
    size_t a = 0;
    while (a < sv.size() && std::isspace(static_cast<unsigned char>(sv[a]))) ++a;
    size_t b = sv.size();
    while (b > a && std::isspace(static_cast<unsigned char>(sv[b - 1]))) --b;
    return std::string(sv.substr(a, b - a));
}

std::string strip_comments_preserving_lines(std::string_view src) {
    std::string out;
    out.reserve(src.size());
    bool in_line_comment = false;
    bool in_block_comment = false;
    bool in_string = false;
    bool in_char = false;

    for (size_t i = 0; i < src.size(); ++i) {
        const char c = src[i];
        const char next = (i + 1 < src.size()) ? src[i + 1] : '\0';

        if (in_line_comment) {
            if (c == '\n') {
                in_line_comment = false;
                out.push_back('\n');
            } else {
                out.push_back(' ');
            }
            continue;
        }
        if (in_block_comment) {
            if (c == '*' && next == '/') {
                in_block_comment = false;
                out.push_back(' ');
                out.push_back(' ');
                ++i;
            } else {
                out.push_back(c == '\n' ? '\n' : ' ');
            }
            continue;
        }
        if (in_string) {
            out.push_back(c == '\n' ? '\n' : ' ');
            if (c == '\\' && i + 1 < src.size()) {
                out.push_back(' ');
                ++i;
            } else if (c == '"') {
                in_string = false;
            }
            continue;
        }
        if (in_char) {
            out.push_back(c == '\n' ? '\n' : ' ');
            if (c == '\\' && i + 1 < src.size()) {
                out.push_back(' ');
                ++i;
            } else if (c == '\'') {
                in_char = false;
            }
            continue;
        }

        if (c == '/' && next == '/') {
            in_line_comment = true;
            out.push_back(' ');
            out.push_back(' ');
            ++i;
        } else if (c == '/' && next == '*') {
            in_block_comment = true;
            out.push_back(' ');
            out.push_back(' ');
            ++i;
        } else if (c == '"') {
            in_string = true;
            out.push_back('"');
        } else if (c == '\'') {
            in_char = true;
            out.push_back('\'');
        } else {
            out.push_back(c);
        }
    }
    return out;
}

bool is_control_keyword(std::string_view name) {
    return name == "if" || name == "for" || name == "while" || name == "switch" ||
        name == "catch" || name == "return" || name == "sizeof" || name == "alignof" ||
        name == "decltype" || name == "static_assert" || name == "requires" ||
        name == "co_return" || name == "co_yield" || name == "co_await" ||
        name == "else" || name == "do";
}

bool try_parse_include(std::string_view line, IncludeItem& out, size_t line_no) {
    std::string trimmed = trim_sv(line);
    if (!trimmed.starts_with('#')) return false;
    trimmed = trim_sv(std::string_view(trimmed).substr(1));
    if (!trimmed.starts_with("include")) return false;
    trimmed = trim_sv(std::string_view(trimmed).substr(7));
    if (trimmed.size() < 3) return false;
    if (trimmed.front() == '<') {
        const size_t close = trimmed.find('>', 1);
        if (close != std::string::npos) {
            out = IncludeItem{ trimmed.substr(1, close - 1), true, line_no };
            return true;
        }
    } else if (trimmed.front() == '"') {
        const size_t close = trimmed.find('"', 1);
        if (close != std::string::npos) {
            out = IncludeItem{ trimmed.substr(1, close - 1), false, line_no };
            return true;
        }
    }
    return false;
}

bool try_parse_macro(std::string_view line, std::string& name) {
    std::string trimmed = trim_sv(line);
    if (!trimmed.starts_with('#')) return false;
    trimmed = trim_sv(std::string_view(trimmed).substr(1));
    if (!trimmed.starts_with("define")) return false;
    trimmed = trim_sv(std::string_view(trimmed).substr(6));
    if (trimmed.empty() || !is_ident_start(static_cast<unsigned char>(trimmed.front()))) return false;
    size_t end = 0;
    while (end < trimmed.size() && (std::isalnum(static_cast<unsigned char>(trimmed[end])) || trimmed[end] == '_')) {
        ++end;
    }
    name = trimmed.substr(0, end);
    return !name.empty();
}

bool try_parse_keyword_decl(std::string_view trimmed, std::string_view kw, std::string& out_name) {
    if (!trimmed.starts_with(kw)) return false;
    if (trimmed.size() <= kw.size() || !std::isspace(static_cast<unsigned char>(trimmed[kw.size()]))) {
        return false;
    }
    std::string rest = trim_sv(trimmed.substr(kw.size()));
    if (rest.empty() || !is_ident_start(static_cast<unsigned char>(rest.front()))) return false;
    size_t end = 0;
    while (end < rest.size() && is_ident_char(static_cast<unsigned char>(rest[end]))) {
        ++end;
    }
    out_name = rest.substr(0, end);
    return !out_name.empty();
}

bool try_parse_function(std::string_view trimmed, std::string& out_name) {
    if (trimmed.empty() || trimmed.front() == '#' || trimmed.starts_with("return ") ||
        trimmed.starts_with("using ") || trimmed.starts_with("typedef ") ||
        trimmed.starts_with("throw ") || trimmed.starts_with("delete ")) {
        return false;
    }

    const size_t lparen = trimmed.find('(');
    if (lparen == std::string_view::npos || lparen == 0) return false;
    const size_t rparen = trimmed.find(')', lparen);
    if (rparen == std::string_view::npos) return false;

    // Exclude calls like obj.foo(...) or ptr->bar(...) or assignments `x = fn(...)`
    const std::string_view prefix = trimmed.substr(0, lparen);
    if (prefix.find('=') != std::string_view::npos ||
        prefix.find('.') != std::string_view::npos ||
        prefix.find("->") != std::string_view::npos) {
        return false;
    }

    // Trailing tokens after ')' must end with '{', '}', ';', or trailing qualifier / '->'
    const std::string suffix = trim_sv(trimmed.substr(rparen + 1));
    if (!suffix.empty()) {
        const bool looks_like_decl_suffix =
            suffix.ends_with('{') || suffix.ends_with(';') || suffix.ends_with('}') ||
            suffix.starts_with("const") || suffix.starts_with("noexcept") ||
            suffix.starts_with("override") || suffix.starts_with("final") ||
            suffix.starts_with("->");
        if (!looks_like_decl_suffix) return false;
    } else {
        // Standalone `foo(bar)` without '{' or return type is likely a macro call; require return type
        // unless it's a qualified `Class::Method(...)`
    }

    // Extract identifier right before '('
    size_t end = prefix.size();
    while (end > 0 && std::isspace(static_cast<unsigned char>(prefix[end - 1]))) --end;
    if (end == 0) return false;

    size_t start = end;
    while (start > 0 && is_ident_char(static_cast<unsigned char>(prefix[start - 1]))) --start;
    if (start == end) return false;

    const std::string_view cand = prefix.substr(start, end - start);
    if (is_control_keyword(cand)) return false;

    // Require either a preceding return type/specifier token or qualified `::` or destructor `~`
    const std::string before_name = trim_sv(prefix.substr(0, start));
    if (before_name.empty() && cand.find("::") == std::string_view::npos && cand.front() != '~') {
        return false;
    }

    out_name = std::string(cand);
    return true;
}

} // namespace

std::string cpp_outline_json(std::string_view source_utf8) {
    std::vector<IncludeItem> includes;
    std::vector<SymbolItem> symbols;

    const std::string sanitized = strip_comments_preserving_lines(source_utf8);

    std::istringstream orig_stream{std::string(source_utf8)};
    std::istringstream clean_stream{sanitized};
    std::string orig_line;
    std::string clean_line;
    size_t line_no = 0;

    while (std::getline(orig_stream, orig_line) && std::getline(clean_stream, clean_line)) {
        ++line_no;
        if (!orig_line.empty() && orig_line.back() == '\r') orig_line.pop_back();
        if (!clean_line.empty() && clean_line.back() == '\r') clean_line.pop_back();

        IncludeItem inc;
        if (try_parse_include(orig_line, inc, line_no)) {
            includes.push_back(std::move(inc));
            continue;
        }

        std::string macro_name;
        if (try_parse_macro(clean_line, macro_name)) {
            symbols.push_back(SymbolItem{ "macro", std::move(macro_name), line_no, "#define" });
            continue;
        }

        const std::string trimmed = trim_sv(clean_line);
        if (trimmed.empty()) continue;

        std::string name;
        if (try_parse_keyword_decl(trimmed, "namespace", name)) {
            symbols.push_back(SymbolItem{ "namespace", std::move(name), line_no, "namespace" });
            continue;
        }
        if (try_parse_keyword_decl(trimmed, "enum class", name) ||
            try_parse_keyword_decl(trimmed, "enum", name)) {
            if (trimmed.find(';') == std::string::npos || trimmed.find('{') != std::string::npos) {
                symbols.push_back(SymbolItem{ "enum", std::move(name), line_no, "enum" });
                continue;
            }
        }
        if (try_parse_keyword_decl(trimmed, "class", name)) {
            if (trimmed.find(';') == std::string::npos || trimmed.find('{') != std::string::npos) {
                symbols.push_back(SymbolItem{ "class", std::move(name), line_no, "class" });
                continue;
            }
        }
        if (try_parse_keyword_decl(trimmed, "struct", name)) {
            if (trimmed.find(';') == std::string::npos || trimmed.find('{') != std::string::npos) {
                symbols.push_back(SymbolItem{ "struct", std::move(name), line_no, "struct" });
                continue;
            }
        }
        if (try_parse_keyword_decl(trimmed, "concept", name)) {
            symbols.push_back(SymbolItem{ "concept", std::move(name), line_no, "concept" });
            continue;
        }

        if (try_parse_function(trimmed, name)) {
            symbols.push_back(SymbolItem{
                "function",
                std::move(name),
                line_no,
                trimmed.substr(0, std::min<size_t>(trimmed.size(), 90)),
            });
        }
    }

    std::string out = "{\"includes\":[";
    for (size_t i = 0; i < includes.size(); ++i) {
        if (i > 0) out.push_back(',');
        out += "{\"header\":" + json_quote(includes[i].header)
            + ",\"system\":" + (includes[i].system ? "true" : "false")
            + ",\"line\":" + std::to_string(includes[i].line) + "}";
    }
    out += "],\"symbols\":[";
    for (size_t i = 0; i < symbols.size(); ++i) {
        if (i > 0) out.push_back(',');
        out += "{\"kind\":" + json_quote(symbols[i].kind)
            + ",\"name\":" + json_quote(symbols[i].name)
            + ",\"line\":" + std::to_string(symbols[i].line)
            + ",\"detail\":" + json_quote(symbols[i].detail) + "}";
    }
    out += "]}";
    return out;
}

} // namespace lw
