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

#include <atomic>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>
#include <thread>
#include <vector>

namespace fs = std::filesystem;

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

constexpr int IDI_APP_ICON = 101;
constexpr wchar_t LONGWANG_APP_VERSION[] = L"0.4.0";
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

static bool run_wait_hidden(std::wstring cmdline, const std::wstring& cwd, DWORD* out_exit = nullptr) {
    STARTUPINFOW si{};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
    PROCESS_INFORMATION pi{};
    if (!CreateProcessW(nullptr, cmdline.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, cwd.empty() ? nullptr : cwd.c_str(), &si, &pi)) {
        return false;
    }
    WaitForSingleObject(pi.hProcess, INFINITE);
    DWORD code = 0;
    GetExitCodeProcess(pi.hProcess, &code);
    if (out_exit) *out_exit = code;
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return true;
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
    std::wstring& out_error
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

    // Stop running Longwang launcher gracefully before overwriting
    run_wait_hidden(L"taskkill /F /IM launcher.exe >nul 2>&1", install_dir.wstring());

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
    DWORD tar_exit = 1;
    if (!run_wait_hidden(L"tar.exe -xf \"" + temp_zip.wstring() + L"\"", install_dir.wstring(), &tar_exit) || tar_exit != 0) {
        fs::remove(temp_zip, ec);
        out_error = L"Extraction via tar.exe failed (exit " + std::to_wstring(tar_exit) + L").";
        return false;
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

    run_wait_hidden(L"taskkill /F /IM launcher.exe >nul 2>&1", L"");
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

            st->lblStatus = CreateWindowW(L"STATIC", L"Ready to install Longwang v0.4.0 (C++23 Core + Polyglot Studio).",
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
            TextOutW(hdc, 100, 50, L"Version 0.4.0 · Polyglot Code Studio & C++23 Dragon Kiln IDE", 60);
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
    if (argv) {
        for (int i = 1; i < argc; ++i) {
            if (_wcsicmp(argv[i], L"--uninstall") == 0) uninstallMode = true;
            if (_wcsicmp(argv[i], L"--silent") == 0 || _wcsicmp(argv[i], L"/S") == 0) silentMode = true;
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
        bool ok = perform_install(self_path, trailer, default_install_dir(), true, true, true, nullptr, err);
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
        L"Longwang v0.4.0 Setup",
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
