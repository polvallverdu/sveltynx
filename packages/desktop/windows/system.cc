// Native modules of the Windows host, as macos/*.mm are on the Mac:
//
//   SecureStore          the Windows Credential Manager (generic credentials, DPAPI-protected per user);
//                        values with requireAuthentication ask Windows Hello before they are read.
//   LocalAuthentication  Windows Hello through UserConsentVerifier, over the app's window.
//   Clipboard            URLs as text, with the shell's UniformResourceLocatorW format beside it.
//   Crypto               MD2 and MD4 through CNG, which Node no longer has.
//   SveltynxDesktopSync  the Lynx native module that answers the page's synchronous calls (sync.cc).
//
// Callbacks are (error, json) as on the Mac (window-request.h).

#include <windows.h>

#include <bcrypt.h>
#include <node_api.h>
#include <wincred.h>
#include <winbio.h>
#include <wincrypt.h>

#include <UserConsentVerifierInterop.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Security.Credentials.UI.h>

#include <string>
#include <thread>
#include <vector>

#include "json.h"

namespace sveltynx::win {
void RegisterSyncModule();

namespace {
namespace ui = winrt::Windows::Security::Credentials::UI;

std::wstring Wide(const std::string& text) {
    if (text.empty()) return {};
    std::wstring out(MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), nullptr, 0), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), out.data(), (int)out.size());
    return out;
}

std::string Narrow(const wchar_t* text, size_t length) {
    if (!length) return {};
    std::string out(WideCharToMultiByte(CP_UTF8, 0, text, (int)length, nullptr, 0, nullptr, nullptr), '\0');
    WideCharToMultiByte(CP_UTF8, 0, text, (int)length, out.data(), (int)out.size(), nullptr, nullptr);
    return out;
}

std::string Quote(const std::string& text) {
    std::string out = "\"";
    for (const unsigned char c : text) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char escaped[8];
                    sprintf_s(escaped, "\\u%04x", c);
                    out += escaped;
                } else {
                    out += (char)c;
                }
        }
    }
    return out + "\"";
}

std::string Failure(const std::string& code, const std::string& message) {
    return "{\"error\":{\"code\":" + Quote(code) + ",\"message\":" + Quote(message) + "}}";
}

std::string ReadString(napi_env env, napi_value value) {
    size_t length = 0;
    if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return {};
    std::string text(length + 1, '\0');
    napi_get_value_string_utf8(env, value, text.data(), text.size(), &length);
    text.resize(length);
    return text;
}

napi_value Text(napi_env env, const std::string& text) {
    napi_value value;
    napi_create_string_utf8(env, text.data(), text.size(), &value);
    return value;
}

// --- Replies ----------------------------------------------------------------------------------------

struct Answer {
    std::string text;
    bool error;
};

void Deliver(napi_env env, napi_value callback, void*, void* data) {
    Answer* answer = static_cast<Answer*>(data);
    if (env && callback) {
        napi_value args[2], undefined;
        napi_get_undefined(env, &undefined);
        if (answer->error) {
            args[0] = Text(env, answer->text);
            args[1] = undefined;
        } else {
            napi_get_null(env, &args[0]);
            args[1] = Text(env, answer->text);
        }
        napi_call_function(env, undefined, callback, 2, args, nullptr);
    }
    delete answer;
}

/** The JavaScript callback of one request, callable once from any thread. */
class Reply {
 public:
    bool Read(napi_env env, napi_value value, const char* operation) {
        napi_valuetype type;
        if (napi_typeof(env, value, &type) != napi_ok || type != napi_function) return false;
        napi_value name;
        napi_create_string_utf8(env, operation, NAPI_AUTO_LENGTH, &name);
        if (napi_create_threadsafe_function(env, value, nullptr, name, 0, 1, nullptr, nullptr, nullptr, Deliver,
                                            &callback_) != napi_ok) {
            return false;
        }
        napi_unref_threadsafe_function(env, callback_);
        return true;
    }
    void Finish(const std::string& text, bool error = false) const {
        napi_call_threadsafe_function(callback_, new Answer{text, error}, napi_tsfn_blocking);
        napi_release_threadsafe_function(callback_, napi_tsfn_release);
    }

 private:
    napi_threadsafe_function callback_ = nullptr;
};

