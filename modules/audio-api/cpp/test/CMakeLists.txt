# The engine's own test suite, and Sveltynx's tests of its additions, as one Android program.
# scripts/test-android.sh builds it with the NDK and runs it on a phone or an emulator.
cmake_minimum_required(VERSION 3.22)
project(sveltynx_audio_api_tests CXX C)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(CPP ${CMAKE_CURRENT_SOURCE_DIR}/..)
set(ENGINE ${CPP}/engine)
set(OURS ${CPP}/sveltynx)

include(FetchContent)
FetchContent_Declare(googletest URL https://github.com/google/googletest/archive/3983f67e32fb3e9294487b9d4f9586efa6e5d088.zip DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
FetchContent_MakeAvailable(googletest)

file(GLOB_RECURSE SOURCES CONFIGURE_DEPENDS "${ENGINE}/audioapi/*.cpp")
# Of the glue to JavaScript, the tests use two files only.
list(FILTER SOURCES EXCLUDE REGEX ".*/audioapi/HostObjects/.*\\.cpp$")
list(APPEND SOURCES "${ENGINE}/audioapi/HostObjects/utils/JsEnumParser.cpp" "${ENGINE}/audioapi/HostObjects/sources/AudioBufferHostObject.cpp")
list(FILTER SOURCES EXCLUDE REGEX ".*/(AudioThreadGuard|FfmpegDecoder|JsiPromise)\\.cpp$")
file(GLOB_RECURSE LIBRARIES CONFIGURE_DEPENDS "${ENGINE}/audioapi/libs/*.c")
list(FILTER LIBRARIES EXCLUDE REGEX ".*miniaudio_lib(opus|vorbis)\\.c$")
file(GLOB PLATFORM CONFIGURE_DEPENDS "${CPP}/android/audioapi/android/*.cpp" "${CPP}/android/audioapi/android/core/utils/*.cpp")
set_source_files_properties(${PLATFORM} PROPERTIES COMPILE_FLAGS "-D__ANDROID_UNAVAILABLE_SYMBOLS_ARE_WEAK__")

add_compile_definitions(RN_AUDIO_API_TEST=1 RN_AUDIO_API_STATIC_EXTERNAL_LIBS_DISABLED=1 MA_NO_LIBOPUS=1 MA_NO_LIBVORBIS=1)
add_library(engine STATIC ${SOURCES} ${LIBRARIES} ${PLATFORM} ${CPP}/jsi/jsi/jsi.cpp
  ${OURS}/android/NativeFileInfo.cpp ${OURS}/nodes/DynamicsCompressorNode.cpp)
# The shims come first: they stand in for fbjni, and for the NativeFileInfo that needs it.
target_include_directories(engine PUBLIC ${OURS}/shim ${ENGINE} ${CPP}/android ${CPP}/jsi ${OURS}
  ${gtest_SOURCE_DIR}/include ${gmock_SOURCE_DIR}/include)
target_link_libraries(engine PUBLIC mediandk android log z)

file(GLOB_RECURSE TESTS CONFIGURE_DEPENDS "${ENGINE}/test/src/*.cpp" "${CMAKE_CURRENT_SOURCE_DIR}/*Test.cpp")
add_executable(tests ${TESTS} ${ENGINE}/audioapi/utils/AudioThreadGuard.cpp)
target_link_libraries(tests engine GTest::gtest_main GTest::gmock)
