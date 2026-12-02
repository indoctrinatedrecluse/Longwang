#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <tlhelp32.h>

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <cstring>
#include <cwctype>
#include <filesystem>
#include <fstream>
#include <string>
#include <thread>
#include <unordered_set>
#include <vector>

namespace fs = std::filesystem;

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

constexpr int IDI_APP_ICON = 101;
constexpr wchar_t LONGWANG_APP_VERSION[] = L"0.5.1";
constexpr wchar_t UNINSTALL_REG_KEY[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Longwang";

constexpr int IDC_EDIT_DIR = 1001;
constexpr int IDC_BTN_BROWSE = 1002;
constexpr int IDC_CHK_DESKTOP = 1003;
constexpr int IDC_CHK_STARTMENU = 1004;
constexpr int IDC_CHK_LAUNCH = 1005;
constexpr int IDC_PROGRESS = 1006;
constexpr int IDC_STATUS_LABEL = 1007;
constexpr int IDC_BTN_INSTALL = 1008;
constexpr int IDC_BTN_CANCEL = 1009;
constexpr UINT WM_APP_PROGRESS = WM_APP + 1;
constexpr UINT WM_APP_DONE = WM_APP + 2;

static inline HMENU ctrl_id(int id) {
    return reinterpret_cast<HMENU>(static_cast<UINT_PTR>(id));
}

#pragma pack(push, 1)
struct SfxTrailer {
    char magic[8]; // "LWSFX02\0"
    uint64_t payloadOffset;
    uint64_t payloadSize;
};
#pragma pack(pop)

// Theme colors matching Longwang East Sea Abyss
constexpr COLORREF COL_BG = RGB(7, 16, 23);
constexpr COLORREF COL_PANEL = RGB(12, 24, 34);
constexpr COLORREF COL_BORDER = RGB(45, 212, 191);
constexpr COLORREF COL_TEXT = RGB(226, 241, 238);
constexpr COLORREF COL_MUTED = RGB(124, 160, 155);
constexpr COLORREF COL_GOLD = RGB(245, 158, 11);
constexpr COLORREF COL_JADE = RGB(45, 212, 191);

struct WizardState {
    HWND hwnd = nullptr;
    HWND editDir = nullptr;
    HWND btnBrowse = nullptr;
    HWND chkDesktop = nullptr;
    HWND chkStartMenu = nullptr;
    HWND chkLaunch = nullptr;
    HWND progressBar = nullptr;
    HWND lblStatus = nullptr;
    HWND btnInstall = nullptr;
    HWND btnCancel = nullptr;
    HFONT fontTitle = nullptr;
    HFONT fontSub = nullptr;
    HFONT fontBody = nullptr;
    HBRUSH brushBg = nullptr;
    HBRUSH brushPanel = nullptr;
    HICON iconLarge = nullptr;
    std::wstring selfPath;
    SfxTrailer trailer{};
    std::atomic<bool> installing{false};
    std::atomic<bool> finished{false};
};

static std::wstring get_window_text(HWND h) {
    int len = GetWindowTextLengthW(h);
    std::wstring s(len + 1, L'\0');
    GetWindowTextW(h, s.data(), len + 1);
    s.resize(len);
    return s;
}

static void post_status(HWND hwnd, const wchar_t* text, int percent) {
    auto* copy = new std::wstring(text);
    PostMessageW(hwnd, WM_APP_PROGRESS, static_cast<WPARAM>(percent), reinterpret_cast<LPARAM>(copy));
}

static std::wstring get_system32_tool(const wchar_t* exe_name) {
    wchar_t sys_dir[MAX_PATH]{};
    const UINT n = GetSystemDirectoryW(sys_dir, MAX_PATH);
    if (n > 0 && n < MAX_PATH) {
        return (fs::path(sys_dir) / exe_name).wstring();
    }
    return exe_name;
}

static std::wstring normalize_win_prefix(const std::wstring& raw) {
    std::wstring out;
    out.reserve(raw.size() + 1);
    for (wchar_t ch : raw) {
        out.push_back(ch == L'/' ? L'\\' : static_cast<wchar_t>(std::towlower(ch)));
    }
    while (out.size() > 3 && out.back() == L'\\') {
        out.pop_back();
    }
    if (!out.empty() && out.back() != L'\\') {
        out.push_back(L'\\');
    }
    return out;
}

static std::wstring utf8_to_wide(const std::string& utf8) {
    if (utf8.empty()) return L"";
    const int needed = MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
    if (needed <= 0) {
        std::wstring fallback;
        for (unsigned char c : utf8) fallback.push_back(static_cast<wchar_t>(c));
        return fallback;
    }
    std::wstring wide(static_cast<size_t>(needed), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), wide.data(), needed);
    return wide;
}

static std::wstring escape_ps_single_quoted(const std::wstring& s) {
    std::wstring out;
    out.reserve(s.size() + 8);
    for (wchar_t ch : s) {
        if (ch == L'\'') out += L"''";
        else out.push_back(ch);
    }
    return out;
}

