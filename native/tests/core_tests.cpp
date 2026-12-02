#include "longwang_core.h"

#include <cassert>
#include <cstring>
#include <iostream>
#include <string>

static std::string take_str(const char* p) {
    std::string s = p ? p : "";
    lw_free_string(p);
    return s;
}

int main() {
    // 1. Piece Table insert/split/erase/line lookup
    void* pt = lw_pt_create("alpha\ngamma", 11);
    assert(pt != nullptr);
    assert(lw_pt_line_count(pt) == 2);
    assert(lw_pt_insert(pt, 6, "beta\n", 5) == 0);
    assert(lw_pt_line_count(pt) == 3);
    assert(take_str(lw_pt_get_text(pt, 0, 100)) == "alpha\nbeta\ngamma");
    assert(take_str(lw_pt_get_line(pt, 1)) == "beta");
    assert(lw_pt_erase(pt, 5, 5) == 0);
    assert(take_str(lw_pt_get_text(pt, 0, 100)) == "alpha\ngamma");
    lw_pt_destroy(pt);

    // 2. Wren VM evaluation & Editor transform
    std::string wren_res = take_str(lw_wren_eval(
        "System.print(\"Lines: %(Editor.lineCount)\")\n"
        "Editor.replaceAll(\"foo\", \"bar\")",
        "foo 1\nfoo 2"
    ));
    assert(wren_res.find("\"ok\":true") != std::string::npos);
    assert(wren_res.find("\"hasTransform\":true") != std::string::npos);
    assert(wren_res.find("bar 1\\nbar 2") != std::string::npos);

    // 3. C/C++ outline & include extraction
    const char* cpp_src =
        "#include <vector>\n"
        "#include \"piece_table.hpp\"\n"
        "namespace lw {\n"
        "class DragonEngine {\n"
        "  int ignite(int x) {\n"
        "    return x + 1;\n"
        "  }\n"
        "};\n"
        "}\n";
    std::string outline = take_str(lw_cpp_outline(cpp_src, std::strlen(cpp_src)));
    assert(outline.find("\"header\":\"vector\"") != std::string::npos);
    assert(outline.find("\"name\":\"DragonEngine\"") != std::string::npos);
    assert(outline.find("\"name\":\"ignite\"") != std::string::npos);

    // 4. DPAPI credential vault encrypt / decrypt roundtrip
    const char* secret = "sk-longwang-dragon-secret-123";
    std::string cipher = take_str(lw_dpapi_protect(secret, std::strlen(secret)));
    assert(!cipher.empty());
    assert(cipher != secret);
    std::string decrypted = take_str(lw_dpapi_unprotect(cipher.c_str()));
    assert(decrypted == secret);

    // 5. Win32 Registry read/write/delete & MachineGuid lookup
    const char* testSubkey = "Software\\Longwang\\TestRegProbe";
    assert(lw_reg_set_string(testSubkey, "ProbeVal", "DragonSeal050") == 0);
    assert(take_str(lw_reg_get_string(testSubkey, "ProbeVal")) == "DragonSeal050");
    assert(lw_reg_delete_value(testSubkey, "ProbeVal") == 0);
    assert(take_str(lw_reg_get_string(testSubkey, "ProbeVal")).empty());
    std::string mguid = take_str(lw_get_machine_guid());
    assert(!mguid.empty());

    std::cout << "All longwang_core C++23 tests passed!\n";
    return 0;
}
