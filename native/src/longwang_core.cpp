#define LONGWANG_CORE_EXPORTS
#include "longwang_core.h"

#include "conpty_terminal.hpp"
#include "cpp_outline.hpp"
#include "json_util.hpp"
#include "piece_table.hpp"
#include "workspace_search.hpp"
#include "wren_engine.hpp"

#include <format>
#include <string>
#include <string_view>

using lw::ConPtyTerminal;
using lw::PieceTable;
using lw::alloc_cstr;
using lw::json_quote;

extern "C" {

void lw_free_string(const char* ptr) {
    delete[] ptr;
}

const char* lw_version(void) {
    return "longwang_core/0.1.0 (C++23 + PieceTable + Wren 0.4.0 + ConPTY)";
}

// ---------------------------------------------------------------------------
// Piece Table
// ---------------------------------------------------------------------------

void* lw_pt_create(const char* initial_utf8, size_t len) {
    std::string_view sv = (initial_utf8 && len > 0) ? std::string_view(initial_utf8, len) : std::string_view{};
    return new PieceTable(sv);
}

void* lw_pt_create_from_file(const char* path_utf8) {
    if (!path_utf8) return nullptr;
    auto* pt = new PieceTable();
    if (!PieceTable::load_from_file(path_utf8, *pt)) {
        delete pt;
        return nullptr;
    }
    return pt;
}

void lw_pt_destroy(void* handle) {
    delete static_cast<PieceTable*>(handle);
}

int lw_pt_insert(void* handle, size_t pos, const char* utf8, size_t len) {
    if (!handle) return -1;
    std::string_view sv = (utf8 && len > 0) ? std::string_view(utf8, len) : std::string_view{};
    return static_cast<PieceTable*>(handle)->insert(pos, sv) ? 0 : -1;
}

int lw_pt_erase(void* handle, size_t pos, size_t len) {
    if (!handle) return -1;
    return static_cast<PieceTable*>(handle)->erase(pos, len) ? 0 : -1;
}

size_t lw_pt_length(void* handle) {
    if (!handle) return 0;
    return static_cast<PieceTable*>(handle)->length();
}

size_t lw_pt_line_count(void* handle) {
    if (!handle) return 0;
    return static_cast<PieceTable*>(handle)->line_count();
}

const char* lw_pt_get_text(void* handle, size_t start, size_t len) {
    if (!handle) return alloc_cstr("");
    return alloc_cstr(static_cast<PieceTable*>(handle)->get_text(start, len));
}

const char* lw_pt_get_line(void* handle, size_t line_idx) {
    if (!handle) return alloc_cstr("");
    return alloc_cstr(static_cast<PieceTable*>(handle)->get_line(line_idx));
}

const char* lw_pt_stats_json(void* handle) {
    if (!handle) return alloc_cstr("{}");
    const auto s = static_cast<PieceTable*>(handle)->stats();
    const std::string json = std::format(
        "{{\"length\":{},\"lines\":{},\"pieces\":{},\"originalBytes\":{},\"addBytes\":{}}}",
        s.total_length,
        s.line_count,
        s.piece_count,
        s.original_bytes,
        s.add_bytes
    );
    return alloc_cstr(json);
}

int lw_pt_save_file(void* handle, const char* path_utf8) {
    if (!handle || !path_utf8) return -1;
    return static_cast<PieceTable*>(handle)->save_to_file(path_utf8) ? 0 : -1;
}

// ---------------------------------------------------------------------------
// Wren Scripting Engine
// ---------------------------------------------------------------------------

const char* lw_wren_eval(const char* script_utf8, const char* buffer_text_utf8) {
    const std::string_view script = script_utf8 ? std::string_view(script_utf8) : std::string_view{};
    const std::string_view buffer = buffer_text_utf8 ? std::string_view(buffer_text_utf8) : std::string_view{};

    const auto res = lw::eval_wren_script(script, buffer);

    std::string out = "{";
    out += std::string("\"ok\":") + (res.ok ? "true" : "false");
    out += ",\"output\":" + json_quote(res.output);
    out += std::string(",\"hasTransform\":") + (res.has_transform ? "true" : "false");
    out += ",\"transformedText\":" + json_quote(res.transformed_text);
    out += ",\"error\":" + json_quote(res.error);
    out += "}";
    return alloc_cstr(out);
}

// ---------------------------------------------------------------------------
// Workspace Indexer & Search
// ---------------------------------------------------------------------------

const char* lw_list_workspace_files(const char* root_path_utf8, size_t max_files) {
    if (!root_path_utf8) return alloc_cstr("[]");
    return alloc_cstr(lw::list_workspace_files_json(root_path_utf8, max_files));
}

const char* lw_search_workspace(
    const char* root_path_utf8,
    const char* query_utf8,
    int case_sensitive,
    int use_regex,
    size_t max_results
) {
    if (!root_path_utf8 || !query_utf8) {
        return alloc_cstr(R"({"filesScanned":0,"matchesTotal":0,"elapsedMs":0,"matches":[]})");
    }
    return alloc_cstr(lw::search_workspace_json(
        root_path_utf8,
        query_utf8,
        case_sensitive != 0,
        use_regex != 0,
        max_results ? max_results : 500
    ));
}

const char* lw_cpp_outline(const char* source_utf8, size_t len) {
    const std::string_view sv = (source_utf8 && len > 0)
        ? std::string_view(source_utf8, len)
        : std::string_view{};
    return alloc_cstr(lw::cpp_outline_json(sv));
}

// ---------------------------------------------------------------------------
// ConPTY Terminal
// ---------------------------------------------------------------------------

void* lw_pty_spawn(const char* cwd_utf8, const char* shell_cmd_utf8, uint16_t cols, uint16_t rows) {
    auto* pty = new ConPtyTerminal();
    const std::string_view cwd = cwd_utf8 ? std::string_view(cwd_utf8) : std::string_view{};
    const std::string_view cmd = shell_cmd_utf8 ? std::string_view(shell_cmd_utf8) : std::string_view{};
    if (!pty->spawn(cwd, cmd, cols, rows)) {
        delete pty;
        return nullptr;
    }
    return pty;
}

int lw_pty_write(void* handle, const char* data_utf8, size_t len) {
    if (!handle || !data_utf8) return -1;
    return static_cast<ConPtyTerminal*>(handle)->write(std::string_view(data_utf8, len)) ? 0 : -1;
}

const char* lw_pty_read(void* handle) {
    if (!handle) return alloc_cstr("");
    return alloc_cstr(static_cast<ConPtyTerminal*>(handle)->drain_output());
}

int lw_pty_resize(void* handle, uint16_t cols, uint16_t rows) {
    if (!handle) return -1;
    return static_cast<ConPtyTerminal*>(handle)->resize(cols, rows) ? 0 : -1;
}

int lw_pty_is_alive(void* handle) {
    if (!handle) return 0;
    return static_cast<ConPtyTerminal*>(handle)->is_alive() ? 1 : 0;
}

void lw_pty_destroy(void* handle) {
    delete static_cast<ConPtyTerminal*>(handle);
}

} // extern "C"
