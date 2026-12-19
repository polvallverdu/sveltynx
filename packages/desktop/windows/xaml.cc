#include "xaml.h"

#include <MddBootstrap.h>
#include <cstdarg>
#include <cstdio>
#include <share.h>
#include <WindowsAppSDK-VersionInfo.h>
#include <winrt/Microsoft.UI.Xaml.XamlTypeInfo.h>

namespace sveltynx::win {
void DebugLog(const char* format, ...) {
    static FILE* file = [] {
        const char* path = getenv("SVELTYNX_WINUI_LOG");
        FILE* out = nullptr;
        if (path) out = _fsopen(path, "a", _SH_DENYNO);
        return out;
    }();
    if (!file) return;
    va_list args;
    va_start(args, format);
    vfprintf(file, format, args);
    va_end(args);
    fputc('\n', file);
    fflush(file);
}
namespace {
namespace markup = winrt::Microsoft::UI::Xaml::Markup;

// The XAML Application of the process. Its metadata provider lets XAML find WinUI's control types,
// and its resources hold the Fluent styles and theme brushes.
struct App : xaml::ApplicationT<App, markup::IXamlMetadataProvider> {
    markup::IXamlType GetXamlType(winrt::Windows::UI::Xaml::Interop::TypeName const& type) {
        return provider_.GetXamlType(type);
    }
    markup::IXamlType GetXamlType(winrt::hstring const& name) { return provider_.GetXamlType(name); }
    winrt::com_array<markup::XmlnsDefinition> GetXmlnsDefinitions() { return provider_.GetXmlnsDefinitions(); }
    xaml::XamlTypeInfo::XamlControlsXamlMetaDataProvider provider_;
};

enum class State { Idle, Ready, Failed };
State state = State::Idle;
std::string error;
winrt::Microsoft::UI::Dispatching::DispatcherQueueController dispatcher{nullptr};
xaml::Hosting::WindowsXamlManager manager{nullptr};
winrt::com_ptr<App> app;

std::string Hex(HRESULT result) {
    char text[16];
    sprintf_s(text, "0x%08lx", static_cast<unsigned long>(result));
    return text;
}
}  // namespace

bool StartXaml() {
    if (state != State::Idle) return state == State::Ready;
    state = State::Failed;
    // An unpackaged process reaches the Windows App SDK framework package through the bootstrapper.
    const HRESULT boot = MddBootstrapInitialize2(WINDOWSAPPSDK_RELEASE_MAJORMINOR, WINDOWSAPPSDK_RELEASE_VERSION_TAG_W,
                                                 PACKAGE_VERSION{WINDOWSAPPSDK_RUNTIME_VERSION_UINT64},
                                                 MddBootstrapInitializeOptions_None);
    if (FAILED(boot)) {
        error = "The Windows App SDK 1.8 runtime is not installed (" + Hex(boot) +
                "). Install it with: winget install Microsoft.WindowsAppRuntime.1.8";
        return false;
    }
    try {
        winrt::init_apartment(winrt::apartment_type::single_threaded);
    } catch (const winrt::hresult_error&) {
        // Lynxtron already initialized COM on its UI thread.
    }
    try {
        dispatcher = winrt::Microsoft::UI::Dispatching::DispatcherQueueController::CreateOnCurrentThread();
        // The Application comes before the XAML manager, as in the Windows App SDK island samples.
        app = winrt::make_self<App>();
        manager = xaml::Hosting::WindowsXamlManager::InitializeForCurrentThread();
        app->Resources().MergedDictionaries().Append(controls::XamlControlsResources());
        state = State::Ready;
        DebugLog("xaml ready");
        return true;
    } catch (const winrt::hresult_error& failure) {
        error = "WinUI could not start: " + Utf8(failure.message()) + " (" + Hex(failure.code()) + ")";
        return false;
    }
}

const std::string& XamlError() { return error; }

winrt::Windows::Foundation::IInspectable Resource(const wchar_t* key) {
    if (!app) return nullptr;
    const auto name = winrt::box_value(winrt::hstring(key));
    for (const auto& dictionary : app->Resources().MergedDictionaries()) {
        if (dictionary.HasKey(name)) return dictionary.Lookup(name);
    }
    return app->Resources().HasKey(name) ? app->Resources().Lookup(name) : nullptr;
}

void Island::Create(HWND parent, const xaml::UIElement& content) {
    source_ = xaml::Hosting::DesktopWindowXamlSource();
    source_.Initialize(winrt::Microsoft::UI::GetWindowIdFromWindow(parent));
    root_ = xaml::Controls::Grid();
    // Transparent, so the page shows around the control's rounded corners.
    root_.Background(xaml::Media::SolidColorBrush(winrt::Microsoft::UI::Colors::Transparent()));
    root_.Children().Append(content);
    source_.Content(root_);
    root_.Loaded([root = root_](auto&&, auto&&) {
        auto xr = root.XamlRoot();
        DebugLog("loaded %.0fx%.0f hostVisible=%d scale=%.2f", root.ActualWidth(), root.ActualHeight(),
                 xr ? (int)xr.IsHostVisible() : -1, xr ? xr.RasterizationScale() : 0.0);
    });
    DebugLog("island created parent=%p bridge=%p", parent, Window());
}

void Island::Place(int x, int y, int width, int height) {
    if (!source_) return;
    source_.SiteBridge().MoveAndResize({x, y, std::max(width, 1), std::max(height, 1)});
    DebugLog("place %d,%d %dx%d", x, y, width, height);
    // Shown once placed, so it never appears at its initial empty size.
    if (!shown_) {
        shown_ = true;
        source_.SiteBridge().Show();
    }
}

void Island::Mica() {
    if (!source_) return;
    try {
        source_.SystemBackdrop(xaml::Media::MicaBackdrop());
    } catch (const winrt::hresult_error& failure) {
        DebugLog("mica: %s", Utf8(failure.message()).c_str());
    }
}

void Island::Close() {
    if (!source_) return;
    try {
        source_.Close();
    } catch (const winrt::hresult_error&) {
    }
    source_ = nullptr;
    root_ = nullptr;
}

void Island::Theme(bool dark) {
    if (root_) root_.RequestedTheme(dark ? xaml::ElementTheme::Dark : xaml::ElementTheme::Light);
}

bool Island::Focus() {
    if (!root_ || !root_.Children().Size()) return false;
    auto first = root_.Children().GetAt(0);
    if (auto control = first.try_as<xaml::Controls::Control>()) return control.Focus(xaml::FocusState::Programmatic);
    return false;
}

xaml::XamlRoot Island::Root() const { return root_ ? root_.XamlRoot() : nullptr; }

HWND Island::Window() const {
    return source_ ? winrt::Microsoft::UI::GetWindowFromWindowId(source_.SiteBridge().WindowId()) : nullptr;
}

}  // namespace sveltynx::win
