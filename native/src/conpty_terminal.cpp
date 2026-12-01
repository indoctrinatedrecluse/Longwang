#include "conpty_terminal.hpp"

#ifdef _WIN32
  #define WIN32_LEAN_AND_MEAN
  #define NOMINMAX
  #include <windows.h>
#endif

#include <vector>

namespace lw {

#ifdef _WIN32
namespace {

std::wstring utf8_to_wide(std::string_view utf8) {
    if (utf8.empty()) return {};
    int needed = MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
    if (needed <= 0) return {};
    std::wstring wide(static_cast<size_t>(needed), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), wide.data(), needed);
    return wide;
}

} // namespace

struct ConPtyTerminal::Impl {
    HPCON hpc = nullptr;
    HANDLE pipe_in_write = INVALID_HANDLE_VALUE;
    HANDLE pipe_out_read = INVALID_HANDLE_VALUE;
    HANDLE process_handle = INVALID_HANDLE_VALUE;
    HANDLE thread_handle = INVALID_HANDLE_VALUE;
    STARTUPINFOEXW si{};
    bool attr_initialized = false;
};

ConPtyTerminal::~ConPtyTerminal() {
    close();
}

bool ConPtyTerminal::spawn(std::string_view cwd_utf8, std::string_view shell_cmd_utf8, uint16_t cols, uint16_t rows) {
    close();
    impl_ = new Impl();

    HANDLE pipe_in_read = INVALID_HANDLE_VALUE;
    HANDLE pipe_out_write = INVALID_HANDLE_VALUE;

    if (!CreatePipe(&pipe_in_read, &impl_->pipe_in_write, nullptr, 0)) {
        close();
        return false;
    }
    if (!CreatePipe(&impl_->pipe_out_read, &pipe_out_write, nullptr, 0)) {
        CloseHandle(pipe_in_read);
        close();
        return false;
    }

    COORD size{ static_cast<SHORT>(cols ? cols : 100), static_cast<SHORT>(rows ? rows : 24) };
    HRESULT hr = CreatePseudoConsole(size, pipe_in_read, pipe_out_write, 0, &impl_->hpc);
    CloseHandle(pipe_in_read);
    CloseHandle(pipe_out_write);

    if (FAILED(hr)) {
        close();
        return false;
    }

    SIZE_T attr_size = 0;
    InitializeProcThreadAttributeList(nullptr, 1, 0, &attr_size);
    std::vector<BYTE> attr_buf(attr_size);
    impl_->si.StartupInfo.cb = sizeof(STARTUPINFOEXW);
    // Clear inherited redirected stdio handles so the child binds to the PseudoConsole (CONIN$/CONOUT$)
    impl_->si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
    impl_->si.StartupInfo.hStdInput = nullptr;
    impl_->si.StartupInfo.hStdOutput = nullptr;
    impl_->si.StartupInfo.hStdError = nullptr;
    impl_->si.lpAttributeList = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(attr_buf.data());

    if (!InitializeProcThreadAttributeList(impl_->si.lpAttributeList, 1, 0, &attr_size)) {
        close();
        return false;
    }
    impl_->attr_initialized = true;

    if (!UpdateProcThreadAttribute(
        impl_->si.lpAttributeList,
        0,
        PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE,
        impl_->hpc,
        sizeof(HPCON),
        nullptr,
        nullptr
    )) {
        DeleteProcThreadAttributeList(impl_->si.lpAttributeList);
        impl_->attr_initialized = false;
        close();
        return false;
    }

    std::wstring cmd = shell_cmd_utf8.empty()
        ? L"powershell.exe -NoLogo"
        : utf8_to_wide(shell_cmd_utf8);
    std::wstring cwd = cwd_utf8.empty() ? std::wstring{} : utf8_to_wide(cwd_utf8);

    PROCESS_INFORMATION pi{};
    BOOL ok = CreateProcessW(
        nullptr,
        cmd.data(),
        nullptr,
        nullptr,
        FALSE,
        EXTENDED_STARTUPINFO_PRESENT,
        nullptr,
        cwd.empty() ? nullptr : cwd.c_str(),
        &impl_->si.StartupInfo,
        &pi
    );

    DeleteProcThreadAttributeList(impl_->si.lpAttributeList);
    impl_->attr_initialized = false;

    if (!ok) {
        close();
        return false;
    }

    impl_->process_handle = pi.hProcess;
    impl_->thread_handle = pi.hThread;
    alive_.store(true);

    reader_thread_ = std::jthread([this](std::stop_token st) {
        char buf[8192];
        while (!st.stop_requested()) {
            DWORD bytes_read = 0;
            if (!ReadFile(impl_->pipe_out_read, buf, sizeof(buf), &bytes_read, nullptr) || bytes_read == 0) {
                break;
            }
            std::lock_guard lock(out_mutex_);
            out_buffer_.append(buf, bytes_read);
            if (out_buffer_.size() > 1024 * 1024) {
                out_buffer_.erase(0, out_buffer_.size() - 512 * 1024);
            }
        }
        alive_.store(false);
    });

    return true;
}