static bool run_wait_hidden(std::wstring cmdline, const std::wstring& cwd, DWORD* out_exit = nullptr, std::string* out_captured = nullptr) {
    SECURITY_ATTRIBUTES sa{};
    sa.nLength = sizeof(sa);
    sa.bInheritHandle = TRUE;

    HANDLE readPipe = nullptr;
    HANDLE writePipe = nullptr;
    if (out_captured) {
        if (CreatePipe(&readPipe, &writePipe, &sa, 0)) {
            SetHandleInformation(readPipe, HANDLE_FLAG_INHERIT, 0);
        } else {
            readPipe = nullptr;
            writePipe = nullptr;
        }
    }

    STARTUPINFOW si{};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
    if (writePipe) {
        si.dwFlags |= STARTF_USESTDHANDLES;
        si.hStdOutput = writePipe;
        si.hStdError = writePipe;
        si.hStdInput = nullptr;
    }

    PROCESS_INFORMATION pi{};
    if (!CreateProcessW(nullptr, cmdline.data(), nullptr, nullptr, writePipe != nullptr, CREATE_NO_WINDOW, nullptr, cwd.empty() ? nullptr : cwd.c_str(), &si, &pi)) {
        if (readPipe) CloseHandle(readPipe);
        if (writePipe) CloseHandle(writePipe);
        return false;
    }

    if (writePipe) {
        CloseHandle(writePipe);
        writePipe = nullptr;
    }

    if (readPipe && out_captured) {
        out_captured->clear();
        char buf[4096];
        DWORD bytesRead = 0;
        while (ReadFile(readPipe, buf, sizeof(buf), &bytesRead, nullptr) && bytesRead > 0) {
            out_captured->append(buf, bytesRead);
            if (out_captured->size() > 8192) break;
        }
        CloseHandle(readPipe);
        readPipe = nullptr;
    } else if (readPipe) {
        CloseHandle(readPipe);
    }

    WaitForSingleObject(pi.hProcess, INFINITE);
    DWORD code = 0;
    GetExitCodeProcess(pi.hProcess, &code);
    if (out_exit) *out_exit = code;
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return true;
}

static void terminate_processes_in_dir(const fs::path& install_dir) {
    const DWORD self_pid = GetCurrentProcessId();
    std::vector<std::wstring> prefixes;
    prefixes.push_back(normalize_win_prefix(install_dir.wstring()));
    std::error_code ec;
    const auto canon = fs::weakly_canonical(install_dir, ec);
    if (!ec) {
        const auto canon_prefix = normalize_win_prefix(canon.wstring());
        if (canon_prefix != prefixes[0]) prefixes.push_back(canon_prefix);
    }

    struct ProcInfo {
        DWORD pid;
        DWORD ppid;
        std::wstring normPath;
    };
    std::vector<ProcInfo> procs;

    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap != INVALID_HANDLE_VALUE) {
        PROCESSENTRY32W pe{};
        pe.dwSize = sizeof(pe);
        if (Process32FirstW(snap, &pe)) {
            do {
                if (pe.th32ProcessID == 0 || pe.th32ProcessID == self_pid) continue;
                std::wstring norm;
                HANDLE hQ = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pe.th32ProcessID);
                if (hQ) {
                    wchar_t img[MAX_PATH * 4]{};
                    DWORD sz = MAX_PATH * 4;
                    if (QueryFullProcessImageNameW(hQ, 0, img, &sz) && sz > 0) {
                        norm = normalize_win_prefix(std::wstring(img, sz));
                    }
                    CloseHandle(hQ);
                }
                procs.push_back({pe.th32ProcessID, pe.th32ParentProcessID, std::move(norm)});
            } while (Process32NextW(snap, &pe));
        }
        CloseHandle(snap);
    }

    std::unordered_set<DWORD> to_kill;
    for (const auto& p : procs) {
        if (p.normPath.empty()) continue;
        for (const auto& pref : prefixes) {
            if (p.normPath.size() >= pref.size() && p.normPath.compare(0, pref.size(), pref) == 0) {
                to_kill.insert(p.pid);
                break;
            }
        }
    }

    // Expand to child processes spawned by executables in install_dir (e.g., WebView2 / ConPTY hosts)
    bool added = true;
    while (added) {
        added = false;
        for (const auto& p : procs) {
            if (to_kill.count(p.pid) == 0 && to_kill.count(p.ppid) > 0) {
                to_kill.insert(p.pid);
                added = true;
            }
        }
    }

    std::vector<HANDLE> waited;
    for (DWORD pid : to_kill) {
        HANDLE h = OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, FALSE, pid);
        if (h) {
            TerminateProcess(h, 0);
            waited.push_back(h);
        }
    }
    if (!waited.empty()) {
        WaitForMultipleObjects(static_cast<DWORD>(std::min<size_t>(waited.size(), MAXIMUM_WAIT_OBJECTS)), waited.data(), TRUE, 3000);
        for (HANDLE h : waited) CloseHandle(h);
        Sleep(300);
    }

    // Also run clean tree kill for launcher.exe without bogus cmd redirection flags
    const std::wstring taskkill = get_system32_tool(L"taskkill.exe");
    std::string ignored;
    DWORD tk_exit = 0;
    run_wait_hidden(L"\"" + taskkill + L"\" /F /T /IM launcher.exe", L"", &tk_exit, &ignored);
    if (!to_kill.empty() || tk_exit == 0) {
        Sleep(250);
    }
}

