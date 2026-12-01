#pragma once

#include <atomic>
#include <cstdint>
#include <mutex>
#include <string>
#include <string_view>
#include <thread>

namespace lw {

/// Native Windows ConPTY pseudo-terminal session with background non-blocking output buffering.
class ConPtyTerminal {
public:
    ConPtyTerminal() = default;
    ~ConPtyTerminal();

    ConPtyTerminal(const ConPtyTerminal&) = delete;
    ConPtyTerminal& operator=(const ConPtyTerminal&) = delete;

    bool spawn(std::string_view cwd_utf8, std::string_view shell_cmd_utf8, uint16_t cols, uint16_t rows);
    bool write(std::string_view data_utf8);
    std::string drain_output();
    bool resize(uint16_t cols, uint16_t rows);
    [[nodiscard]] bool is_alive() const noexcept;
    void close();

private:
    struct Impl;
    Impl* impl_ = nullptr;
    std::mutex out_mutex_;
    std::string out_buffer_;
    std::atomic<bool> alive_{false};
    std::jthread reader_thread_;
};

} // namespace lw
