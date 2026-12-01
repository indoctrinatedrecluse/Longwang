#pragma once

#include <cstddef>
#include <string>
#include <string_view>

namespace lw {

/// Returns a JSON array string of relative file paths under root_path_utf8.
std::string list_workspace_files_json(std::string_view root_path_utf8, size_t max_files);

/// Multi-threaded C++23 search across workspace files; returns JSON report.
std::string search_workspace_json(
    std::string_view root_path_utf8,
    std::string_view query_utf8,
    bool case_sensitive,
    bool use_regex,
    size_t max_results
);

} // namespace lw
