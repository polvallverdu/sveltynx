// The Node side of controls.node: system appearance, window appearance, power and clipboard state.
// controls.cjs adds what Node itself can answer and exports the rest from here.

#include "overlay.h"

#include <dwmapi.h>
#include <node_api.h>

#include <string>
#include <vector>

namespace sveltynx::win {
std::vector<std::string> ElementTags();
void RegisterElements();
bool StartXaml();
const std::string& XamlError();
void RegisterWindowModule(napi_env env, napi_value exports);
void RegisterSystemModule(napi_env env, napi_value exports);
}  // namespace sveltynx::win

namespace {
using namespace sveltynx::win;

napi_value Undefined(napi_env env) {
    napi_value value;
    napi_get_undefined(env, &value);
    return value;
}

bool SystemDark() {
    DWORD light = 1, size = sizeof(light);
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
                 L"AppsUseLightTheme", RRF_RT_REG_DWORD, nullptr, &light, &size);
    return light == 0;
}

std::string choice = "system";

void ApplyTheme() {
    SetDarkTheme(choice == "dark" || (choice == "system" && SystemDark()));
    ForEachControl([](ControlView* view) { view->OnThemeChanged(); });
}

napi_value ReadAppearance(napi_env env, napi_callback_info) {
    napi_value settings, scheme, autoHide;
    napi_create_object(env, &settings);
    napi_create_string_utf8(env, SystemDark() ? "dark" : "light", NAPI_AUTO_LENGTH, &scheme);
    // Windows hides scroll bars unless "Always show scrollbars" is on in Accessibility settings.
    DWORD dynamic = 1, size = sizeof(dynamic);
    RegGetValueW(HKEY_CURRENT_USER, L"Control Panel\\Accessibility", L"DynamicScrollbars", RRF_RT_REG_DWORD, nullptr,
                 &dynamic, &size);
    napi_get_boolean(env, dynamic != 0, &autoHide);
    napi_set_named_property(env, settings, "colorScheme", scheme);
    napi_set_named_property(env, settings, "scrollbarAutoHide", autoHide);
    return settings;
}

napi_threadsafe_function appearanceListener = nullptr;
HWND settingsWindow = nullptr;

LRESULT CALLBACK SettingsProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam) {
    const bool colors = message == WM_SETTINGCHANGE && lparam &&
                        (!lstrcmpW(reinterpret_cast<LPCWSTR>(lparam), L"ImmersiveColorSet"));
    if (colors || message == WM_DWMCOLORIZATIONCOLORCHANGED || message == WM_THEMECHANGED) {
        ApplyTheme();
        if (appearanceListener) napi_call_threadsafe_function(appearanceListener, nullptr, napi_tsfn_nonblocking);
    }
    return DefWindowProcW(hwnd, message, wparam, lparam);
}

void DeliverAppearance(napi_env env, napi_value callback, void*, void*) {
    if (!env || !callback) return;
    napi_call_function(env, Undefined(env), callback, 0, nullptr, nullptr);
}

napi_value ObserveAppearance(napi_env env, napi_callback_info info) {
    size_t count = 1;
    napi_value value;
    napi_valuetype type;
    if (napi_get_cb_info(env, info, &count, &value, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_typeof(env, value, &type) != napi_ok || (type != napi_null && type != napi_function)) {
        napi_throw_type_error(env, nullptr, "Expected an appearance listener or null");
        return nullptr;
    }
    if (appearanceListener) {
        napi_release_threadsafe_function(appearanceListener, napi_tsfn_abort);
        appearanceListener = nullptr;
    }
    if (type == napi_function) {
        napi_value name;
        napi_create_string_utf8(env, "Sveltynx appearance", NAPI_AUTO_LENGTH, &name);
        napi_create_threadsafe_function(env, value, nullptr, name, 1, 1, nullptr, nullptr, nullptr, DeliverAppearance,
                                        &appearanceListener);
        napi_unref_threadsafe_function(env, appearanceListener);
        if (!settingsWindow) {
            // Broadcasts such as WM_SETTINGCHANGE only reach top-level windows, so this one is hidden, not message-only.
            WNDCLASSEXW type_info{sizeof(type_info)};
            type_info.lpfnWndProc = SettingsProc;
            type_info.hInstance = Module();
            type_info.lpszClassName = L"SveltynxSettings";
            RegisterClassExW(&type_info);
            settingsWindow = CreateWindowExW(WS_EX_TOOLWINDOW, L"SveltynxSettings", L"", WS_POPUP, 0, 0, 0, 0, nullptr,
                                             nullptr, Module(), nullptr);
        }
    }
    return nullptr;
}

/** The window behind a Lynxtron handle: a Buffer that holds its HWND. */
HWND ReadWindow(napi_env env, napi_value value) {
    void* data = nullptr;
    size_t length = 0;
    bool buffer = false;
    if (napi_is_buffer(env, value, &buffer) != napi_ok || !buffer ||
        napi_get_buffer_info(env, value, &data, &length) != napi_ok || length < sizeof(HWND)) {
        return nullptr;
    }
    HWND hwnd = *static_cast<HWND*>(data);
    return IsWindow(hwnd) ? GetAncestor(hwnd, GA_ROOT) : nullptr;
}

std::string ReadString(napi_env env, napi_value value) {
    size_t length = 0;
    if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return {};
    std::string text(length + 1, '\0');
    napi_get_value_string_utf8(env, value, text.data(), text.size(), &length);
    text.resize(length);
    return text;
}

napi_value SetWindowAppearance(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2];
    napi_get_cb_info(env, info, &count, args, nullptr, nullptr);
    HWND window = count == 2 ? ReadWindow(env, args[0]) : nullptr;
    if (!window) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window handle and an appearance");
        return nullptr;
    }
    choice = ReadString(env, args[1]);
    ApplyTheme();
    const BOOL dark = DarkTheme();
    DwmSetWindowAttribute(window, 20 /* DWMWA_USE_IMMERSIVE_DARK_MODE */, &dark, sizeof(dark));
    return nullptr;
}