static void clear_readonly_in_dir(const fs::path& dir) {
    std::error_code ec;
    for (auto it = fs::recursive_directory_iterator(dir, fs::directory_options::skip_permission_denied, ec);
         it != fs::recursive_directory_iterator(); ++it) {
        const DWORD attrs = GetFileAttributesW(it->path().c_str());
        if (attrs != INVALID_FILE_ATTRIBUTES && (attrs & FILE_ATTRIBUTE_READONLY)) {
            SetFileAttributesW(it->path().c_str(), attrs & ~FILE_ATTRIBUTE_READONLY);
        }
    }
}

static std::wstring get_known_folder(REFKNOWNFOLDERID id) {
    PWSTR p = nullptr;
    if (SUCCEEDED(SHGetKnownFolderPath(id, 0, nullptr, &p)) && p) {
        std::wstring res(p);
        CoTaskMemFree(p);
        return res;
    }
    return L"";
}

static std::wstring default_install_dir() {
    // Preserve previous install directory if upgrading
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, UNINSTALL_REG_KEY, 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        wchar_t buf[MAX_PATH * 2]{};
        DWORD bytes = sizeof(buf);
        if (RegQueryValueExW(hKey, L"InstallLocation", nullptr, nullptr, reinterpret_cast<LPBYTE>(buf), &bytes) == ERROR_SUCCESS) {
            RegCloseKey(hKey);
            if (wcslen(buf) > 0) return buf;
        }
        RegCloseKey(hKey);
    }
    std::wstring localApp = get_known_folder(FOLDERID_LocalAppData);
    if (localApp.empty()) localApp = L"C:\\ProgramData";
    return (fs::path(localApp) / L"Longwang").wstring();
}

static bool create_shortcut(const fs::path& lnk_path, const fs::path& target, const std::wstring& args, const fs::path& icon_path, const fs::path& workdir, const wchar_t* desc) {
    IShellLinkW* psl = nullptr;
    if (FAILED(CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_IShellLinkW, reinterpret_cast<void**>(&psl)))) {
        return false;
    }
    psl->SetPath(target.c_str());
    if (!args.empty()) psl->SetArguments(args.c_str());
    psl->SetDescription(desc);
    psl->SetWorkingDirectory(workdir.c_str());
    if (fs::exists(icon_path)) {
        psl->SetIconLocation(icon_path.c_str(), 0);
    }
    IPersistFile* ppf = nullptr;
    bool ok = false;
    if (SUCCEEDED(psl->QueryInterface(IID_IPersistFile, reinterpret_cast<void**>(&ppf)))) {
        std::error_code ec;
        fs::create_directories(lnk_path.parent_path(), ec);
        ok = SUCCEEDED(ppf->Save(lnk_path.c_str(), TRUE));
        ppf->Release();
    }
    psl->Release();
    return ok;
}

static void reg_set_sz(HKEY hKey, const wchar_t* name, const std::wstring& val) {
    RegSetValueExW(hKey, name, 0, REG_SZ, reinterpret_cast<const BYTE*>(val.c_str()),
                   static_cast<DWORD>((val.size() + 1) * sizeof(wchar_t)));
}

static void reg_set_dword(HKEY hKey, const wchar_t* name, DWORD val) {
    RegSetValueExW(hKey, name, 0, REG_DWORD, reinterpret_cast<const BYTE*>(&val), sizeof(val));
}

static uint64_t compute_dir_kb(const fs::path& root) {
    uint64_t total = 0;
    std::error_code ec;
    for (auto it = fs::recursive_directory_iterator(root, fs::directory_options::skip_permission_denied, ec);
         it != fs::recursive_directory_iterator(); ++it) {
        if (it->is_regular_file(ec)) {
            total += it->file_size(ec);
        }
    }
    return std::max<uint64_t>(1024, total / 1024);
}

