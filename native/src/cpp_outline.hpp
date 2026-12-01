#pragma once

#include <string>
#include <string_view>

namespace lw {

/// Extracts C/C++ #includes, namespaces, types, concepts, and functions into JSON.
std::string cpp_outline_json(std::string_view source_utf8);

} // namespace lw
