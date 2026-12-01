#include "workspace_search.hpp"
#include "json_util.hpp"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cctype>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <regex>
#include <thread>
#include <unordered_set>
#include <vector>

namespace fs = std::filesystem;

namespace lw {

namespace {

bool is_ignored_dir(std::string_view name) {
    static const std::unordered_set<std::string_view> ignored = {
        ".git", "node_modules", "dist", "build", ".hutch",
        ".cottontail-tmp", "target", ".next", ".venv", "__pycache__",
        ".vs", ".idea", "out",
    };
    return ignored.contains(name);
}

bool is_likely_binary(std::string_view sample) {
    const size_t check_len = std::min<size_t>(sample.size(), 4096);
    for (size_t i = 0; i < check_len; ++i) {
        if (sample[i] == '\0') return true;
    }
    return false;
}

std::string normalize_slashes(std::string s) {
    std::replace(s.begin(), s.end(), '\\', '/');
    return s;
}

std::string to_lower_ascii(std::string_view sv) {
    std::string out(sv);
    for (char& ch : out) {
        ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    }
    return out;
}

std::string path_to_utf8(const fs::path& p) {
    const auto u8 = p.u8string();
    return std::string(reinterpret_cast<const char*>(u8.data()), u8.size());
}

fs::path utf8_to_path(std::string_view sv) {
    std::u8string u8(reinterpret_cast<const char8_t*>(sv.data()), sv.size());
    return fs::path(u8);
}

std::vector<fs::path> collect_files(const fs::path& root, size_t max_files) {
    std::vector<fs::path> files;
    std::error_code ec;
    if (!fs::exists(root, ec) || !fs::is_directory(root, ec)) {
        return files;
    }

    fs::recursive_directory_iterator it(
        root,
        fs::directory_options::skip_permission_denied,
        ec
    );
    fs::recursive_directory_iterator end;

    while (it != end && files.size() < max_files) {
        const fs::directory_entry& entry = *it;
        if (entry.is_directory(ec)) {
            const std::string name = path_to_utf8(entry.path().filename());
            if (is_ignored_dir(name)) {
                it.disable_recursion_pending();
            }
        } else if (entry.is_regular_file(ec)) {
            const auto sz = entry.file_size(ec);
            if (!ec && sz <= 4 * 1024 * 1024) {
                files.push_back(entry.path());
            }
        }
        it.increment(ec);
    }
    return files;
}

struct SearchMatch {
    std::string rel_path;
    size_t line;
    size_t col;
    std::string preview;
};

} // namespace

std::string list_workspace_files_json(std::string_view root_path_utf8, size_t max_files) {
    const fs::path root = utf8_to_path(root_path_utf8);
    const std::vector<fs::path> files = collect_files(root, max_files);

    std::vector<std::string> rels;
    rels.reserve(files.size());
    std::error_code ec;
    for (const auto& f : files) {
        const fs::path rel = fs::relative(f, root, ec);
        if (!ec) {
            rels.push_back(normalize_slashes(path_to_utf8(rel)));
        }
    }
    std::sort(rels.begin(), rels.end());

    std::string json = "[";
    for (size_t i = 0; i < rels.size(); ++i) {
        if (i > 0) json.push_back(',');
        json += json_quote(rels[i]);
    }
    json.push_back(']');
    return json;
}

std::string search_workspace_json(
    std::string_view root_path_utf8,
    std::string_view query_utf8,
    bool case_sensitive,
    bool use_regex,
    size_t max_results
) {
    const auto t0 = std::chrono::steady_clock::now();
    if (query_utf8.empty()) {
        return R"({"filesScanned":0,"matchesTotal":0,"elapsedMs":0,"matches":[]})";
    }

    const fs::path root = utf8_to_path(root_path_utf8);
    const std::vector<fs::path> files = collect_files(root, 8000);

    std::regex compiled_regex;
    if (use_regex) {
        try {
            auto flags = std::regex_constants::ECMAScript;
            if (!case_sensitive) flags |= std::regex_constants::icase;
            compiled_regex = std::regex(std::string(query_utf8), flags);
        } catch (const std::regex_error& e) {
            return std::string(R"({"filesScanned":0,"matchesTotal":0,"elapsedMs":0,"error":)")
                + json_quote(e.what()) + R"(,"matches":[]})";
        }
    }

    const std::string needle = case_sensitive ? std::string(query_utf8) : to_lower_ascii(query_utf8);

    std::atomic<size_t> next_file{0};
    std::atomic<size_t> files_scanned{0};
    std::atomic<size_t> matches_total{0};
    std::mutex results_mutex;
    std::vector<SearchMatch> matches;
    matches.reserve(std::min<size_t>(max_results, 256));

    const unsigned hw = std::thread::hardware_concurrency();
    const size_t num_threads = std::max<size_t>(1, std::min<size_t>(hw ? hw : 4, files.size()));

    {
        std::vector<std::jthread> workers;
        workers.reserve(num_threads);

        for (size_t t = 0; t < num_threads; ++t) {
            workers.emplace_back([&]() {
                std::error_code ec;
                while (true) {
                    if (matches_total.load(std::memory_order_relaxed) >= max_results) break;
                    const size_t idx = next_file.fetch_add(1, std::memory_order_relaxed);
                    if (idx >= files.size()) break;

                    const fs::path& fpath = files[idx];
                    std::ifstream ifs(fpath, std::ios::binary);
                    if (!ifs.is_open()) continue;

                    std::string content(
                        (std::istreambuf_iterator<char>(ifs)),
                        std::istreambuf_iterator<char>()
                    );
                    if (is_likely_binary(content)) continue;
                    files_scanned.fetch_add(1, std::memory_order_relaxed);

                    const std::string rel = normalize_slashes(path_to_utf8(fs::relative(fpath, root, ec)));
                    std::vector<SearchMatch> local_matches;

                    size_t line_num = 1;
                    size_t line_start = 0;
                    while (line_start <= content.size()) {
                        size_t line_end = content.find('\n', line_start);
                        if (line_end == std::string::npos) line_end = content.size();

                        std::string_view line_sv(content.data() + line_start, line_end - line_start);
                        if (!line_sv.empty() && line_sv.back() == '\r') {
                            line_sv.remove_suffix(1);
                        }

                        bool matched = false;
                        size_t col = 0;
                        if (use_regex) {
                            std::cmatch m;
                            if (std::regex_search(line_sv.data(), line_sv.data() + line_sv.size(), m, compiled_regex)) {
                                matched = true;
                                col = static_cast<size_t>(m.position(0)) + 1;
                            }
                        } else {
                            if (case_sensitive) {
                                const size_t pos = line_sv.find(needle);
                                if (pos != std::string_view::npos) {
                                    matched = true;
                                    col = pos + 1;
                                }
                            } else {
                                const std::string lower_line = to_lower_ascii(line_sv);
                                const size_t pos = lower_line.find(needle);
                                if (pos != std::string::npos) {
                                    matched = true;
                                    col = pos + 1;
                                }
                            }
                        }

                        if (matched) {
                            std::string preview(line_sv.substr(0, std::min<size_t>(line_sv.size(), 180)));
                            local_matches.push_back(SearchMatch{
                                .rel_path = rel,
                                .line = line_num,
                                .col = col,
                                .preview = std::move(preview),
                            });
                            if (local_matches.size() >= 32) break;
                        }

                        if (line_end == content.size()) break;
                        line_start = line_end + 1;
                        ++line_num;
                    }

                    if (!local_matches.empty()) {
                        std::lock_guard lock(results_mutex);
                        for (auto& m : local_matches) {
                            if (matches.size() >= max_results) break;
                            matches.push_back(std::move(m));
                            matches_total.fetch_add(1, std::memory_order_relaxed);
                        }
                    }
                }
            });
        }
    }

    std::sort(matches.begin(), matches.end(), [](const SearchMatch& a, const SearchMatch& b) {
        if (a.rel_path != b.rel_path) return a.rel_path < b.rel_path;
        return a.line < b.line;
    });

    const auto elapsed_ms = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now() - t0
    ).count();

    std::string out = "{";
    out += "\"filesScanned\":" + std::to_string(files_scanned.load());
    out += ",\"matchesTotal\":" + std::to_string(matches.size());
    out += ",\"elapsedMs\":" + std::to_string(elapsed_ms);
    out += ",\"matches\":[";
    for (size_t i = 0; i < matches.size(); ++i) {
        if (i > 0) out.push_back(',');
        out += "{\"path\":" + json_quote(matches[i].rel_path)
            + ",\"line\":" + std::to_string(matches[i].line)
            + ",\"col\":" + std::to_string(matches[i].col)
            + ",\"preview\":" + json_quote(matches[i].preview) + "}";
    }
    out += "]}";
    return out;
}

} // namespace lw
