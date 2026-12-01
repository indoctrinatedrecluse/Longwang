#pragma once

#include <cstring>
#include <format>
#include <string>
#include <string_view>

namespace lw {

/// Allocates a null-terminated UTF-8 string copy for FFI transfer (freed by lw_free_string).
inline const char* alloc_cstr(std::string_view sv) {
    char* buf = new char[sv.size() + 1];
    if (!sv.empty()) {
        std::memcpy(buf, sv.data(), sv.size());
    }
    buf[sv.size()] = '\0';
    return buf;
}

/// Escapes a UTF-8 string_view into a valid JSON string literal (including surrounding quotes).
inline std::string json_quote(std::string_view sv) {
    std::string out;
    out.reserve(sv.size() + 8);
    out.push_back('"');
    for (unsigned char c : sv) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    out += std::format("\\u{:04x}", static_cast<unsigned int>(c));
                } else {
                    out.push_back(static_cast<char>(c));
                }
                break;
        }
    }
    out.push_back('"');
    return out;
}

} // namespace lw
