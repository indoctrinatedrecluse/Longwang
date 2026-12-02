cmake_minimum_required(VERSION 3.25)
project(longwang_core LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)

# Fetch Wren 0.4.0 scripting VM
FetchContent_Declare(
  wren
  URL https://github.com/wren-lang/wren/archive/refs/tags/0.4.0.tar.gz
  DOWNLOAD_EXTRACT_TIMESTAMP TRUE
)
FetchContent_MakeAvailable(wren)

file(GLOB WREN_VM_SOURCES "${wren_SOURCE_DIR}/src/vm/*.c")
file(GLOB WREN_OPT_SOURCES "${wren_SOURCE_DIR}/src/optional/*.c")

add_library(wren_vm STATIC ${WREN_VM_SOURCES} ${WREN_OPT_SOURCES})
target_include_directories(wren_vm PUBLIC
  "${wren_SOURCE_DIR}/src/include"
  "${wren_SOURCE_DIR}/src/vm"
  "${wren_SOURCE_DIR}/src/optional"
)

add_library(longwang_core SHARED
  src/longwang_core.cpp
  src/piece_table.cpp
  src/wren_engine.cpp
  src/workspace_search.cpp
  src/conpty_terminal.cpp
  src/cpp_outline.cpp
)

target_include_directories(longwang_core PUBLIC
  "${CMAKE_CURRENT_SOURCE_DIR}/include"
)

target_link_libraries(longwang_core PRIVATE wren_vm)
if(WIN32)
  target_link_libraries(longwang_core PRIVATE crypt32 advapi32)
endif()

if(MSVC)
  target_compile_options(longwang_core PRIVATE /W4 /utf-8 /permissive-)
  target_compile_options(wren_vm PRIVATE /W0 /utf-8)
  target_compile_definitions(longwang_core PRIVATE _CRT_SECURE_NO_WARNINGS)
endif()

set_target_properties(longwang_core PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}"
  RUNTIME_OUTPUT_DIRECTORY_RELEASE "${CMAKE_BINARY_DIR}"
  RUNTIME_OUTPUT_DIRECTORY_DEBUG "${CMAKE_BINARY_DIR}"
)

# Sample modular native C++23 extension DLL loaded by Longwang Extension Manager
add_library(dragon_metrics_ext SHARED
  extensions/dragon_metrics_ext.cpp
)
if(MSVC)
  target_compile_options(dragon_metrics_ext PRIVATE /W4 /utf-8 /permissive-)
endif()
set_target_properties(dragon_metrics_ext PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/extensions"
  RUNTIME_OUTPUT_DIRECTORY_RELEASE "${CMAKE_BINARY_DIR}/extensions"
  RUNTIME_OUTPUT_DIRECTORY_DEBUG "${CMAKE_BINARY_DIR}/extensions"
)

enable_testing()
add_executable(longwang_core_tests tests/core_tests.cpp)
target_include_directories(longwang_core_tests PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/include")
target_link_libraries(longwang_core_tests PRIVATE longwang_core)
add_test(NAME longwang_core_tests COMMAND longwang_core_tests)

# Single-file SFX Windows Installer & Uninstaller Wizard
if(WIN32)
  add_executable(longwang_sfx WIN32 tools/longwang_sfx.cpp tools/longwang_sfx.rc)
  target_link_libraries(longwang_sfx PRIVATE comctl32 dwmapi shell32 ole32)
  if(MSVC)
    target_compile_options(longwang_sfx PRIVATE /W4 /utf-8 /permissive-)
  endif()
  set_target_properties(longwang_sfx PROPERTIES
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}"
    RUNTIME_OUTPUT_DIRECTORY_RELEASE "${CMAKE_BINARY_DIR}"
    RUNTIME_OUTPUT_DIRECTORY_DEBUG "${CMAKE_BINARY_DIR}"
  )
endif()