static bool perform_install(
    const std::wstring& self_path,
    const SfxTrailer& trailer,
    const fs::path& install_dir,
    bool create_desktop,
    bool create_start_menu,
    bool launch_after,
    HWND progress_hwnd,
    std::wstring& out_error,
    bool register_uninstall = true
) {
    auto report = [&](const wchar_t* msg, int pct) {
        if (progress_hwnd) post_status(progress_hwnd, msg, pct);
    };

    std::error_code ec;
    report(L"Preparing installation directory...", 10);
    fs::create_directories(install_dir, ec);
    if (ec) {
        out_error = L"Cannot create directory: " + install_dir.wstring();
        return false;
    }

    // Stop every running Longwang process (launcher.exe, bin\bun.exe, WebView2 children) inside install_dir before overwriting
    terminate_processes_in_dir(install_dir);
    clear_readonly_in_dir(install_dir);

    report(L"Extracting embedded Longwang package payload...", 28);
    const fs::path temp_zip = fs::temp_directory_path(ec) /
        (L"LongwangPayload_" + std::to_wstring(GetCurrentProcessId()) + L".zip");

    {
        std::ifstream in(self_path, std::ios::binary);
        std::ofstream out(temp_zip, std::ios::binary);
        if (!in || !out) {
            out_error = L"Failed to stream installer archive.";
            return false;
        }
        in.seekg(static_cast<std::streamoff>(trailer.payloadOffset));
        std::vector<char> buf(1024 * 1024);
        uint64_t remaining = trailer.payloadSize;
        while (remaining > 0) {
            const size_t chunk = remaining > buf.size() ? buf.size() : static_cast<size_t>(remaining);
            in.read(buf.data(), static_cast<std::streamsize>(chunk));
            out.write(buf.data(), static_cast<std::streamsize>(chunk));
            remaining -= chunk;
        }
    }

    report(L"Unpacking C++23 core, WebView bundle, and backdrop media...", 55);
    const std::wstring sys_tar = get_system32_tool(L"tar.exe");
    const std::wstring tar_cmd =
        L"\"" + sys_tar + L"\" -xf \"" + temp_zip.wstring() + L"\" -C \"" + install_dir.wstring() + L"\"";

    DWORD tar_exit = 1;
    std::string tar_output;
    bool extracted =
        run_wait_hidden(tar_cmd, install_dir.wstring(), &tar_exit, &tar_output) && tar_exit == 0;

    if (!extracted) {
        // Retry once after ensuring child handles have released and clearing any remaining read-only attributes
        terminate_processes_in_dir(install_dir);
        clear_readonly_in_dir(install_dir);
        Sleep(450);
        tar_exit = 1;
        tar_output.clear();
        extracted =
            run_wait_hidden(tar_cmd, install_dir.wstring(), &tar_exit, &tar_output) && tar_exit == 0;
    }

    if (!extracted) {
        // Fallback to Windows PowerShell Expand-Archive -Force if bsdtar failed (e.g., locked ACL/shim or non-standard tar.exe)
        report(L"Retrying extraction via PowerShell archive engine...", 62);
        const std::wstring ps_exe = get_system32_tool(L"WindowsPowerShell\\v1.0\\powershell.exe");
        const std::wstring ps_cmd =
            L"\"" + ps_exe + L"\" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command \"Expand-Archive -LiteralPath '" +
            escape_ps_single_quoted(temp_zip.wstring()) + L"' -DestinationPath '" +
            escape_ps_single_quoted(install_dir.wstring()) + L"' -Force\"";
        DWORD ps_exit = 1;
        std::string ps_output;
        extracted =
            run_wait_hidden(ps_cmd, install_dir.wstring(), &ps_exit, &ps_output) && ps_exit == 0;
        if (!extracted) {
            fs::remove(temp_zip, ec);
            std::wstring detail = utf8_to_wide(tar_output);
            if (!ps_output.empty()) {
                if (!detail.empty()) detail += L"\n";
                detail += utf8_to_wide(ps_output);
            }
            if (detail.size() > 480) detail.resize(480);
            out_error = L"Extraction failed (tar exit " + std::to_wstring(tar_exit) +
                L", Expand-Archive exit " + std::to_wstring(ps_exit) + L").";
            if (!detail.empty()) {
                out_error += L"\n\nDetails:\n" + detail;
            }
            return false;
        }
    }
    fs::remove(temp_zip, ec);

    const fs::path exe_target = install_dir / L"bin" / L"launcher.exe";
    const fs::path uninstaller_path = install_dir / L"Uninstall.exe";
    fs::path icon_target = install_dir / L"longwang.ico";
    if (!fs::exists(icon_target, ec) && fs::exists(install_dir / L"Resources" / L"app" / L"longwang.ico", ec)) {
        fs::copy_file(install_dir / L"Resources" / L"app" / L"longwang.ico", icon_target, fs::copy_options::overwrite_existing, ec);
    }
    if (!fs::exists(icon_target, ec)) {
        icon_target = uninstaller_path;
    }

    if (register_uninstall) {
        report(L"Installing Uninstaller & Windows Control Panel entry...", 78);
        fs::copy_file(self_path, uninstaller_path, fs::copy_options::overwrite_existing, ec);

        HKEY hKey = nullptr;
        if (RegCreateKeyExW(HKEY_CURRENT_USER, UNINSTALL_REG_KEY, 0, nullptr, 0, KEY_WRITE, nullptr, &hKey, nullptr) == ERROR_SUCCESS) {
            reg_set_sz(hKey, L"DisplayName", L"Longwang");
            reg_set_sz(hKey, L"DisplayVersion", LONGWANG_APP_VERSION);
            reg_set_sz(hKey, L"Publisher", L"Abhishek Mitra (indoctrinatedrecluse)");
            reg_set_sz(hKey, L"URLInfoAbout", L"https://github.com/indoctrinatedrecluse/Longwang");
            reg_set_sz(hKey, L"DisplayIcon", icon_target.wstring());
            reg_set_sz(hKey, L"InstallLocation", install_dir.wstring());
            reg_set_sz(hKey, L"UninstallString", L"\"" + uninstaller_path.wstring() + L"\" --uninstall");
            reg_set_sz(hKey, L"QuietUninstallString", L"\"" + uninstaller_path.wstring() + L"\" --uninstall --silent");
            reg_set_dword(hKey, L"NoModify", 1);
            reg_set_dword(hKey, L"NoRepair", 1);
            reg_set_dword(hKey, L"EstimatedSize", static_cast<DWORD>(compute_dir_kb(install_dir)));
            RegCloseKey(hKey);
        }
    }

    report(L"Creating requested shortcuts...", 90);
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    if (create_desktop) {
        const std::wstring desktop = get_known_folder(FOLDERID_Desktop);
        if (!desktop.empty()) {
            create_shortcut(
                fs::path(desktop) / L"Longwang.lnk",
                exe_target,
                L"",
                icon_target,
                install_dir,
                L"Longwang — Polyglot Code Studio & C++23 IDE"
            );
        }
    }
    if (create_start_menu) {
        const std::wstring programs = get_known_folder(FOLDERID_Programs);
        if (!programs.empty()) {
            const fs::path sm_dir = fs::path(programs) / L"Longwang";
            create_shortcut(
                sm_dir / L"Longwang.lnk",
                exe_target,
                L"",
                icon_target,
                install_dir,
                L"Longwang — Polyglot Code Studio & C++23 IDE"
            );
            create_shortcut(
                sm_dir / L"Uninstall Longwang.lnk",
                uninstaller_path,
                L"--uninstall",
                icon_target,
                install_dir,
                L"Uninstall Longwang"
            );
        }
    }
    CoUninitialize();

    report(L"Installation complete!", 100);
    if (launch_after && fs::exists(exe_target, ec)) {
        STARTUPINFOW si{};
        si.cb = sizeof(si);
        PROCESS_INFORMATION pi{};
        std::wstring cmd = L"\"" + exe_target.wstring() + L"\"";
        if (CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, FALSE, 0, nullptr, install_dir.wstring().c_str(), &si, &pi)) {
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
        }
    }
    return true;
}

