#include "piece_table.hpp"

#include <algorithm>
#include <fstream>

#ifdef _WIN32
  #define WIN32_LEAN_AND_MEAN
  #define NOMINMAX
  #include <windows.h>
#endif

namespace lw {

namespace {

#ifdef _WIN32
std::wstring utf8_to_wide(std::string_view utf8) {
    if (utf8.empty()) return {};
    int needed = MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
    if (needed <= 0) return {};
    std::wstring wide(static_cast<size_t>(needed), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), wide.data(), needed);
    return wide;
}
#endif

} // namespace

PieceTable::PieceTable(std::string_view initial_utf8) {
    if (!initial_utf8.empty()) {
        orig_buffer_.assign(initial_utf8);
        const size_t breaks = count_newlines(orig_buffer_);
        pieces_.push_back(Piece{
            .source = BufferSource::Original,
            .start = 0,
            .length = orig_buffer_.size(),
            .line_breaks = breaks,
        });
        total_length_ = orig_buffer_.size();
        total_line_breaks_ = breaks;
    }
}

bool PieceTable::load_from_file(const std::string& path_utf8, PieceTable& out_table) {
#ifdef _WIN32
    const std::wstring wide_path = utf8_to_wide(path_utf8);
    if (wide_path.empty()) return false;

    HANDLE hFile = CreateFileW(
        wide_path.c_str(),
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        FILE_ATTRIBUTE_NORMAL,
        nullptr
    );
    if (hFile == INVALID_HANDLE_VALUE) {
        return false;
    }

    LARGE_INTEGER file_size{};
    if (!GetFileSizeEx(hFile, &file_size) || file_size.QuadPart < 0) {
        CloseHandle(hFile);
        return false;
    }

    if (file_size.QuadPart == 0) {
        CloseHandle(hFile);
        out_table = PieceTable{};
        return true;
    }

    HANDLE hMapping = CreateFileMappingW(hFile, nullptr, PAGE_READONLY, 0, 0, nullptr);
    if (!hMapping) {
        CloseHandle(hFile);
        return false;
    }

    const void* view = MapViewOfFile(hMapping, FILE_MAP_READ, 0, 0, 0);
    if (!view) {
        CloseHandle(hMapping);
        CloseHandle(hFile);
        return false;
    }

    const auto byte_len = static_cast<size_t>(file_size.QuadPart);
    out_table = PieceTable(std::string_view(static_cast<const char*>(view), byte_len));

    UnmapViewOfFile(view);
    CloseHandle(hMapping);
    CloseHandle(hFile);
    return true;
#else
    std::ifstream ifs(path_utf8, std::ios::binary | std::ios::ate);
    if (!ifs.is_open()) return false;
    const auto size = ifs.tellg();
    ifs.seekg(0, std::ios::beg);
    std::string content(static_cast<size_t>(size), '\0');
    if (size > 0 && !ifs.read(content.data(), size)) return false;
    out_table = PieceTable(content);
    return true;
#endif
}

std::string_view PieceTable::piece_view(const Piece& p) const noexcept {
    const std::string& buf = (p.source == BufferSource::Original) ? orig_buffer_ : add_buffer_;
    return std::string_view(buf).substr(p.start, p.length);
}

size_t PieceTable::count_newlines(std::string_view sv) const noexcept {
    return static_cast<size_t>(std::count(sv.begin(), sv.end(), '\n'));
}