/** The request's JSON and its callback: (options, callback) or (window, options, callback). */
bool ReadRequest(napi_env env, napi_callback_info info, size_t count, const char* operation, HWND* window,
                 json::Value& request, Reply& reply) {
    napi_value args[3];
    size_t argc = count;
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != count) {
        napi_throw_type_error(env, nullptr, "Expected native options and a callback");
        return false;
    }
    if (window) {
        void* data = nullptr;
        size_t length = 0;
        bool buffer = false;
        if (napi_is_buffer(env, args[0], &buffer) == napi_ok && buffer &&
            napi_get_buffer_info(env, args[0], &data, &length) == napi_ok && length >= sizeof(HWND)) {
            const HWND hwnd = *static_cast<HWND*>(data);
            *window = IsWindow(hwnd) ? GetAncestor(hwnd, GA_ROOT) : nullptr;
        }
    }
    request = json::Parse(ReadString(env, args[count - 2]));
    if (request.type != json::Value::Object) {
        napi_throw_type_error(env, nullptr, "Expected native options as JSON");
        return false;
    }
    if (!reply.Read(env, args[count - 1], operation)) {
        napi_throw_type_error(env, nullptr, "Expected a native callback");
        return false;
    }
    return true;
}

// --- Windows Hello ----------------------------------------------------------------------------------

/** A window of this process for Windows Hello to sit over, when the caller gave none. */
HWND OwnWindow() {
    HWND found = GetForegroundWindow();
    DWORD process = 0;
    if (found) GetWindowThreadProcessId(found, &process);
    if (process == GetCurrentProcessId()) return found;
    found = nullptr;
    EnumWindows(
        [](HWND hwnd, LPARAM out) {
            DWORD owner = 0;
            GetWindowThreadProcessId(hwnd, &owner);
            if (owner != GetCurrentProcessId() || !IsWindowVisible(hwnd)) return TRUE;
            *reinterpret_cast<HWND*>(out) = hwnd;
            return FALSE;
        },
        reinterpret_cast<LPARAM>(&found));
    return found;
}

ui::UserConsentVerifierAvailability HelloAvailability() {
    // Waiting on WinRT is not allowed on the UI thread's single-threaded apartment, so a thread of
    // the multithreaded one asks.
    auto availability = ui::UserConsentVerifierAvailability::DeviceNotPresent;
    std::thread([&availability] {
        try {
            winrt::init_apartment(winrt::apartment_type::multi_threaded);
            availability = ui::UserConsentVerifier::CheckAvailabilityAsync().get();
        } catch (...) {
        }
        winrt::uninit_apartment();
    }).join();
    return availability;
}

winrt::Windows::Foundation::IAsyncOperation<ui::UserConsentVerificationResult> Verify(HWND window,
                                                                                    const std::string& message) {
    auto interop = winrt::get_activation_factory<ui::UserConsentVerifier, IUserConsentVerifierInterop>();
    winrt::Windows::Foundation::IAsyncOperation<ui::UserConsentVerificationResult> operation{nullptr};
    const winrt::hstring text(Wide(message.empty() ? std::string(" ") : message));
    winrt::check_hresult(interop->RequestVerificationForWindowAsync(
        window, static_cast<HSTRING>(winrt::get_abi(text)),
        winrt::guid_of<winrt::Windows::Foundation::IAsyncOperation<ui::UserConsentVerificationResult>>(),
        winrt::put_abi(operation)));
    return operation;
}

const char* ResultName(ui::UserConsentVerificationResult result) {
    switch (result) {
        case ui::UserConsentVerificationResult::DeviceNotPresent: return "not_available";
        case ui::UserConsentVerificationResult::NotConfiguredForUser: return "not_enrolled";
        case ui::UserConsentVerificationResult::DisabledByPolicy: return "not_available";
        case ui::UserConsentVerificationResult::DeviceBusy: return "system_cancel";
        case ui::UserConsentVerificationResult::RetriesExhausted: return "lockout";
        case ui::UserConsentVerificationResult::Canceled: return "user_cancel";
        default: return "unknown";
    }
}

bool HasBiometrics(WINBIO_BIOMETRIC_TYPE type) {
    WINBIO_UNIT_SCHEMA* units = nullptr;
    SIZE_T count = 0;
    if (FAILED(WinBioEnumBiometricUnits(type, &units, &count))) return false;
    if (units) WinBioFree(units);
    return count > 0;
}

bool authenticating = false;

