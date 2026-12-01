#pragma once

#include <cstddef>
#include <string>
#include <string_view>
#include <vector>

namespace lw {

enum class BufferSource {
    Original,
    Add,
};

struct Piece {
    BufferSource source;
    size_t start;
    size_t length;
    size_t line_breaks; // '\n' count inside this piece
};

struct PieceTableStats {
    size_t total_length = 0;
    size_t line_count = 1;
    size_t piece_count = 0;
    size_t original_bytes = 0;
    size_t add_bytes = 0;
};

/// Piece Table text buffer optimized for instant large-file loading and incremental edits.
class PieceTable {
public:
    PieceTable() = default;
    explicit PieceTable(std::string_view initial_utf8);

    /// Loads a file from disk (using Windows memory-mapped I/O when non-empty).
    static bool load_from_file(const std::string& path_utf8, PieceTable& out_table);

    bool insert(size_t pos, std::string_view utf8);
    bool erase(size_t pos, size_t len);

    [[nodiscard]] size_t length() const noexcept { return total_length_; }
    [[nodiscard]] size_t line_count() const noexcept { return total_line_breaks_ + 1; }
    [[nodiscard]] PieceTableStats stats() const noexcept;

    [[nodiscard]] std::string get_text(size_t start, size_t len) const;
    [[nodiscard]] std::string get_all_text() const { return get_text(0, total_length_); }
    [[nodiscard]] std::string get_line(size_t line_idx) const;

    bool save_to_file(const std::string& path_utf8) const;

private:
    std::string orig_buffer_;
    std::string add_buffer_;
    std::vector<Piece> pieces_;
    size_t total_length_ = 0;
    size_t total_line_breaks_ = 0;

    [[nodiscard]] std::string_view piece_view(const Piece& p) const noexcept;
    [[nodiscard]] size_t count_newlines(std::string_view sv) const noexcept;
    void coalesce_adjacent(size_t hint_idx);
};

} // namespace lw