bool PieceTable::insert(size_t pos, std::string_view utf8) {
    if (pos > total_length_) return false;
    if (utf8.empty()) return true;

    const size_t add_start = add_buffer_.size();
    add_buffer_.append(utf8);
    const size_t add_breaks = count_newlines(utf8);
    Piece new_piece{
        .source = BufferSource::Add,
        .start = add_start,
        .length = utf8.size(),
        .line_breaks = add_breaks,
    };

    if (pieces_.empty()) {
        pieces_.push_back(new_piece);
        total_length_ += utf8.size();
        total_line_breaks_ += add_breaks;
        return true;
    }

    size_t cursor = 0;
    size_t idx = 0;
    while (idx < pieces_.size() && cursor + pieces_[idx].length < pos) {
        cursor += pieces_[idx].length;
        ++idx;
    }

    if (idx == pieces_.size()) {
        pieces_.push_back(new_piece);
        coalesce_adjacent(pieces_.size() - 1);
    } else {
        const size_t local_offset = pos - cursor;
        if (local_offset == 0) {
            pieces_.insert(pieces_.begin() + static_cast<ptrdiff_t>(idx), new_piece);
            coalesce_adjacent(idx);
        } else if (local_offset == pieces_[idx].length) {
            pieces_.insert(pieces_.begin() + static_cast<ptrdiff_t>(idx + 1), new_piece);
            coalesce_adjacent(idx + 1);
        } else {
            // Split existing piece into left + new + right
            const Piece orig = pieces_[idx];
            const std::string_view sv = piece_view(orig);
            const size_t left_breaks = count_newlines(sv.substr(0, local_offset));
            const size_t right_breaks = orig.line_breaks - left_breaks;

            Piece left{
                .source = orig.source,
                .start = orig.start,
                .length = local_offset,
                .line_breaks = left_breaks,
            };
            Piece right{
                .source = orig.source,
                .start = orig.start + local_offset,
                .length = orig.length - local_offset,
                .line_breaks = right_breaks,
            };

            pieces_[idx] = left;
            pieces_.insert(pieces_.begin() + static_cast<ptrdiff_t>(idx + 1), new_piece);
            pieces_.insert(pieces_.begin() + static_cast<ptrdiff_t>(idx + 2), right);
        }
    }

    total_length_ += utf8.size();
    total_line_breaks_ += add_breaks;
    return true;
}

bool PieceTable::erase(size_t pos, size_t len) {
    if (pos > total_length_ || pos + len > total_length_) return false;
    if (len == 0) return true;

    const size_t end_pos = pos + len;
    std::vector<Piece> rebuilt;
    rebuilt.reserve(pieces_.size() + 2);

    size_t cursor = 0;
    size_t removed_breaks = 0;

    for (const Piece& p : pieces_) {
        const size_t p_start = cursor;
        const size_t p_end = cursor + p.length;
        cursor = p_end;

        if (p_end <= pos || p_start >= end_pos) {
            rebuilt.push_back(p);
            continue;
        }

        const std::string_view sv = piece_view(p);

        // Keep prefix if deletion starts inside this piece
        if (pos > p_start) {
            const size_t keep_len = pos - p_start;
            const size_t breaks = count_newlines(sv.substr(0, keep_len));
            rebuilt.push_back(Piece{
                .source = p.source,
                .start = p.start,
                .length = keep_len,
                .line_breaks = breaks,
            });
        }

        // Count deleted newlines in [max(p_start, pos), min(p_end, end_pos))
        const size_t del_lo = std::max(p_start, pos) - p_start;
        const size_t del_hi = std::min(p_end, end_pos) - p_start;
        removed_breaks += count_newlines(sv.substr(del_lo, del_hi - del_lo));

        // Keep suffix if deletion ends inside this piece
        if (end_pos < p_end) {
            const size_t suffix_off = end_pos - p_start;
            const size_t keep_len = p_end - end_pos;
            const size_t breaks = count_newlines(sv.substr(suffix_off, keep_len));
            rebuilt.push_back(Piece{
                .source = p.source,
                .start = p.start + suffix_off,
                .length = keep_len,
                .line_breaks = breaks,
            });
        }
    }

    pieces_ = std::move(rebuilt);
    total_length_ -= len;
    total_line_breaks_ -= removed_breaks;
    return true;
}

