#define LONGWANG_CORE_EXPORTS
#include "longwang_core.h"

#include "conpty_terminal.hpp"
#include "cpp_outline.hpp"
#include "json_util.hpp"
#include "piece_table.hpp"
#include "workspace_search.hpp"
#include "wren_engine.hpp"

#ifdef _WIN32
  #define WIN32_LEAN_AND_MEAN
  #define NOMINMAX
  #include <windows.h>
  #include <dpapi.h>
  #include <wincrypt.h>
#endif

#include <format>
#include <string>
#include <string_view>
#include <vector>

using lw::ConPtyTerminal;
using lw::PieceTable;
using lw::alloc_cstr;
using lw::json_quote;

#ifdef _WIN32
static std::wstring utf8_to_wide(const char* s) {
    if (!s || !*s) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, s, -1, nullptr, 0);
    if (n <= 1) return L"";
    std::wstring w(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s, -1, w.data(), n);
    while (!w.empty() && w.back() == L'\0') w.pop_back();
    return w;
}

static std::string wide_to_utf8(std::wstring_view w) {
    if (w.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
    if (n <= 0) return "";
    std::string out(static_cast<size_t>(n), '\0');
    WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), out.data(), n, nullptr, nullptr);
    return out;
}
#endif

extern "C" {

void lw_free_string(const char* ptr) {
    delete[] ptr;
}

const char* lw_version(void) {
    return "longwang_core/0.5.1 (C++23 + PieceTable + Wren 0.4.0 + ConPTY + DPAPI + Registry)";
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

// ---------------------------------------------------------------------------
// DPAPI Credential Vault
// ---------------------------------------------------------------------------

const char* lw_dpapi_protect(const char* plaintext_utf8, size_t len) {
    if (!plaintext_utf8 || len == 0) return alloc_cstr("");
#ifdef _WIN32
    DATA_BLOB in_blob{};
    in_blob.pbData = reinterpret_cast<BYTE*>(const_cast<char*>(plaintext_utf8));
    in_blob.cbData = static_cast<DWORD>(len);

    DATA_BLOB out_blob{};
    if (!CryptProtectData(&in_blob, L"LongwangAIVault", nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out_blob)) {
        return alloc_cstr("");
    }

    DWORD b64_len = 0;
    CryptBinaryToStringA(out_blob.pbData, out_blob.cbData, CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF, nullptr, &b64_len);
    std::string b64(b64_len, '\0');
    if (b64_len > 0) {
        CryptBinaryToStringA(out_blob.pbData, out_blob.cbData, CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF, b64.data(), &b64_len);
        while (!b64.empty() && b64.back() == '\0') b64.pop_back();
    }
    LocalFree(out_blob.pbData);
    return alloc_cstr("dpapi:" + b64);
#else
    return alloc_cstr(std::string(plaintext_utf8, len));
#endif
}

const char* lw_dpapi_unprotect(const char* base64_cipher_utf8) {
    if (!base64_cipher_utf8) return alloc_cstr("");
    std::string_view sv(base64_cipher_utf8);
    if (sv.empty()) return alloc_cstr("");
    if (sv.starts_with("dpapi:")) {
        sv.remove_prefix(6);
    } else {
        return alloc_cstr(sv);
    }
#ifdef _WIN32
    DWORD bin_len = 0;
    if (!CryptStringToBinaryA(sv.data(), static_cast<DWORD>(sv.size()), CRYPT_STRING_BASE64, nullptr, &bin_len, nullptr, nullptr) || bin_len == 0) {
        return alloc_cstr("");
    }
    std::vector<BYTE> bin(bin_len);
    if (!CryptStringToBinaryA(sv.data(), static_cast<DWORD>(sv.size()), CRYPT_STRING_BASE64, bin.data(), &bin_len, nullptr, nullptr)) {
        return alloc_cstr("");
    }

    DATA_BLOB in_blob{};
    in_blob.pbData = bin.data();
    in_blob.cbData = bin_len;

    DATA_BLOB out_blob{};
    if (!CryptUnprotectData(&in_blob, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out_blob)) {
        return alloc_cstr("");
    }
    std::string plain(reinterpret_cast<const char*>(out_blob.pbData), out_blob.cbData);
    SecureZeroMemory(out_blob.pbData, out_blob.cbData);
    LocalFree(out_blob.pbData);
    return alloc_cstr(plain);
#else
    return alloc_cstr(sv);
#endif
}

// ---------------------------------------------------------------------------
// Win32 Registry & Machine GUID Helpers
// ---------------------------------------------------------------------------

const char* lw_reg_get_string(const char* subkey_utf8, const char* value_name_utf8) {
#ifdef _WIN32
    if (!subkey_utf8 || !value_name_utf8) return alloc_cstr("");
    std::wstring subkey = utf8_to_wide(subkey_utf8);
    std::wstring valname = utf8_to_wide(value_name_utf8);
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, subkey.c_str(), 0, KEY_READ, &hKey) != ERROR_SUCCESS) {
        return alloc_cstr("");
    }
    DWORD type = 0;
    DWORD bytes = 0;
    LSTATUS st = RegQueryValueExW(hKey, valname.c_str(), nullptr, &type, nullptr, &bytes);
    if (st != ERROR_SUCCESS || (type != REG_SZ && type != REG_EXPAND_SZ) || bytes < sizeof(wchar_t)) {
        RegCloseKey(hKey);
        return alloc_cstr("");
    }
    std::wstring buf((bytes / sizeof(wchar_t)) + 1, L'\0');
    st = RegQueryValueExW(hKey, valname.c_str(), nullptr, &type, reinterpret_cast<LPBYTE>(buf.data()), &bytes);
    RegCloseKey(hKey);
    if (st != ERROR_SUCCESS) return alloc_cstr("");
    size_t len = wcsnlen(buf.data(), buf.size());
    return alloc_cstr(wide_to_utf8(std::wstring_view(buf.data(), len)));
#else
    (void)subkey_utf8;
    (void)value_name_utf8;
    return alloc_cstr("");
#endif
}

