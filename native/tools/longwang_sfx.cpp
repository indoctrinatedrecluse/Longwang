#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>

#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

namespace fs = std::filesystem;

#pragma pack(push, 1)
struct SfxTrailer {
    char magic[8]; // "LWSFX01\0"
    uint64_t payloadOffset;
    uint64_t payloadSize;
};
#pragma pack(pop)

static void show_error(const wchar_t* msg) {
    MessageBoxW(nullptr, msg, L"Longwang Installer Error", MB_OK | MB_ICONERROR);
}

static bool run_wait(std::wstring cmdline, const std::wstring& cwd, DWORD* out_exit = nullptr) {
    STARTUPINFOW si{};
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi{};
    if (!CreateProcessW(nullptr, cmdline.data(), nullptr, nullptr, FALSE, 0, nullptr, cwd.c_str(), &si, &pi)) {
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

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
    wchar_t self_path[MAX_PATH * 4]{};
    DWORD n = GetModuleFileNameW(nullptr, self_path, MAX_PATH * 4);
    if (n == 0) {
        show_error(L"Failed to resolve installer path.");
        return 1;
    }

    std::ifstream in(self_path, std::ios::binary | std::ios::ate);
    if (!in) {
        show_error(L"Failed to open self-extracting archive.");
        return 1;
    }
    const auto file_size = static_cast<uint64_t>(in.tellg());
    if (file_size < sizeof(SfxTrailer)) {
        show_error(L"Installer payload missing trailer.");
        return 1;
    }

    SfxTrailer trailer{};
    in.seekg(static_cast<std::streamoff>(file_size - sizeof(SfxTrailer)));
    in.read(reinterpret_cast<char*>(&trailer), sizeof(trailer));
    if (std::memcmp(trailer.magic, "LWSFX01\0", 8) != 0 ||
        trailer.payloadOffset + trailer.payloadSize + sizeof(SfxTrailer) != file_size) {
        show_error(L"Installer archive header verification failed.");
        return 1;
    }

    std::error_code ec;
    const fs::path temp_dir = fs::temp_directory_path(ec) /
        (L"LongwangSetup_" + std::to_wstring(GetCurrentProcessId()));
    fs::create_directories(temp_dir, ec);

    const fs::path zip_path = temp_dir / L"payload.zip";
    {
        std::ofstream out(zip_path, std::ios::binary);
        if (!out) {
            show_error(L"Unable to create temporary installer payload.");
            return 1;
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
    in.close();

    // Windows 10/11 includes bsdtar (tar.exe) which extracts .zip cleanly with native speed
    DWORD tar_exit = 1;
    const std::wstring tar_cmd = L"tar.exe -xf \"" + zip_path.wstring() + L"\"";
    if (!run_wait(tar_cmd, temp_dir.wstring(), &tar_exit) || tar_exit != 0) {
        fs::remove_all(temp_dir, ec);
        show_error(L"Failed to extract installer package.");
        return 1;
    }

    const fs::path setup_exe = temp_dir / L"Longwang-Setup.exe";
    if (!fs::exists(setup_exe, ec)) {
        fs::remove_all(temp_dir, ec);
        show_error(L"Extracted payload missing Longwang-Setup.exe.");
        return 1;
    }

    DWORD setup_exit = 0;
    if (!run_wait(L"\"" + setup_exe.wstring() + L"\"", temp_dir.wstring(), &setup_exit)) {
        fs::remove_all(temp_dir, ec);
        show_error(L"Failed to launch Longwang-Setup.exe.");
        return 1;
    }

    fs::remove_all(temp_dir, ec);
    return static_cast<int>(setup_exit);
}

int main() {
    return wWinMain(GetModuleHandleW(nullptr), nullptr, GetCommandLineW(), SW_SHOWDEFAULT);
}
