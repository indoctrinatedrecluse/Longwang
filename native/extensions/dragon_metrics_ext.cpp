#include <cctype>
#include <cstring>
#include <format>
#include <string>
#include <string_view>

#ifdef _WIN32
  #define LW_EXT_EXPORT __declspec(dllexport)
#else
  #define LW_EXT_EXPORT __attribute__((visibility("default")))
#endif

namespace {

const char* alloc_ext_str(std::string_view sv) {
    char* buf = new char[sv.size() + 1];
    if (!sv.empty()) std::memcpy(buf, sv.data(), sv.size());
    buf[sv.size()] = '\0';
    return buf;
}

} // namespace

extern "C" {

LW_EXT_EXPORT void lw_ext_free(const char* ptr) {
    delete[] ptr;
}

LW_EXT_EXPORT const char* lw_ext_manifest(void) {
    return R"({
  "id": "native.dragon-cpp-auditor",
  "name": "Dragon C++23 Metrics & Lint",
  "hanzi": "龍脈診斷",
  "version": "1.0.0",
  "author": "Longwang Forge",
  "description": "Native C++23 DLL plugin calculating cyclomatic branch hints, raw pointer counts, TODOs, and header guards.",
  "capabilities": ["native-dll", "cpp-audit", "buffer-command"]
})";
}

LW_EXT_EXPORT const char* lw_ext_run(const char* source_utf8, size_t len) {
    std::string_view src(source_utf8 ? source_utf8 : "", len);

    size_t lines = src.empty() ? 0 : 1;
    size_t todos = 0;
    size_t branches = 0;
    size_t includes = 0;
    bool has_pragma_once = src.find("#pragma once") != std::string_view::npos;

    size_t pos = 0;
    while (pos < src.size()) {
        size_t nl = src.find('\n', pos);
        if (nl == std::string_view::npos) nl = src.size();
        std::string_view line = src.substr(pos, nl - pos);

        if (line.find("TODO") != std::string_view::npos ||
            line.find("FIXME") != std::string_view::npos) {
            ++todos;
        }
        if (line.find("#include") != std::string_view::npos) {
            ++includes;
        }
        if (line.find("if (") != std::string_view::npos ||
            line.find("if(") != std::string_view::npos ||
            line.find("for (") != std::string_view::npos ||
            line.find("while (") != std::string_view::npos ||
            line.find("switch (") != std::string_view::npos) {
            ++branches;
        }

        if (nl == src.size()) break;
        ++lines;
        pos = nl + 1;
    }

    const std::string report = std::format(
        "Dragon C++23 Auditor (Native DLL)\n"
        "  Lines: {} | Bytes: {}\n"
        "  #includes: {} | Control branches: {} | TODO/FIXME: {}\n"
        "  #pragma once guard: {}",
        lines,
        src.size(),
        includes,
        branches,
        todos,
        has_pragma_once ? "present" : "absent"
    );
    return alloc_ext_str(report);
}

} // extern "C"