napi_value LocalAuthentication(napi_env env, napi_callback_info info) {
    HWND window = nullptr;
    json::Value request;
    Reply reply;
    if (!ReadRequest(env, info, 3, "Sveltynx local authentication", &window, request, reply)) return nullptr;
    const std::string method = request.Get("method").text;
    if (method == "status") {
        // Expo's types: 1 fingerprint, 2 face. Windows Hello with neither still has a PIN: level 1.
        std::string types;
        if (HasBiometrics(WINBIO_TYPE_FINGERPRINT)) types += "1";
        if (HasBiometrics(WINBIO_TYPE_FACIAL_FEATURES)) types += std::string(types.empty() ? "" : ",") + "2";
        const bool hello = HelloAvailability() == ui::UserConsentVerifierAvailability::Available;
        const bool biometric = hello && !types.empty();
        reply.Finish(std::string("{\"hasHardware\":") + (types.empty() ? "false" : "true") + ",\"types\":[" + types +
                     "],\"isEnrolled\":" + (biometric ? "true" : "false") +
                     ",\"level\":" + (biometric ? "3" : hello ? "1" : "0") + "}");
        return nullptr;
    }
    if (method != "authenticate") {
        reply.Finish("Unknown local authentication method", true);
        return nullptr;
    }
    const std::string prompt = request.Get("promptMessage").text;
    if (prompt.empty()) {
        reply.Finish("Authentication requires a prompt message", true);
        return nullptr;
    }
    if (!window) {
        reply.Finish("{\"success\":false,\"error\":\"app_cancel\"}");
        return nullptr;
    }
    if (authenticating) {
        reply.Finish("{\"success\":false,\"error\":\"app_cancel\",\"warning\":\"Authentication is already in progress\"}");
        return nullptr;
    }
    try {
        // Windows Hello offers the PIN beside biometrics and cannot be told not to: disableDeviceFallback,
        // cancelLabel and fallbackLabel have no counterpart.
        authenticating = true;
        Verify(window, prompt)
            .Completed([reply](auto const& operation, winrt::Windows::Foundation::AsyncStatus status) {
                authenticating = false;
                if (status != winrt::Windows::Foundation::AsyncStatus::Completed) {
                    reply.Finish("{\"success\":false,\"error\":\"system_cancel\"}");
                    return;
                }
                const auto result = operation.GetResults();
                reply.Finish(result == ui::UserConsentVerificationResult::Verified
                                 ? std::string("{\"success\":true}")
                                 : std::string("{\"success\":false,\"error\":\"") + ResultName(result) + "\"}");
            });
    } catch (const winrt::hresult_error& failure) {
        authenticating = false;
        reply.Finish("Windows Hello could not start: " + winrt::to_string(failure.message()), true);
    }
    return nullptr;
}

// --- SecureStore: the Credential Manager --------------------------------------------------------------

std::wstring Target(const std::string& app, const std::string& service, const std::string& key) {
    // As the Mac names its items: the app's own, then the caller's service and key.
    return Wide("dev.sveltynx.store:" + std::to_string(app.size()) + ":" + app + ":" + service + ":" + key);
}

constexpr wchar_t kProtected[] = L"sveltynx:requireAuthentication";

