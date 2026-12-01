#include "wren_engine.hpp"

extern "C" {
#include <wren.h>
}

#include <cstring>
#include <format>
#include <string>

namespace lw {

namespace {

struct WrenContext {
    std::string buffer_text;
    std::string output;
    std::string error;
    bool has_transform = false;
};

void wren_write_fn(WrenVM* vm, const char* text) {
    auto* ctx = static_cast<WrenContext*>(wrenGetUserData(vm));
    if (ctx && text) {
        ctx->output.append(text);
    }
}

void wren_error_fn(WrenVM* vm, WrenErrorType type, const char* module, int line, const char* message) {
    auto* ctx = static_cast<WrenContext*>(wrenGetUserData(vm));
    if (!ctx) return;

    const char* mod_name = module ? module : "<wren>";
    const char* msg = message ? message : "unknown error";
    switch (type) {
        case WREN_ERROR_COMPILE:
            ctx->error += std::format("[{}:{}] Compile error: {}\n", mod_name, line, msg);
            break;
        case WREN_ERROR_RUNTIME:
            ctx->error += std::format("Runtime error: {}\n", msg);
            break;
        case WREN_ERROR_STACK_TRACE:
            ctx->error += std::format("  at [{}:{}] in {}\n", mod_name, line, msg);
            break;
    }
}

void editor_get_text(WrenVM* vm) {
    auto* ctx = static_cast<WrenContext*>(wrenGetUserData(vm));
    wrenEnsureSlots(vm, 1);
    if (ctx) {
        wrenSetSlotBytes(vm, 0, ctx->buffer_text.data(), ctx->buffer_text.size());
    } else {
        wrenSetSlotString(vm, 0, "");
    }
}

void editor_set_text(WrenVM* vm) {
    auto* ctx = static_cast<WrenContext*>(wrenGetUserData(vm));
    if (!ctx) return;
    int len = 0;
    const char* bytes = wrenGetSlotBytes(vm, 1, &len);
    if (bytes && len >= 0) {
        ctx->buffer_text.assign(bytes, static_cast<size_t>(len));
        ctx->has_transform = true;
    }
}

void editor_line_count(WrenVM* vm) {
    auto* ctx = static_cast<WrenContext*>(wrenGetUserData(vm));
    wrenEnsureSlots(vm, 1);
    if (!ctx) {
        wrenSetSlotDouble(vm, 0, 0);
        return;
    }
    size_t lines = 1;
    for (char c : ctx->buffer_text) {
        if (c == '\n') ++lines;
    }
    wrenSetSlotDouble(vm, 0, static_cast<double>(lines));
}

void editor_char_count(WrenVM* vm) {
    auto* ctx = static_cast<WrenContext*>(wrenGetUserData(vm));
    wrenEnsureSlots(vm, 1);
    wrenSetSlotDouble(vm, 0, ctx ? static_cast<double>(ctx->buffer_text.size()) : 0.0);
}

WrenForeignMethodFn bind_foreign_method(
    WrenVM* /*vm*/,
    const char* module,
    const char* class_name,
    bool is_static,
    const char* signature
) {
    if (module && std::strcmp(module, "main") == 0 &&
        class_name && std::strcmp(class_name, "Editor") == 0 && is_static) {
        if (std::strcmp(signature, "text") == 0) return editor_get_text;
        if (std::strcmp(signature, "setText(_)") == 0) return editor_set_text;
        if (std::strcmp(signature, "lineCount") == 0) return editor_line_count;
        if (std::strcmp(signature, "length") == 0) return editor_char_count;
    }
    return nullptr;
}

constexpr const char* kEditorPreamble = R"wren(
class Editor {
  foreign static text
  foreign static setText(value)
  foreign static lineCount
  foreign static length

  static lines { text.split("\n") }

  static replaceAll(from, to) {
    var updated = text.replace(from, to)
    setText(updated)
    return updated
  }

  static transformLines(fn) {
    var out = []
    var idx = 0
    for (line in lines) {
      out.add(fn.call(line, idx))
      idx = idx + 1
    }
    var joined = out.join("\n")
    setText(joined)
    return joined
  }
}
)wren";

} // namespace

WrenEvalResult eval_wren_script(std::string_view script_utf8, std::string_view buffer_text_utf8) {
    WrenContext ctx;
    ctx.buffer_text.assign(buffer_text_utf8);

    WrenConfiguration config;
    wrenInitConfiguration(&config);
    config.writeFn = wren_write_fn;
    config.errorFn = wren_error_fn;
    config.bindForeignMethodFn = bind_foreign_method;

    WrenVM* vm = wrenNewVM(&config);
    wrenSetUserData(vm, &ctx);

    WrenEvalResult result;

    if (wrenInterpret(vm, "main", kEditorPreamble) != WREN_RESULT_SUCCESS) {
        result.ok = false;
        result.output = std::move(ctx.output);
        result.error = ctx.error.empty() ? "Failed to initialize Editor Wren API" : std::move(ctx.error);
        wrenFreeVM(vm);
        return result;
    }

    std::string script_str(script_utf8);
    const WrenInterpretResult res = wrenInterpret(vm, "main", script_str.c_str());

    result.ok = (res == WREN_RESULT_SUCCESS);
    result.output = std::move(ctx.output);
    result.has_transform = ctx.has_transform;
    if (ctx.has_transform) {
        result.transformed_text = std::move(ctx.buffer_text);
    }
    result.error = std::move(ctx.error);

    wrenFreeVM(vm);
    return result;
}

} // namespace lw