int lw_reg_set_string(const char* subkey_utf8, const char* value_name_utf8, const char* value_utf8) {
#ifdef _WIN32
    if (!subkey_utf8 || !value_name_utf8 || !value_utf8) return -1;
    std::wstring subkey = utf8_to_wide(subkey_utf8);
    std::wstring valname = utf8_to_wide(value_name_utf8);
    std::wstring value = utf8_to_wide(value_utf8);
    HKEY hKey = nullptr;
    if (RegCreateKeyExW(HKEY_CURRENT_USER, subkey.c_str(), 0, nullptr, 0, KEY_WRITE, nullptr, &hKey, nullptr) != ERROR_SUCCESS) {
        return -1;
    }
    const DWORD byte_len = static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t));
    LSTATUS st = RegSetValueExW(hKey, valname.c_str(), 0, REG_SZ, reinterpret_cast<const BYTE*>(value.c_str()), byte_len);
    RegCloseKey(hKey);
    return st == ERROR_SUCCESS ? 0 : -1;
#else
    (void)subkey_utf8;
    (void)value_name_utf8;
    (void)value_utf8;
    return -1;
#endif
}

int lw_reg_delete_value(const char* subkey_utf8, const char* value_name_utf8) {
#ifdef _WIN32
    if (!subkey_utf8 || !value_name_utf8) return -1;
    std::wstring subkey = utf8_to_wide(subkey_utf8);
    std::wstring valname = utf8_to_wide(value_name_utf8);
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, subkey.c_str(), 0, KEY_WRITE, &hKey) != ERROR_SUCCESS) {
        return 0;
    }
    LSTATUS st = RegDeleteValueW(hKey, valname.c_str());
    RegCloseKey(hKey);
    return (st == ERROR_SUCCESS || st == ERROR_FILE_NOT_FOUND) ? 0 : -1;
#else
    (void)subkey_utf8;
    (void)value_name_utf8;
    return -1;
#endif
}

const char* lw_get_machine_guid(void) {
#ifdef _WIN32
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            L"SOFTWARE\\Microsoft\\Cryptography",
            0,
            KEY_READ | KEY_WOW64_64KEY,
            &hKey
        ) != ERROR_SUCCESS) {
        return alloc_cstr("");
    }
    wchar_t buf[256]{};
    DWORD bytes = sizeof(buf);
    DWORD type = 0;
    LSTATUS st = RegQueryValueExW(hKey, L"MachineGuid", nullptr, &type, reinterpret_cast<LPBYTE>(buf), &bytes);
    RegCloseKey(hKey);
    if (st != ERROR_SUCCESS || (type != REG_SZ && type != REG_EXPAND_SZ)) {
        return alloc_cstr("");
    }
    size_t len = wcsnlen(buf, 256);
    return alloc_cstr(wide_to_utf8(std::wstring_view(buf, len)));
#else
    return alloc_cstr("");
#endif
}

} // extern "C"