std::string Store(const json::Value& request, HWND window) {
    const std::string app = request.Get("app").text, key = request.Get("key").text,
                      method = request.Get("method").text;
    const json::Value& options = request.Get("options");
    if (app.empty() || key.empty()) return Failure("ERR_INVALID_ARGUMENT", "Expected an app ID and a key");
    for (const char* name : {"keychainService", "accessGroup", "authenticationPrompt"}) {
        const auto& option = options.Get(name);
        if (option.type != json::Value::Null && option.type != json::Value::String) {
            return Failure("ERR_INVALID_ARGUMENT", std::string(name) + " must be a string");
        }
    }
    if (options.Get("accessGroup").type == json::Value::String) {
        return Failure("ERR_INVALID_ARGUMENT", "Windows has no Keychain access groups");
    }
    const auto& protection = options.Get("requireAuthentication");
    if (protection.type != json::Value::Null && protection.type != json::Value::Bool) {
        return Failure("ERR_INVALID_ARGUMENT", "requireAuthentication must be a boolean");
    }
    // keychainAccessible has no counterpart: credentials are the signed-in user's, sealed by DPAPI.
    const std::string service = options.Get("keychainService").type == json::Value::String
                                    ? options.Get("keychainService").text
                                    : "app";
    const std::wstring target = Target(app, service, key);

    if (method == "get") {
        PCREDENTIALW found = nullptr;
        if (!CredReadW(target.c_str(), CRED_TYPE_GENERIC, 0, &found)) {
            const DWORD error = GetLastError();
            return error == ERROR_NOT_FOUND ? "{\"value\":null}"
                                            : Failure("ERR_KEYCHAIN", "Credential Manager returned " + std::to_string(error));
        }
        bool locked = false;
        for (DWORD i = 0; i < found->AttributeCount; ++i) {
            if (!wcscmp(found->Attributes[i].Keyword, kProtected)) locked = true;
        }
        const std::string value(reinterpret_cast<const char*>(found->CredentialBlob), found->CredentialBlobSize);
        CredFree(found);
        if (locked) {
            try {
                const auto result = Verify(window, options.Get("authenticationPrompt").text).get();
                if (result != ui::UserConsentVerificationResult::Verified) {
                    return Failure("ERR_AUTHENTICATION", std::string("Windows Hello: ") + ResultName(result));
                }
            } catch (const winrt::hresult_error& failure) {
                return Failure("ERR_AUTHENTICATION", winrt::to_string(failure.message()));
            }
        }
        return "{\"value\":" + Quote(value) + "}";
    }
    if (method == "set") {
        const auto& value = request.Get("value");
        if (value.type != json::Value::String) return Failure("ERR_INVALID_ARGUMENT", "Expected a string value");
        if (value.text.size() > CRED_MAX_CREDENTIAL_BLOB_SIZE) {
            return Failure("ERR_INVALID_ARGUMENT", "The Credential Manager keeps values up to " +
                                                       std::to_string(CRED_MAX_CREDENTIAL_BLOB_SIZE) + " bytes");
        }
        const bool locked = protection.boolean;
        if (locked && HelloAvailability() != ui::UserConsentVerifierAvailability::Available) {
            return Failure("ERR_AUTHENTICATION", "Windows Hello is not set up");
        }
        const std::wstring user = Wide(key);
        CREDENTIAL_ATTRIBUTEW attribute{};
        attribute.Keyword = const_cast<wchar_t*>(kProtected);
        CREDENTIALW credential{};
        credential.Type = CRED_TYPE_GENERIC;
        credential.TargetName = const_cast<wchar_t*>(target.c_str());
        credential.UserName = const_cast<wchar_t*>(user.c_str());
        credential.CredentialBlob = reinterpret_cast<LPBYTE>(const_cast<char*>(value.text.data()));
        credential.CredentialBlobSize = (DWORD)value.text.size();
        credential.Persist = CRED_PERSIST_LOCAL_MACHINE;
        if (locked) {
            credential.AttributeCount = 1;
            credential.Attributes = &attribute;
        }
        if (!CredWriteW(&credential, 0)) {
            return Failure("ERR_KEYCHAIN", "Credential Manager returned " + std::to_string(GetLastError()));
        }
        return "{\"value\":null}";
    }
    if (method == "delete") {
        if (!CredDeleteW(target.c_str(), CRED_TYPE_GENERIC, 0) && GetLastError() != ERROR_NOT_FOUND) {
            return Failure("ERR_KEYCHAIN", "Credential Manager returned " + std::to_string(GetLastError()));
        }
        return "{\"value\":null}";
    }
    return Failure("ERR_METHOD_MISSING", "Unknown SecureStore method");
}

napi_value KeychainRequest(napi_env env, napi_callback_info info) {
    json::Value request;
    Reply reply;
    if (!ReadRequest(env, info, 2, "Sveltynx Credential Manager", nullptr, request, reply)) return nullptr;
    const HWND window = OwnWindow();
    // Off the UI thread: Windows Hello may ask, and waits for the answer.
    std::thread([request, reply, window] {
        winrt::init_apartment(winrt::apartment_type::multi_threaded);
        reply.Finish(Store(request, window));
        winrt::uninit_apartment();
    }).detach();
    return nullptr;
}

napi_value KeychainBiometrics(napi_env env, napi_callback_info) {
    napi_value result;
    napi_get_boolean(env, HelloAvailability() == ui::UserConsentVerifierAvailability::Available, &result);
    return result;
}

// --- Clipboard --------------------------------------------------------------------------------------

