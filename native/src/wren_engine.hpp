#pragma once

#include <string>
#include <string_view>

namespace lw {

struct WrenEvalResult {
    bool ok = false;
    std::string output;
    bool has_transform = false;
    std::string transformed_text;
    std::string error;
};

/// Evaluates a Wren script with a built-in `Editor` class bound to `buffer_text`.
WrenEvalResult eval_wren_script(std::string_view script_utf8, std::string_view buffer_text_utf8);

} // namespace lw