void PieceTable::coalesce_adjacent(size_t hint_idx) {
    if (hint_idx == 0 || hint_idx >= pieces_.size()) return;
    Piece& prev = pieces_[hint_idx - 1];
    Piece& curr = pieces_[hint_idx];
    if (prev.source == BufferSource::Add && curr.source == BufferSource::Add &&
        prev.start + prev.length == curr.start) {
        prev.length += curr.length;
        prev.line_breaks += curr.line_breaks;
        pieces_.erase(pieces_.begin() + static_cast<ptrdiff_t>(hint_idx));
    }
}

PieceTableStats PieceTable::stats() const noexcept {
    return PieceTableStats{
        .total_length = total_length_,
        .line_count = line_count(),
        .piece_count = pieces_.size(),
        .original_bytes = orig_buffer_.size(),
        .add_bytes = add_buffer_.size(),
    };
}

std::string PieceTable::get_text(size_t start, size_t len) const {
    if (start >= total_length_ || len == 0) return {};
    const size_t clamped_len = std::min(len, total_length_ - start);
    const size_t end_pos = start + clamped_len;

    std::string out;
    out.reserve(clamped_len);

    size_t cursor = 0;
    for (const Piece& p : pieces_) {
        const size_t p_start = cursor;
        const size_t p_end = cursor + p.length;
        cursor = p_end;

        if (p_end <= start) continue;
        if (p_start >= end_pos) break;

        const size_t slice_start = (start > p_start) ? (start - p_start) : 0;
        const size_t slice_end = (end_pos < p_end) ? (end_pos - p_start) : p.length;
        out.append(piece_view(p).substr(slice_start, slice_end - slice_start));
    }

    return out;
}

std::string PieceTable::get_line(size_t line_idx) const {
    if (line_idx >= line_count()) return {};

    size_t current_line = 0;
    std::string result;
    bool collecting = (line_idx == 0);

    for (const Piece& p : pieces_) {
        if (!collecting && current_line + p.line_breaks < line_idx) {
            current_line += p.line_breaks;
            continue;
        }

        const std::string_view sv = piece_view(p);
        size_t pos = 0;

        while (!collecting && pos < sv.size()) {
            const size_t nl = sv.find('\n', pos);
            if (nl == std::string_view::npos) {
                break;
            }
            ++current_line;
            pos = nl + 1;
            if (current_line == line_idx) {
                collecting = true;
            }
        }

        if (collecting) {
            const size_t nl = sv.find('\n', pos);
            if (nl == std::string_view::npos) {
                result.append(sv.substr(pos));
            } else {
                result.append(sv.substr(pos, nl - pos));
                break;
            }
        }
    }

    return result;
}

bool PieceTable::save_to_file(const std::string& path_utf8) const {
#ifdef _WIN32
    const std::wstring wide_path = utf8_to_wide(path_utf8);
    if (wide_path.empty()) return false;
    HANDLE hFile = CreateFileW(
        wide_path.c_str(),
        GENERIC_WRITE,
        0,
        nullptr,
        CREATE_ALWAYS,
        FILE_ATTRIBUTE_NORMAL,
        nullptr
    );
    if (hFile == INVALID_HANDLE_VALUE) return false;

    for (const Piece& p : pieces_) {
        const std::string_view sv = piece_view(p);
        size_t written_total = 0;
        while (written_total < sv.size()) {
            DWORD chunk_written = 0;
            const auto to_write = static_cast<DWORD>(std::min<size_t>(sv.size() - written_total, 1u << 24));
            if (!WriteFile(hFile, sv.data() + written_total, to_write, &chunk_written, nullptr)) {
                CloseHandle(hFile);
                return false;
            }
            written_total += chunk_written;
        }
    }
    CloseHandle(hFile);
    return true;
#else
    std::ofstream ofs(path_utf8, std::ios::binary | std::ios::trunc);
    if (!ofs.is_open()) return false;
    for (const Piece& p : pieces_) {
        const std::string_view sv = piece_view(p);
        ofs.write(sv.data(), static_cast<std::streamsize>(sv.size()));
    }
    return ofs.good();
#endif
}

} // namespace lw