static int perform_uninstall(bool silent) {
    fs::path install_dir;
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, UNINSTALL_REG_KEY, 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        wchar_t buf[MAX_PATH * 2]{};
        DWORD bytes = sizeof(buf);
        if (RegQueryValueExW(hKey, L"InstallLocation", nullptr, nullptr, reinterpret_cast<LPBYTE>(buf), &bytes) == ERROR_SUCCESS) {
            install_dir = buf;
        }
        RegCloseKey(hKey);
    }
    if (install_dir.empty()) {
        wchar_t self[MAX_PATH * 4]{};
        GetModuleFileNameW(nullptr, self, MAX_PATH * 4);
        install_dir = fs::path(self).parent_path();
    }

    if (!silent) {
        std::wstring q = L"Uninstall Longwang from:\n" + install_dir.wstring() + L"\n\nWorkspace chat histories in %LOCALAPPDATA%\\Longwang workspaces will be preserved unless you delete your data directory separately.";
        if (MessageBoxW(nullptr, q.c_str(), L"Uninstall Longwang (龍王)", MB_YESNO | MB_ICONQUESTION) != IDYES) {
            return 0;
        }
    }

    terminate_processes_in_dir(install_dir);
    std::error_code ec;
    const std::wstring desktop = get_known_folder(FOLDERID_Desktop);
    if (!desktop.empty()) fs::remove(fs::path(desktop) / L"Longwang.lnk", ec);
    const std::wstring programs = get_known_folder(FOLDERID_Programs);
    if (!programs.empty()) fs::remove_all(fs::path(programs) / L"Longwang", ec);

    RegDeleteTreeW(HKEY_CURRENT_USER, UNINSTALL_REG_KEY);

    // Self-cleanup directory cleanly after Uninstall.exe exits
    const std::wstring cleanup = L"cmd.exe /c ping -n 2 127.0.0.1 >nul & rmdir /s /q \"" + install_dir.wstring() + L"\"";
    STARTUPINFOW si{};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
    PROCESS_INFORMATION pi{};
    std::wstring mut = cleanup;
    if (CreateProcessW(nullptr, mut.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, fs::temp_directory_path(ec).c_str(), &si, &pi)) {
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
    }
    if (!silent) {
        MessageBoxW(nullptr, L"Longwang has been uninstalled successfully.", L"Uninstall Complete", MB_OK | MB_ICONINFORMATION);
    }
    return 0;
}