napi_value ReadClipboardURL(napi_env env, napi_callback_info) {
    std::string text;
    if (OpenClipboard(nullptr)) {
        const UINT shell = RegisterClipboardFormatW(L"UniformResourceLocatorW");
        HANDLE data = GetClipboardData(IsClipboardFormatAvailable(shell) ? shell : CF_UNICODETEXT);
        if (const auto* chars = data ? static_cast<const wchar_t*>(GlobalLock(data)) : nullptr) {
            text = Narrow(chars, wcslen(chars));
            GlobalUnlock(data);
        }
        CloseClipboard();
    }
    // A URL is a scheme, a colon and no spaces, as NSURL would take it.
    const size_t colon = text.find(':');
    const bool url = colon != std::string::npos && colon > 0 && text.find_first_of(" \t\r\n") == std::string::npos &&
                     isalpha((unsigned char)text[0]);
    napi_value result;
    if (url) result = Text(env, text);
    else napi_get_null(env, &result);
    return result;
}

bool Put(UINT format, const std::wstring& text) {
    HGLOBAL memory = GlobalAlloc(GMEM_MOVEABLE, (text.size() + 1) * sizeof(wchar_t));
    if (!memory) return false;
    memcpy(GlobalLock(memory), text.c_str(), (text.size() + 1) * sizeof(wchar_t));
    GlobalUnlock(memory);
    if (SetClipboardData(format, memory)) return true;
    GlobalFree(memory);
    return false;
}

napi_value WriteClipboardURL(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value value;
    napi_valuetype type;
    if (napi_get_cb_info(env, info, &argc, &value, nullptr, nullptr) != napi_ok || argc != 1 ||
        napi_typeof(env, value, &type) != napi_ok || type != napi_string) {
        napi_throw_type_error(env, nullptr, "Expected a URL string");
        return nullptr;
    }
    const std::wstring url = Wide(ReadString(env, value));
    bool written = false;
    if (OpenClipboard(nullptr)) {
        EmptyClipboard();
        written = Put(CF_UNICODETEXT, url) && Put(RegisterClipboardFormatW(L"UniformResourceLocatorW"), url);
        CloseClipboard();
    }
    napi_value result;
    napi_get_boolean(env, written, &result);
    return result;
}

// --- Crypto -----------------------------------------------------------------------------------------

napi_value LegacyDigest(napi_env env, napi_callback_info info) {
    napi_value args[2];
    size_t argc = 2;
    void* bytes = nullptr;
    size_t length = 0;
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 2 ||
        napi_get_buffer_info(env, args[1], &bytes, &length) != napi_ok || length > ULONG_MAX) {
        napi_throw_type_error(env, nullptr, "Expected an algorithm and a buffer up to 4 GiB");
        return nullptr;
    }
    const std::string name = ReadString(env, args[0]);
    const wchar_t* algorithm = name == "MD2" ? BCRYPT_MD2_ALGORITHM : name == "MD4" ? BCRYPT_MD4_ALGORITHM : nullptr;
    if (!algorithm) {
        napi_throw_type_error(env, nullptr, "Expected MD2 or MD4");
        return nullptr;
    }
    BCRYPT_ALG_HANDLE provider = nullptr;
    unsigned char digest[16];
    NTSTATUS status = BCryptOpenAlgorithmProvider(&provider, algorithm, nullptr, 0);
    if (BCRYPT_SUCCESS(status)) {
        status = BCryptHash(provider, nullptr, 0, static_cast<PUCHAR>(bytes), (ULONG)length, digest, sizeof(digest));
        BCryptCloseAlgorithmProvider(provider, 0);
    }
    if (!BCRYPT_SUCCESS(status)) {
        napi_throw_error(env, nullptr, "Windows could not compute the digest");
        return nullptr;
    }
    char encoded[32];
    DWORD size = sizeof(encoded);
    CryptBinaryToStringA(digest, sizeof(digest), CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF, encoded, &size);
    return Text(env, std::string(encoded, size));
}
}  // namespace

void RegisterSystemModule(napi_env env, napi_value exports) {
    const napi_property_descriptor methods[] = {
        {"localAuthentication", nullptr, LocalAuthentication, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"keychainRequest", nullptr, KeychainRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"keychainBiometrics", nullptr, KeychainBiometrics, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readClipboardURL", nullptr, ReadClipboardURL, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"writeClipboardURL", nullptr, WriteClipboardURL, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"legacyDigest", nullptr, LegacyDigest, nullptr, nullptr, nullptr, napi_default, nullptr},
    };
    napi_define_properties(env, exports, sizeof(methods) / sizeof(methods[0]), methods);
    RegisterSyncModule();
}
}  // namespace sveltynx::win
