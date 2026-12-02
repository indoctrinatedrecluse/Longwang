#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef _WIN32
  #ifdef LONGWANG_CORE_EXPORTS
    #define LW_API __declspec(dllexport)
  #else
    #define LW_API __declspec(dllimport)
  #endif
#else
  #define LW_API __attribute__((visibility("default")))
#endif

#ifdef __cplusplus
extern "C" {
#endif

// Memory management for returned UTF-8 / JSON strings
LW_API void lw_free_string(const char* ptr);
LW_API const char* lw_version(void);

// ---------------------------------------------------------------------------
// Piece Table Native Text Buffer
// ---------------------------------------------------------------------------
LW_API void* lw_pt_create(const char* initial_utf8, size_t len);
LW_API void* lw_pt_create_from_file(const char* path_utf8);
LW_API void lw_pt_destroy(void* handle);

LW_API int lw_pt_insert(void* handle, size_t pos, const char* utf8, size_t len);
LW_API int lw_pt_erase(void* handle, size_t pos, size_t len);
LW_API size_t lw_pt_length(void* handle);
LW_API size_t lw_pt_line_count(void* handle);
LW_API const char* lw_pt_get_text(void* handle, size_t start, size_t len);
LW_API const char* lw_pt_get_line(void* handle, size_t line_idx);
LW_API const char* lw_pt_stats_json(void* handle);
LW_API int lw_pt_save_file(void* handle, const char* path_utf8);

// ---------------------------------------------------------------------------
// Embedded Wren Scripting Engine
// ---------------------------------------------------------------------------
// Evaluates a Wren script with access to `Editor` (current buffer text).
// Returns JSON: { "ok": bool, "output": string, "hasTransform": bool, "transformedText": string, "error": string }
LW_API const char* lw_wren_eval(const char* script_utf8, const char* buffer_text_utf8);

// ---------------------------------------------------------------------------
// Multi-threaded Native Workspace Indexer & Search
// ---------------------------------------------------------------------------
LW_API const char* lw_list_workspace_files(const char* root_path_utf8, size_t max_files);
LW_API const char* lw_search_workspace(
    const char* root_path_utf8,
    const char* query_utf8,
    int case_sensitive,
    int use_regex,
    size_t max_results
);

// ---------------------------------------------------------------------------
// C/C++ IDE Native Outline & Include Graph
// ---------------------------------------------------------------------------
LW_API const char* lw_cpp_outline(const char* source_utf8, size_t len);

// ---------------------------------------------------------------------------
// Windows ConPTY Native Pseudo-Terminal
// ---------------------------------------------------------------------------
LW_API void* lw_pty_spawn(const char* cwd_utf8, const char* shell_cmd_utf8, uint16_t cols, uint16_t rows);
LW_API int lw_pty_write(void* handle, const char* data_utf8, size_t len);
LW_API const char* lw_pty_read(void* handle);
LW_API int lw_pty_resize(void* handle, uint16_t cols, uint16_t rows);
LW_API int lw_pty_is_alive(void* handle);
LW_API void lw_pty_destroy(void* handle);

// ---------------------------------------------------------------------------
// Credential Encryption Vault (Win32 DPAPI + Base64)
// ---------------------------------------------------------------------------
LW_API const char* lw_dpapi_protect(const char* plaintext_utf8, size_t len);
LW_API const char* lw_dpapi_unprotect(const char* base64_cipher_utf8);

// ---------------------------------------------------------------------------
// Win32 Registry & Hardware Fingerprint Helpers (Persistent Across Updates)
// ---------------------------------------------------------------------------
LW_API const char* lw_reg_get_string(const char* subkey_utf8, const char* value_name_utf8);
LW_API int lw_reg_set_string(const char* subkey_utf8, const char* value_name_utf8, const char* value_utf8);
LW_API int lw_reg_delete_value(const char* subkey_utf8, const char* value_name_utf8);
LW_API const char* lw_get_machine_guid(void);

#ifdef __cplusplus
}
#endif
