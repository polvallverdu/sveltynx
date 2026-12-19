// @sveltynx/audio-api's engine for the Windows desktop host's Node: audio-api.node, linked with the
// engine's static library (modules/audio-api/scripts/build-windows.cjs). audio-api.cjs is the module
// around it. As macos/audio-api.mm, which this follows.
//
//   create(listener) -> engine       listener(json, bytes?) hears what settles later
//   run(engine, json, bytes?) -> [json, bytes?]
//   destroy(engine)
//   sampleRate() -> the default output device's rate
//   renderedFrames() -> frames WASAPI took from the engine so far, for tests
//
// N-API comes from lynxtron.dll's import library, delay-loaded: the hook below binds it to whichever
// module of the process exports N-API, lynxtron.dll in Lynxtron or node.exe in plain Node.

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>

#include <delayimp.h>
#include <node_api.h>

#include <sveltynx_audio_api_windows.h>

#include <cstring>
#include <mutex>
#include <string>

namespace {

FARPROC WINAPI LoadHost(unsigned int event, DelayLoadInfo* info) {
    if (event != dliNotePreLoadLibrary || _stricmp(info->szDll, "lynxtron.dll") != 0) return nullptr;
    if (HMODULE lynxtron = GetModuleHandleW(L"lynxtron.dll")) return reinterpret_cast<FARPROC>(lynxtron);
    return reinterpret_cast<FARPROC>(GetModuleHandleW(nullptr));
}

}  // namespace

extern "C" const PfnDliHook __pfnDliNotifyHook2 = LoadHost;

