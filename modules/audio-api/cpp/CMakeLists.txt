cmake_minimum_required(VERSION 3.22)
project(sveltynx_audio_api C CXX)

# The sound engine of react-native-audio-api (engine/, android/, ios/ and jsi/, copied by
# scripts/sync-engine.sh) with Sveltynx's bridge (sveltynx/) in place of React Native. On Android it is
# one shared library; on iOS a static one, for scripts/build-xcframework.sh.

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
string(APPEND CMAKE_CXX_FLAGS " -fexceptions -frtti -fno-omit-frame-pointer -fvisibility=hidden -fvisibility-inlines-hidden")
# Only the C and JNI functions are visible outside the library, so the linker can drop what nothing uses.
string(APPEND CMAKE_C_FLAGS " -fvisibility=hidden")

set(ENGINE ${CMAKE_CURRENT_SOURCE_DIR}/engine)
set(OURS ${CMAKE_CURRENT_SOURCE_DIR}/sveltynx)

file(GLOB_RECURSE ENGINE_SOURCES CONFIGURE_DEPENDS "${ENGINE}/audioapi/*.cpp" "${ENGINE}/audioapi/*.c")
# FFmpeg is not built; recording is @sveltynx/audio's; the thread guard is for upstream's debug builds.
list(FILTER ENGINE_SOURCES EXCLUDE REGEX ".*(FfmpegDecoder|AudioRecorderHostObject|AudioThreadGuard)\\.cpp$|.*miniaudio_lib(opus|vorbis)\\.c$")
file(GLOB DSP_SOURCES CONFIGURE_DEPENDS "${ENGINE}/audioapi/dsp/*.cpp" "${ENGINE}/audioapi/dsp/**/*.cpp")
set_source_files_properties(${DSP_SOURCES} "${ENGINE}/audioapi/utils/MiniaudioImplementation.cpp" "${OURS}/nodes/DynamicsCompressorNode.cpp" PROPERTIES COMPILE_FLAGS "-O3")
# What runs only when the page calls, not for each block of sound, is built for size.
file(GLOB_RECURSE COLD_SOURCES CONFIGURE_DEPENDS "${ENGINE}/audioapi/HostObjects/*.cpp" "${ENGINE}/audioapi/encoding/*.cpp"
  "${ENGINE}/audioapi/events/*.cpp" "${ENGINE}/audioapi/jsi/*.cpp")
list(APPEND COLD_SOURCES ${CMAKE_CURRENT_SOURCE_DIR}/jsi/jsi/jsi.cpp ${OURS}/Bridge.cpp ${OURS}/Runtime.cpp
  ${OURS}/nodes/DynamicsCompressorNodeHostObject.cpp ${OURS}/nodes/ProcessorNode.cpp)
set_source_files_properties(${COLD_SOURCES} PROPERTIES COMPILE_OPTIONS "-Oz")

set(SHARED_SOURCES
  ${ENGINE_SOURCES}
  ${CMAKE_CURRENT_SOURCE_DIR}/jsi/jsi/jsi.cpp
  ${OURS}/Runtime.cpp
  ${OURS}/Bridge.cpp
  ${OURS}/nodes/DynamicsCompressorNode.cpp
  ${OURS}/nodes/DynamicsCompressorNodeHostObject.cpp
  ${OURS}/nodes/ProcessorNode.cpp)

if(APPLE)
  set(PLATFORM ${CMAKE_CURRENT_SOURCE_DIR}/ios)
  file(GLOB_RECURSE PLATFORM_SOURCES CONFIGURE_DEPENDS "${PLATFORM}/audioapi/*.mm")
  # The lock screen and the microphone are @sveltynx/audio's.
  list(FILTER PLATFORM_SOURCES EXCLUDE REGEX ".*(SystemNotificationManager|IOSRecorderInput)\\.mm$")
  set_source_files_properties(${PLATFORM_SOURCES} ${OURS}/ios/Engine.mm PROPERTIES COMPILE_FLAGS "-fobjc-arc")
  add_library(sveltynx-audio-api STATIC ${SHARED_SOURCES} ${PLATFORM_SOURCES} ${OURS}/ios/Engine.mm)
else()
  set(PLATFORM ${CMAKE_CURRENT_SOURCE_DIR}/android)
  file(GLOB_RECURSE PLATFORM_SOURCES CONFIGURE_DEPENDS "${PLATFORM}/audioapi/*.cpp")
  # Newer Android functions are looked up when the library loads, and each call checks that it is there.
  set_source_files_properties(${PLATFORM_SOURCES} PROPERTIES COMPILE_FLAGS "-O3 -D__ANDROID_UNAVAILABLE_SYMBOLS_ARE_WEAK__ -Werror=unguarded-availability")
  add_library(sveltynx-audio-api SHARED
    ${SHARED_SOURCES}
    ${PLATFORM_SOURCES}
    ${OURS}/android/Processors.cpp
    ${OURS}/android/Engine.cpp
    ${OURS}/android/NativeFileInfo.cpp)
endif()

# The shims come first: they stand in for fbjni, React's header and the NativeFileInfo that needs fbjni.
target_include_directories(sveltynx-audio-api PRIVATE
  ${OURS}/shim
  ${ENGINE}
  ${PLATFORM}
  ${CMAKE_CURRENT_SOURCE_DIR}/jsi)

target_compile_definitions(sveltynx-audio-api PRIVATE
  RN_AUDIO_API_STATIC_EXTERNAL_LIBS_DISABLED=1
  RN_AUDIO_API_AUDIO_RECORDER_DISABLED=1
  MA_NO_LIBOPUS=1
  MA_NO_LIBVORBIS=1)
if(APPLE)
  # One build for the simulator has both kinds of chip.
  target_compile_options(sveltynx-audio-api PRIVATE -Wno-unused-command-line-argument
    "SHELL:-Xarch_arm64 -DHAVE_ARM_NEON_INTRINSICS=1" "SHELL:-Xarch_x86_64 -DHAVE_X86_SSE2=1")
elseif(CMAKE_SYSTEM_PROCESSOR MATCHES "aarch64|arm64")
  target_compile_definitions(sveltynx-audio-api PRIVATE HAVE_ARM_NEON_INTRINSICS=1)
elseif(CMAKE_SYSTEM_PROCESSOR MATCHES "x86_64|amd64")
  target_compile_definitions(sveltynx-audio-api PRIVATE HAVE_X86_SSE2=1)
endif()

if(APPLE)
  return()
endif()

# Oboe plays the sound. It is built here and linked in, as is the C++ library (c++_static), so the
# app gets one library and nothing that can clash with another package's copy.
# SVELTYNX_OBOE_SOURCE names a checkout to use instead of downloading one.
if(DEFINED SVELTYNX_OBOE_SOURCE)
  add_subdirectory(${SVELTYNX_OBOE_SOURCE} ${CMAKE_CURRENT_BINARY_DIR}/oboe)
else()
  include(FetchContent)
  FetchContent_Declare(oboe
    URL https://github.com/google/oboe/archive/refs/tags/1.11.2.tar.gz
    URL_HASH SHA256=fcd94c23221770dd720c458c0f49794c4adbb94568ccdf5aaa05a3bcb1e46bf6
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
  FetchContent_MakeAvailable(oboe)
endif()
target_link_libraries(sveltynx-audio-api oboe android log mediandk z)
target_link_options(sveltynx-audio-api PRIVATE "-Wl,--gc-sections" "-Wl,--exclude-libs,ALL")
# Google Play wants 16 KB pages from Android 15.
target_link_options(sveltynx-audio-api PRIVATE "-Wl,-z,max-page-size=16384")
