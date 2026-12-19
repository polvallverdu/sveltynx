#pragma once

// WinUI 3 inside Lynxtron. The Windows App SDK runtime is bootstrapped into the (unpackaged)
// Lynxtron process, a XAML Application supplies the Fluent control resources, and each control is a
// XAML island: a DesktopWindowXamlSource parented to the control's clip window.

#include "overlay.h"

#include <unknwn.h>
#undef GetCurrentTime
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.UI.Xaml.Interop.h>
#include <winrt/Microsoft.UI.h>
#include <winrt/Microsoft.UI.Content.h>
#include <winrt/Microsoft.UI.Dispatching.h>
#include <winrt/Microsoft.UI.Interop.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#include <winrt/Microsoft.UI.Xaml.Hosting.h>
#include <winrt/Microsoft.UI.Xaml.Input.h>
#include <winrt/Microsoft.UI.Xaml.Markup.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Shapes.h>

#include <string>

namespace sveltynx::win {
namespace xaml = winrt::Microsoft::UI::Xaml;
namespace controls = winrt::Microsoft::UI::Xaml::Controls;

/** Appends a line to the file SVELTYNX_WINUI_LOG names, if it names one. */
void DebugLog(const char* format, ...);
/** Starts WinUI on this thread once. False, with `Error()` saying why, when it cannot. */
bool StartXaml();
const std::string& XamlError();
/** A resource from the Fluent theme, such as "AccentButtonStyle". */
winrt::Windows::Foundation::IInspectable Resource(const wchar_t* key);

/** One XAML island in a clip window. */
class Island {
 public:
    void Create(HWND parent, const xaml::UIElement& content);
    void Place(int x, int y, int width, int height);
    void Close();
    void Theme(bool dark);
    /** Draws Mica behind the content, for window chrome: the window under it paints itself. */
    void Mica();
    bool Focus();
    xaml::XamlRoot Root() const;
    bool Ready() const { return source_ != nullptr; }
    HWND Window() const;

 private:
    xaml::Hosting::DesktopWindowXamlSource source_{nullptr};
    xaml::Controls::Grid root_{nullptr};
    bool shown_ = false;
};

/** A view whose control is one WinUI element in an island. */
class XamlView : public ControlView {
 public:
    using ControlView::ControlView;
    void OnDestroy() override {
        ControlView::OnDestroy();
        island_.Close();
        *alive_ = false;
    }
    void OnThemeChanged() override { island_.Theme(DarkTheme()); }

 protected:
    /** The WinUI element to host. */
    virtual xaml::UIElement Content() = 0;
    void Build() override {
        if (!StartXaml()) return;
        island_.Create(Clip(), Content());
        island_.Theme(DarkTheme());
    }
    void Place(int x, int y, int width, int height) override { island_.Place(x, y, width, height); }
    bool Focus() override { return island_.Focus(); }
    /** Wraps an event handler so it does nothing once the view is gone. */
    template <typename F>
    auto Guard(F&& handler) {
        return [alive = alive_, handler = std::forward<F>(handler)](auto&&... args) {
            if (*alive) handler(args...);
        };
    }
    Island island_;
    std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
    /** Set while a prop is applied, so the control's own change event is not reported back. */
    bool syncing_ = false;
};

inline winrt::hstring H(const std::string& text) { return winrt::hstring(Wide(text)); }

}  // namespace sveltynx::win