napi_value ReadBattery(napi_env env, napi_callback_info) {
    SYSTEM_POWER_STATUS status{};
    GetSystemPowerStatus(&status);
    const bool battery = !(status.BatteryFlag & 128) && status.BatteryFlag != 255;
    const double level = battery && status.BatteryLifePercent <= 100 ? status.BatteryLifePercent / 100.0 : -1;
    // 0 unknown, 1 unplugged, 2 charging, 3 full, as expo-battery numbers them.
    int state = 0;
    if (battery) {
        if (status.BatteryFlag & 8) state = 2;
        else if (status.ACLineStatus == 0) state = 1;
        else if (status.ACLineStatus == 1) state = level >= 1 ? 3 : 2;
    }
    char json[160];
    sprintf_s(json, "{\"batteryLevel\":%g,\"batteryState\":%d,\"lowPowerMode\":%s}", level, state,
              status.SystemStatusFlag & 1 ? "true" : "false");
    napi_value result;
    napi_create_string_utf8(env, json, NAPI_AUTO_LENGTH, &result);
    return result;
}

napi_value ClipboardChangeCount(napi_env env, napi_callback_info) {
    napi_value result;
    napi_create_int64(env, GetClipboardSequenceNumber(), &result);
    return result;
}

int awakeCount = 0;

napi_value KeepDisplayAwake(napi_env env, napi_callback_info) {
    // Node and the window share this thread, so the thread's execution state is the app's.
    if (!SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED)) {
        napi_throw_error(env, nullptr, "Could not prevent display sleep");
        return nullptr;
    }
    napi_value result;
    napi_create_uint32(env, ++awakeCount, &result);
    return result;
}

napi_value AllowDisplaySleep(napi_env env, napi_callback_info) {
    SetThreadExecutionState(ES_CONTINUOUS);
    return Undefined(env);
}

napi_value PerformHaptic(napi_env env, napi_callback_info) {
    // Windows has no haptic engine for desktop apps; precision touchpads give no app feedback.
    return Undefined(env);
}

napi_value Elements(napi_env env, bool winui) {
    napi_value list;
    const std::vector<std::string> tags = winui ? ElementTags() : std::vector<std::string>();
    napi_create_array_with_length(env, tags.size(), &list);
    for (size_t i = 0; i < tags.size(); ++i) {
        napi_value tag;
        napi_create_string_utf8(env, tags[i].c_str(), tags[i].size(), &tag);
        napi_set_element(env, list, (uint32_t)i, tag);
    }
    return list;
}
}  // namespace

NAPI_MODULE_INIT() {
    const napi_property_descriptor methods[] = {
        {"readAppearance", nullptr, ReadAppearance, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"observeAppearance", nullptr, ObserveAppearance, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"setWindowAppearance", nullptr, SetWindowAppearance, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readBattery", nullptr, ReadBattery, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"clipboardChangeCount", nullptr, ClipboardChangeCount, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"keepDisplayAwake", nullptr, KeepDisplayAwake, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"allowDisplaySleep", nullptr, AllowDisplaySleep, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"performHaptic", nullptr, PerformHaptic, nullptr, nullptr, nullptr, napi_default, nullptr},
    };
    napi_define_properties(env, exports, sizeof(methods) / sizeof(methods[0]), methods);
    // WinUI starts on this thread, Lynxtron's UI thread. Without the Windows App Runtime the page
    // gets no native-winui-* elements and kit draws its own controls.
    const bool winui = StartXaml();
    if (winui) RegisterElements();
    napi_value status;
    napi_get_boolean(env, winui, &status);
    napi_set_named_property(env, exports, "winui", status);
    napi_value error;
    napi_create_string_utf8(env, XamlError().c_str(), NAPI_AUTO_LENGTH, &error);
    napi_set_named_property(env, exports, "winuiError", error);
    napi_set_named_property(env, exports, "elements", Elements(env, winui));
    RegisterWindowModule(env, exports);
    RegisterSystemModule(env, exports);
    ApplyTheme();
    return exports;
}