static std::wstring browse_folder(HWND owner, const std::wstring& initial) {
    std::wstring result;
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    IFileDialog* pfd = nullptr;
    if (SUCCEEDED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&pfd)))) {
        DWORD opts = 0;
        pfd->GetOptions(&opts);
        pfd->SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM);
        pfd->SetTitle(L"Choose Longwang Installation Directory");
        IShellItem* psi = nullptr;
        if (!initial.empty() && SUCCEEDED(SHCreateItemFromParsingName(initial.c_str(), nullptr, IID_PPV_ARGS(&psi)))) {
            pfd->SetFolder(psi);
            psi->Release();
        }
        if (SUCCEEDED(pfd->Show(owner))) {
            IShellItem* chosen = nullptr;
            if (SUCCEEDED(pfd->GetResult(&chosen))) {
                PWSTR path = nullptr;
                if (SUCCEEDED(chosen->GetDisplayName(SIGDN_FILESYSPATH, &path)) && path) {
                    result = path;
                    if (!fs::path(result).filename().wstring().empty() &&
                        _wcsicmp(fs::path(result).filename().c_str(), L"Longwang") != 0) {
                        result = (fs::path(result) / L"Longwang").wstring();
                    }
                    CoTaskMemFree(path);
                }
                chosen->Release();
            }
        }
        pfd->Release();
    }
    CoUninitialize();
    return result;
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    auto* st = reinterpret_cast<WizardState*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));

    switch (msg) {
        case WM_CREATE: {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
            st = reinterpret_cast<WizardState*>(cs->lpCreateParams);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(st));
            st->hwnd = hwnd;

            BOOL dark = TRUE;
            DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));

            st->brushBg = CreateSolidBrush(COL_BG);
            st->brushPanel = CreateSolidBrush(COL_PANEL);
            st->fontTitle = CreateFontW(24, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->fontSub = CreateFontW(14, 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->fontBody = CreateFontW(15, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");

            const int pad = 28;
            const std::wstring defDir = default_install_dir();

            CreateWindowW(L"STATIC", L"Installation Folder:", WS_CHILD | WS_VISIBLE, pad, 108, 220, 20, hwnd, nullptr, nullptr, nullptr);
            st->editDir = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", defDir.c_str(),
                                          WS_CHILD | WS_VISIBLE | ES_AUTOHSCROLL, pad, 132, 378, 28, hwnd, ctrl_id(IDC_EDIT_DIR), nullptr, nullptr);
            st->btnBrowse = CreateWindowW(L"BUTTON", L"Browse...", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                                          pad + 388, 131, 96, 30, hwnd, ctrl_id(IDC_BTN_BROWSE), nullptr, nullptr);

            st->chkDesktop = CreateWindowW(L"BUTTON", L"Create Desktop Shortcut (Longwang)",
                                           WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX, pad, 178, 420, 24, hwnd, ctrl_id(IDC_CHK_DESKTOP), nullptr, nullptr);
            st->chkStartMenu = CreateWindowW(L"BUTTON", L"Create Start Menu Shortcuts & Apps Entry",
                                             WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX, pad, 206, 420, 24, hwnd, ctrl_id(IDC_CHK_STARTMENU), nullptr, nullptr);
            st->chkLaunch = CreateWindowW(L"BUTTON", L"Launch Longwang immediately after installation",
                                          WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX, pad, 234, 420, 24, hwnd, ctrl_id(IDC_CHK_LAUNCH), nullptr, nullptr);

            SendMessageW(st->chkDesktop, BM_SETCHECK, BST_CHECKED, 0);
            SendMessageW(st->chkStartMenu, BM_SETCHECK, BST_CHECKED, 0);
            SendMessageW(st->chkLaunch, BM_SETCHECK, BST_CHECKED, 0);

            st->lblStatus = CreateWindowW(L"STATIC", L"Ready to install Longwang v0.5.1 (C++23 Core + Polyglot Studio).",
                                          WS_CHILD | WS_VISIBLE, pad, 274, 484, 20, hwnd, ctrl_id(IDC_STATUS_LABEL), nullptr, nullptr);
            st->progressBar = CreateWindowExW(0, PROGRESS_CLASSW, nullptr, WS_CHILD | WS_VISIBLE | PBS_SMOOTH,
                                              pad, 298, 484, 16, hwnd, ctrl_id(IDC_PROGRESS), nullptr, nullptr);
            SendMessageW(st->progressBar, PBM_SETRANGE, 0, MAKELPARAM(0, 100));

            st->btnInstall = CreateWindowW(L"BUTTON", L"Install Longwang", WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON,
                                           pad + 264, 336, 130, 34, hwnd, ctrl_id(IDC_BTN_INSTALL), nullptr, nullptr);
            st->btnCancel = CreateWindowW(L"BUTTON", L"Cancel", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                                          pad + 404, 336, 80, 34, hwnd, ctrl_id(IDC_BTN_CANCEL), nullptr, nullptr);

            for (HWND h : {st->editDir, st->btnBrowse, st->chkDesktop, st->chkStartMenu, st->chkLaunch, st->lblStatus, st->btnInstall, st->btnCancel}) {
                SendMessageW(h, WM_SETFONT, reinterpret_cast<WPARAM>(st->fontBody), TRUE);
            }
            return 0;
        }

        case WM_PAINT: {
            PAINTSTRUCT ps{};
            HDC hdc = BeginPaint(hwnd, &ps);
            RECT rc{};
            GetClientRect(hwnd, &rc);
            FillRect(hdc, &rc, st->brushBg);

            // Top imperial header band
            RECT headerRc{0, 0, rc.right, 92};
            FillRect(hdc, &headerRc, st->brushPanel);
            HPEN pen = CreatePen(PS_SOLID, 1, COL_BORDER);
            HPEN oldPen = reinterpret_cast<HPEN>(SelectObject(hdc, pen));
            MoveToEx(hdc, 0, 92, nullptr);
            LineTo(hdc, rc.right, 92);
            SelectObject(hdc, oldPen);
            DeleteObject(pen);

            if (st->iconLarge) {
                DrawIconEx(hdc, 28, 18, st->iconLarge, 56, 56, 0, nullptr, DI_NORMAL);
            }

            SetBkMode(hdc, TRANSPARENT);
            SelectObject(hdc, st->fontTitle);
            SetTextColor(hdc, COL_TEXT);
            TextOutW(hdc, 100, 18, L"Longwang · 龍王 Setup", 21);

            SelectObject(hdc, st->fontSub);
            SetTextColor(hdc, COL_GOLD);
            TextOutW(hdc, 100, 50, L"Version 0.5.1 · Polyglot Code Studio & C++23 Dragon Kiln IDE", 60);
            EndPaint(hwnd, &ps);
            return 0;
        }

        case WM_CTLCOLORSTATIC:
        case WM_CTLCOLORBTN: {
            HDC hdc = reinterpret_cast<HDC>(wParam);
            SetBkColor(hdc, COL_BG);
            SetTextColor(hdc, COL_TEXT);
            return reinterpret_cast<LRESULT>(st->brushBg);
        }

        case WM_CTLCOLOREDIT: {
            HDC hdc = reinterpret_cast<HDC>(wParam);
            SetBkColor(hdc, COL_PANEL);
            SetTextColor(hdc, COL_JADE);
            return reinterpret_cast<LRESULT>(st->brushPanel);
        }

        case WM_COMMAND: {
            const int id = LOWORD(wParam);
            if (id == IDC_BTN_BROWSE && !st->installing.load()) {
                std::wstring chosen = browse_folder(hwnd, get_window_text(st->editDir));
                if (!chosen.empty()) SetWindowTextW(st->editDir, chosen.c_str());
            } else if (id == IDC_BTN_CANCEL) {
                if (!st->installing.load()) DestroyWindow(hwnd);
            } else if (id == IDC_BTN_INSTALL) {
                if (st->finished.load()) {
                    DestroyWindow(hwnd);
                    return 0;
                }
                if (st->installing.load()) return 0;

                const fs::path targetDir = get_window_text(st->editDir);
                const bool desktop = SendMessageW(st->chkDesktop, BM_GETCHECK, 0, 0) == BST_CHECKED;
                const bool startMenu = SendMessageW(st->chkStartMenu, BM_GETCHECK, 0, 0) == BST_CHECKED;
                const bool launchAfter = SendMessageW(st->chkLaunch, BM_GETCHECK, 0, 0) == BST_CHECKED;

                st->installing.store(true);
                EnableWindow(st->btnInstall, FALSE);
                EnableWindow(st->btnBrowse, FALSE);
                EnableWindow(st->editDir, FALSE);
                EnableWindow(st->btnCancel, FALSE);

                std::thread([st, targetDir, desktop, startMenu, launchAfter]() {
                    std::wstring err;
                    bool ok = perform_install(
                        st->selfPath,
                        st->trailer,
                        targetDir,
                        desktop,
                        startMenu,
                        launchAfter,
                        st->hwnd,
                        err
                    );
                    auto* errCopy = new std::wstring(err);
                    PostMessageW(st->hwnd, WM_APP_DONE, ok ? 1 : 0, reinterpret_cast<LPARAM>(errCopy));
                }).detach();
            }
            return 0;
        }

        case WM_APP_PROGRESS: {
            auto* text = reinterpret_cast<std::wstring*>(lParam);
            SetWindowTextW(st->lblStatus, text->c_str());
            SendMessageW(st->progressBar, PBM_SETPOS, wParam, 0);
            delete text;
            return 0;
        }

        case WM_APP_DONE: {
            auto* err = reinterpret_cast<std::wstring*>(lParam);
            st->installing.store(false);
            if (wParam == 1) {
                st->finished.store(true);
                SetWindowTextW(st->lblStatus, L"Longwang installed successfully and registered in Apps & Features!");
                SetWindowTextW(st->btnInstall, L"Finish");
                EnableWindow(st->btnInstall, TRUE);
                delete err;
                if (SendMessageW(st->chkLaunch, BM_GETCHECK, 0, 0) == BST_CHECKED) {
                    DestroyWindow(hwnd);
                }
            } else {
                SetWindowTextW(st->lblStatus, (L"Install failed: " + *err).c_str());
                EnableWindow(st->btnInstall, TRUE);
                EnableWindow(st->btnBrowse, TRUE);
                EnableWindow(st->editDir, TRUE);
                EnableWindow(st->btnCancel, TRUE);
                MessageBoxW(hwnd, err->c_str(), L"Longwang Installer Error", MB_OK | MB_ICONERROR);
                delete err;
            }
            return 0;
        }

        case WM_DESTROY: {
            if (st) {
                DeleteObject(st->fontTitle);
                DeleteObject(st->fontSub);
                DeleteObject(st->fontBody);
                DeleteObject(st->brushBg);
                DeleteObject(st->brushPanel);
            }
            PostQuitMessage(0);
            return 0;
        }
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE, PWSTR, int) {
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    bool uninstallMode = false;
    bool silentMode = false;
    bool shortcutsEnabled = true;
    bool launchAfterInstall = true;
    bool registerUninstall = true;
    std::wstring overrideDir;
    if (argv) {
        for (int i = 1; i < argc; ++i) {
            if (_wcsicmp(argv[i], L"--uninstall") == 0) uninstallMode = true;
            else if (_wcsicmp(argv[i], L"--silent") == 0 || _wcsicmp(argv[i], L"/S") == 0) silentMode = true;
            else if (_wcsicmp(argv[i], L"--no-shortcuts") == 0) shortcutsEnabled = false;
            else if (_wcsicmp(argv[i], L"--no-launch") == 0) launchAfterInstall = false;
            else if (_wcsicmp(argv[i], L"--no-register") == 0) registerUninstall = false;
            else if (_wcsicmp(argv[i], L"--dir") == 0 && i + 1 < argc) overrideDir = argv[++i];
        }
        LocalFree(argv);
    }

    if (uninstallMode) {
        return perform_uninstall(silentMode);
    }

    wchar_t self_path[MAX_PATH * 4]{};
    if (GetModuleFileNameW(nullptr, self_path, MAX_PATH * 4) == 0) {
        MessageBoxW(nullptr, L"Failed to resolve installer path.", L"Longwang Setup", MB_OK | MB_ICONERROR);
        return 1;
    }

    std::ifstream in(self_path, std::ios::binary | std::ios::ate);
    if (!in) {
        MessageBoxW(nullptr, L"Failed to open installer archive.", L"Longwang Setup", MB_OK | MB_ICONERROR);
        return 1;
    }
    const auto file_size = static_cast<uint64_t>(in.tellg());
    if (file_size < sizeof(SfxTrailer)) {
        MessageBoxW(nullptr, L"Installer payload missing trailer.", L"Longwang Setup", MB_OK | MB_ICONERROR);
        return 1;
    }
    SfxTrailer trailer{};
    in.seekg(static_cast<std::streamoff>(file_size - sizeof(SfxTrailer)));
    in.read(reinterpret_cast<char*>(&trailer), sizeof(trailer));
    in.close();

    if (std::memcmp(trailer.magic, "LWSFX02\0", 8) != 0 ||
        trailer.payloadOffset + trailer.payloadSize + sizeof(SfxTrailer) != file_size) {
        MessageBoxW(nullptr, L"Installer archive integrity header check failed.", L"Longwang Setup", MB_OK | MB_ICONERROR);
        return 1;
    }

    if (silentMode) {
        std::wstring err;
        const fs::path dest = overrideDir.empty() ? fs::path(default_install_dir()) : fs::path(overrideDir);
        bool ok = perform_install(
            self_path,
            trailer,
            dest,
            shortcutsEnabled,
            shortcutsEnabled,
            launchAfterInstall,
            nullptr,
            err,
            registerUninstall
        );
        return ok ? 0 : 1;
    }

    INITCOMMONCONTROLSEX icc{sizeof(icc), ICC_PROGRESS_CLASS | ICC_STANDARD_CLASSES};
    InitCommonControlsEx(&icc);

    WizardState state;
    state.selfPath = self_path;
    state.trailer = trailer;
    state.iconLarge = reinterpret_cast<HICON>(LoadImageW(hInst, MAKEINTRESOURCEW(IDI_APP_ICON), IMAGE_ICON, 64, 64, LR_DEFAULTCOLOR));
    HICON iconSmall = reinterpret_cast<HICON>(LoadImageW(hInst, MAKEINTRESOURCEW(IDI_APP_ICON), IMAGE_ICON, 32, 32, LR_DEFAULTCOLOR));

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hIcon = state.iconLarge;
    wc.hIconSm = iconSmall;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.lpszClassName = L"LongwangSetupWizardClass";
    RegisterClassExW(&wc);

    const int width = 560;
    const int height = 432;
    const int sx = (GetSystemMetrics(SM_CXSCREEN) - width) / 2;
    const int sy = (GetSystemMetrics(SM_CYSCREEN) - height) / 2;

    HWND hwnd = CreateWindowExW(
        0,
        wc.lpszClassName,
        L"Longwang v0.5.1 Setup",
        WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX,
        sx, sy, width, height,
        nullptr, nullptr, hInst, &state
    );
    ShowWindow(hwnd, SW_SHOW);
    UpdateWindow(hwnd);

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0)) {
        if (!IsDialogMessageW(hwnd, &msg)) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
    return 0;
}