namespace {

struct Engine {
    SveltynxAudioEngine* engine = nullptr;
    napi_threadsafe_function events = nullptr;
};

// The page runs its operations synchronously, on Lynx's thread, through the host's
// SveltynxDesktopSync module (sync.cc), while what settles is drained on Node's. The
// engine takes one caller at a time, so both hold this lock. `shared` is the engine they use.
std::mutex lock;
Engine* shared = nullptr;

#define CHECK(call)                                                                  \
    do {                                                                             \
        if ((call) != napi_ok) {                                                     \
            const napi_extended_error_info* info = nullptr;                          \
            napi_get_last_error_info(env, &info);                                    \
            bool pending = false;                                                    \
            napi_is_exception_pending(env, &pending);                                \
            if (!pending)                                                            \
                napi_throw_error(env, "ERR_AUDIO_API",                               \
                                 info && info->error_message ? info->error_message   \
                                                             : "N-API call failed"); \
            return nullptr;                                                          \
        }                                                                            \
    } while (0)

napi_value Fail(napi_env env, const char* message) {
    napi_throw_type_error(env, "ERR_INVALID_ARGUMENT", message);
    return nullptr;
}

/// The JSON as a string and, when there are some, the bytes as a Buffer of their own.
napi_value Pair(napi_env env, const char* json, size_t jsonSize, const uint8_t* bytes, size_t size) {
    napi_value pair, text;
    CHECK(napi_create_array_with_length(env, size ? 2 : 1, &pair));
    CHECK(napi_create_string_utf8(env, json, jsonSize, &text));
    CHECK(napi_set_element(env, pair, 0, text));
    if (size) {
        napi_value buffer;
        void* data = nullptr;
        CHECK(napi_create_buffer_copy(env, size, bytes, &data, &buffer));
        CHECK(napi_set_element(env, pair, 1, buffer));
    }
    return pair;
}

Engine* Unwrap(napi_env env, napi_value value) {
    Engine* engine = nullptr;
    napi_valuetype type;
    if (napi_typeof(env, value, &type) != napi_ok || type != napi_external ||
        napi_get_value_external(env, value, reinterpret_cast<void**>(&engine)) != napi_ok || !engine ||
        !engine->engine) {
        napi_throw_error(env, "ERR_AUDIO_API_CLOSED", "The audio engine is closed");
        return nullptr;
    }
    return engine;
}

void Close(Engine* engine) {
    std::lock_guard<std::mutex> held(lock);
    if (shared == engine) shared = nullptr;
    if (!engine->engine) return;
    // Stops every context first, so no thread wakes the engine after this.
    sveltynx_audio_engine_destroy(engine->engine);
    engine->engine = nullptr;
    napi_release_threadsafe_function(engine->events, napi_tsfn_abort);
}

/// On Node's thread, once for every wake-up: drains the engine and hands what settled to the listener.
void Deliver(napi_env env, napi_value listener, void* context, void*) {
    auto* engine = static_cast<Engine*>(context);
    if (!env) return;
    std::string json;
    std::string bytes;
    {
        std::lock_guard<std::mutex> held(lock);
        if (!engine->engine) return;
        const char* text;
        size_t textSize;
        const uint8_t* data;
        size_t dataSize;
        sveltynx_audio_engine_drain(engine->engine, &text, &textSize, &data, &dataSize);
        json.assign(text, textSize);
        bytes.assign(reinterpret_cast<const char*>(data), dataSize);
    }
    const size_t size = bytes.size();
    if (json == "[]") return;
    napi_value args[2], global, result;
    size_t count = size ? 2 : 1;
    if (napi_create_string_utf8(env, json.data(), json.size(), &args[0]) != napi_ok) return;
    if (size) {
        void* data = nullptr;
        if (napi_create_buffer_copy(env, size, bytes.data(), &data, &args[1]) != napi_ok) return;
    }
    napi_get_global(env, &global);
    napi_call_function(env, global, listener, count, args, &result);
}

void Wake(void* context) {
    auto* engine = static_cast<Engine*>(context);
    napi_call_threadsafe_function(engine->events, nullptr, napi_tsfn_nonblocking);
}

napi_value Create(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value listener;
    CHECK(napi_get_cb_info(env, info, &argc, &listener, nullptr, nullptr));
    napi_valuetype type;
    CHECK(napi_typeof(env, listener, &type));
    if (argc < 1 || type != napi_function) return Fail(env, "Expected a listener for the engine's events");

    auto* engine = new Engine();
    napi_value name;
    CHECK(napi_create_string_utf8(env, "sveltynx audio-api events", NAPI_AUTO_LENGTH, &name));
    if (napi_create_threadsafe_function(env, listener, nullptr, name, 0, 1, nullptr, nullptr, engine, Deliver,
                                        &engine->events) != napi_ok) {
        delete engine;
        napi_throw_error(env, "ERR_AUDIO_API", "Could not listen to the audio engine");
        return nullptr;
    }
    // What plays does not keep Node running by itself.
    napi_unref_threadsafe_function(env, engine->events);
    {
        std::lock_guard<std::mutex> held(lock);
        engine->engine = sveltynx_audio_engine_create_waking(Wake, engine);
        shared = engine;
    }

    napi_value external;
    CHECK(napi_create_external(
        env, engine,
        [](napi_env, void* data, void*) {
            auto* engine = static_cast<Engine*>(data);
            Close(engine);
            delete engine;
        },
        nullptr, &external));
    return external;
}

napi_value Run(napi_env env, napi_callback_info info) {
    size_t argc = 3;
    napi_value args[3];
    CHECK(napi_get_cb_info(env, info, &argc, args, nullptr, nullptr));
    if (argc < 2) return Fail(env, "Expected an engine and its operations");
    Engine* engine = Unwrap(env, args[0]);
    if (!engine) return nullptr;

    size_t length = 0;
    if (napi_get_value_string_utf8(env, args[1], nullptr, 0, &length) != napi_ok) {
        return Fail(env, "Expected the operations as JSON");
    }
    std::string json(length, '\0');
    CHECK(napi_get_value_string_utf8(env, args[1], json.data(), length + 1, &length));

    const uint8_t* bytes = nullptr;
    size_t size = 0;
    if (argc > 2) {
        napi_valuetype type;
        CHECK(napi_typeof(env, args[2], &type));
        bool isTyped = false;
        if (type != napi_undefined && type != napi_null) {
            CHECK(napi_is_typedarray(env, args[2], &isTyped));
            if (!isTyped) return Fail(env, "Expected the operations' bytes as a Uint8Array");
            napi_typedarray_type kind;
            void* data = nullptr;
            CHECK(napi_get_typedarray_info(env, args[2], &kind, &size, &data, nullptr, nullptr));
            if (kind != napi_uint8_array) return Fail(env, "Expected the operations' bytes as a Uint8Array");
            bytes = static_cast<const uint8_t*>(data);
        }
    }

    const char* answer;
    size_t answerSize;
    const uint8_t* answerBytes;
    size_t answerBytesSize;
    std::lock_guard<std::mutex> held(lock);
    if (!engine->engine) return Fail(env, "The audio engine is closed");
    sveltynx_audio_engine_run(engine->engine, json.data(), json.size(), bytes, size, &answer, &answerSize,
                              &answerBytes, &answerBytesSize);
    return Pair(env, answer, answerSize, answerBytes, answerBytesSize);
}

napi_value Destroy(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value arg;
    CHECK(napi_get_cb_info(env, info, &argc, &arg, nullptr, nullptr));
    Engine* engine = nullptr;
    if (argc == 1 && napi_get_value_external(env, arg, reinterpret_cast<void**>(&engine)) == napi_ok && engine) {
        Close(engine);
    }
    return nullptr;
}

napi_value SampleRate(napi_env env, napi_callback_info) {
    napi_value rate;
    CHECK(napi_create_double(env, sveltynx_audio_output_sample_rate(), &rate));
    return rate;
}

napi_value RenderedFrames(napi_env env, napi_callback_info) {
    napi_value frames;
    CHECK(napi_create_double(env, static_cast<double>(sveltynx_audio_rendered_frames()), &frames));
    return frames;
}

napi_value Init(napi_env env, napi_value exports) {
    const napi_property_descriptor properties[] = {
        {"create", nullptr, Create, nullptr, nullptr, nullptr, napi_enumerable, nullptr},
        {"run", nullptr, Run, nullptr, nullptr, nullptr, napi_enumerable, nullptr},
        {"destroy", nullptr, Destroy, nullptr, nullptr, nullptr, napi_enumerable, nullptr},
        {"sampleRate", nullptr, SampleRate, nullptr, nullptr, nullptr, napi_enumerable, nullptr},
        {"renderedFrames", nullptr, RenderedFrames, nullptr, nullptr, nullptr, napi_enumerable, nullptr},
    };
    CHECK(napi_define_properties(env, exports, sizeof(properties) / sizeof(*properties), properties));
    return exports;
}

}  // namespace

// For the host's SveltynxDesktopSync module, which finds it by name (GetProcAddress on audio-api.node):
// runs the page's operations on the shared engine and hands the answer to `reply` while it is valid.
// Returns 0, or 1 when there is no engine.
extern "C" __declspec(dllexport) int sveltynx_desktop_audio_run(
    const char* json, size_t jsonSize, const uint8_t* bytes, size_t size,
    void (*reply)(void* context, const char* json, size_t jsonSize, const uint8_t* bytes, size_t size),
    void* context) {
    std::lock_guard<std::mutex> held(lock);
    if (!shared || !shared->engine) return 1;
    const char* answer;
    size_t answerSize;
    const uint8_t* answerBytes;
    size_t answerBytesSize;
    sveltynx_audio_engine_run(shared->engine, json, jsonSize, bytes, size, &answer, &answerSize, &answerBytes,
                              &answerBytesSize);
    reply(context, answer, answerSize, answerBytes, answerBytesSize);
    return 0;
}

NAPI_MODULE(sveltynx_audio_api, Init)