bool ConPtyTerminal::write(std::string_view data_utf8) {
    if (!impl_ || impl_->pipe_in_write == INVALID_HANDLE_VALUE || !alive_.load()) {
        return false;
    }
    DWORD written = 0;
    return WriteFile(
        impl_->pipe_in_write,
        data_utf8.data(),
        static_cast<DWORD>(data_utf8.size()),
        &written,
        nullptr
    ) != FALSE;
}

std::string ConPtyTerminal::drain_output() {
    std::lock_guard lock(out_mutex_);
    std::string out;
    out.swap(out_buffer_);
    return out;
}

bool ConPtyTerminal::resize(uint16_t cols, uint16_t rows) {
    if (!impl_ || !impl_->hpc) return false;
    COORD size{ static_cast<SHORT>(cols ? cols : 80), static_cast<SHORT>(rows ? rows : 24) };
    return SUCCEEDED(ResizePseudoConsole(impl_->hpc, size));
}

bool ConPtyTerminal::is_alive() const noexcept {
    if (!alive_.load() || !impl_ || impl_->process_handle == INVALID_HANDLE_VALUE) {
        return false;
    }
    DWORD exit_code = 0;
    if (GetExitCodeProcess(impl_->process_handle, &exit_code)) {
        return exit_code == STILL_ACTIVE;
    }
    return false;
}

void ConPtyTerminal::close() {
    alive_.store(false);
    if (impl_) {
        if (impl_->hpc) {
            ClosePseudoConsole(impl_->hpc);
            impl_->hpc = nullptr;
        }
        if (impl_->pipe_in_write != INVALID_HANDLE_VALUE) {
            CloseHandle(impl_->pipe_in_write);
            impl_->pipe_in_write = INVALID_HANDLE_VALUE;
        }
        if (impl_->pipe_out_read != INVALID_HANDLE_VALUE) {
            CloseHandle(impl_->pipe_out_read);
            impl_->pipe_out_read = INVALID_HANDLE_VALUE;
        }
        if (reader_thread_.joinable()) {
            reader_thread_.request_stop();
            reader_thread_.join();
        }
        if (impl_->process_handle != INVALID_HANDLE_VALUE) {
            TerminateProcess(impl_->process_handle, 0);
            CloseHandle(impl_->process_handle);
            impl_->process_handle = INVALID_HANDLE_VALUE;
        }
        if (impl_->thread_handle != INVALID_HANDLE_VALUE) {
            CloseHandle(impl_->thread_handle);
            impl_->thread_handle = INVALID_HANDLE_VALUE;
        }
        delete impl_;
        impl_ = nullptr;
    }
}

#else
struct ConPtyTerminal::Impl {};
ConPtyTerminal::~ConPtyTerminal() = default;
bool ConPtyTerminal::spawn(std::string_view, std::string_view, uint16_t, uint16_t) { return false; }
bool ConPtyTerminal::write(std::string_view) { return false; }
std::string ConPtyTerminal::drain_output() { return {}; }
bool ConPtyTerminal::resize(uint16_t, uint16_t) { return false; }
bool ConPtyTerminal::is_alive() const noexcept { return false; }
void ConPtyTerminal::close() {}
#endif

} // namespace lw
