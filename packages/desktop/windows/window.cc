// Window chrome for @sveltynx/kit/win-ui: the NavigationView pane and the title bar, which the window
// draws instead of the page, as AppKit's sidebar and toolbar are on the Mac. While the pane shows,
// the window extends its content into a tall title bar over Mica, the pane is a WinUI NavigationView
// in an island on the left, and the Lynx view is moved to the right of it, below the title bar.

#include "xaml.h"

#include <commctrl.h>
#include <dwmapi.h>
#include <node_api.h>
#include <winrt/Microsoft.UI.Input.h>
#include <winrt/Microsoft.UI.Windowing.h>
#include <winrt/Windows.Graphics.h>

#include <vector>

#include "json.h"

namespace sveltynx::win {
namespace {
using winrt::Windows::Foundation::IInspectable;
namespace windowing = winrt::Microsoft::UI::Windowing;

// In DIPs, as Windows 11 apps size them.
constexpr double kTitleHeight = 48, kOpenPane = 280, kCompactPane = 48;
constexpr UINT_PTR kTopSubclass = 0x5c12, kViewSubclass = 0x5c13;

LRESULT CALLBACK TopProc(HWND, UINT, WPARAM, LPARAM, UINT_PTR, DWORD_PTR);
LRESULT CALLBACK ViewProc(HWND, UINT, WPARAM, LPARAM, UINT_PTR, DWORD_PTR);

xaml::Media::SolidColorBrush Clear() {
    return xaml::Media::SolidColorBrush(winrt::Microsoft::UI::Colors::Transparent());
}

class NavigationPane final : public ControlView {
 public:
    using ControlView::ControlView;
    ~NavigationPane() override { Uninstall(); }

    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        bool rebuild = false;
        if (Has(attrs, "items")) items_ = Str(attrs, "items"), rebuild = true;
        if (Has(attrs, "actions")) actions_ = Str(attrs, "actions"), rebuild = true;
        if (Has(attrs, "selected")) selected_ = Str(attrs, "selected");
        if (Has(attrs, "title")) title_ = Str(attrs, "title");
        if (installed_) {
            if (rebuild) Fill();
            Sync();
        }
    }
    void OnThemeChanged() override {
        if (!installed_) return;
        title_island_.Theme(DarkTheme());
        pane_island_.Theme(DarkTheme());
        ColorButtons();
    }

    /** Where the Lynx view goes while the pane shows, in the window's client pixels. */
    bool ViewPlace(RECT& place) const {
        if (!installed_ || closing_) return false;
        place = view_place_;
        return true;
    }
    void Layout();
    void Closing() {
        // The window is going: the Lynx view must not be resized again (macOS crashed doing that).
        closing_ = true;
    }

 private:
    bool Chrome() const override { return true; }
    void Build() override {}
    void Place(int, int, int, int) override {}
    void OnVisible(bool shown) override {
        // A page navigated away from stays mounted and hides its chrome, which comes back with it.
        // Not inside Lynx's callback: installing resizes the Lynx view.
        Defer(this, [this, shown] { shown ? Install() : Uninstall(); });
    }
    void OnDestroy() override {
        Uninstall();
        ControlView::OnDestroy();
    }

    void Install();
    void Uninstall();
    void Fill();
    void Sync();
    void ColorButtons();
    void Frame(const RECT& place);
    int Px(double dips) const { return (int)std::lround(dips * GetDpiForWindow(top_) / 96.0); }

    HWND top_ = nullptr, view_window_ = nullptr;
    bool installed_ = false, closing_ = false, open_ = true, syncing_ = false;
    RECT view_place_{};
    Island title_island_, pane_island_;
    controls::NavigationView nav_{nullptr};
    controls::TextBlock title_text_{nullptr};
    std::vector<std::pair<std::string, controls::NavigationViewItem>> entries_;
    std::string items_ = "[]", actions_ = "[]", selected_, title_;
    std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
};

void NavigationPane::Install() {
    if (installed_ || closing_ || !StartXaml()) return;
    view_window_ = Host();
    if (!view_window_) return;
    top_ = GetAncestor(view_window_, GA_ROOT);
    const auto id = winrt::Microsoft::UI::GetWindowIdFromWindow(top_);
    try {
        // A tall title bar drawn by the app, with the system's caption buttons over Mica.
        auto bar = windowing::AppWindow::GetFromWindowId(id).TitleBar();
        bar.ExtendsContentIntoTitleBar(true);
        bar.PreferredHeightOption(windowing::TitleBarHeightOption::Tall);
    } catch (const winrt::hresult_error& failure) {
        DebugLog("title bar: %s", Utf8(failure.message()).c_str());
    }
    const int mica = 2;  // DWMSBT_MAINWINDOW
    DwmSetWindowAttribute(top_, 38 /* DWMWA_SYSTEMBACKDROP_TYPE */, &mica, sizeof(mica));
    const MARGINS sheet = {-1, -1, -1, -1};
    DwmExtendFrameIntoClientArea(top_, &sheet);

    controls::Grid title;
    title.Background(Clear());
    title_text_ = controls::TextBlock();
    title_text_.Style(Resource(L"CaptionTextBlockStyle").as<xaml::Style>());
    title_text_.VerticalAlignment(xaml::VerticalAlignment::Center);
    title_text_.Margin(xaml::Thickness{16, 0, 0, 0});
    title.Children().Append(title_text_);
    title.IsHitTestVisible(false);
    title_island_.Create(top_, title);
    title_island_.Mica();

    nav_ = controls::NavigationView();
    nav_.PaneDisplayMode(controls::NavigationViewPaneDisplayMode::Left);
    nav_.IsBackButtonVisible(controls::NavigationViewBackButtonVisible::Collapsed);
    nav_.IsSettingsVisible(false);
    nav_.IsTitleBarAutoPaddingEnabled(false);
    nav_.OpenPaneLength(kOpenPane);
    nav_.CompactPaneLength(kCompactPane);
    nav_.IsPaneOpen(open_);
    // Mica shows through the pane, as in Windows 11's own apps.
    for (const wchar_t* key : {L"NavigationViewDefaultPaneBackground", L"NavigationViewExpandedPaneBackground",
                               L"NavigationViewContentBackground", L"NavigationViewContentGridBorderBrush"}) {
        nav_.Resources().Insert(winrt::box_value(key), Clear());
    }
    auto alive = alive_;
    nav_.ItemInvoked([this, alive](auto&&, controls::NavigationViewItemInvokedEventArgs const& args) {
        if (!*alive || syncing_) return;
        const auto container = args.InvokedItemContainer();
        if (!container) return;
        const auto tag = winrt::unbox_value_or<winrt::hstring>(container.Tag(), L"");
        const std::string id = Utf8(tag);
        if (id.rfind("action:", 0) == 0) TriggerEvent("action", Detail("id", id.substr(7)));
    });
    // Places are chosen by selection, whether by click, keyboard or UI Automation.
    nav_.SelectionChanged([this, alive](auto&&, controls::NavigationViewSelectionChangedEventArgs const& args) {
        if (!*alive || syncing_) return;
        const auto container = args.SelectedItemContainer();
        if (!container) return;
        const std::string id = Utf8(winrt::unbox_value_or<winrt::hstring>(container.Tag(), L""));
        if (id.rfind("action:", 0) == 0) {
            // Clicks invoke actions without selecting them; UI Automation and the keyboard can still
            // select one. It runs, and the selection goes back to the current place.
            TriggerEvent("action", Detail("id", id.substr(7)));
            Defer(this, [this, alive] {
                if (*alive) Sync();
            });
            return;
        }
        if (id.empty() || id == selected_) return;
        selected_ = id;
        TriggerEvent("select", Detail("id", id));
    });
    auto resized = [this, alive](auto&&, auto&&) {
        if (!*alive || !nav_) return;
        open_ = nav_.IsPaneOpen();
        Layout();
    };
    nav_.PaneOpening(resized);
    nav_.PaneClosing(resized);
    pane_island_.Create(top_, nav_);
    pane_island_.Mica();

    SetWindowSubclass(top_, TopProc, kTopSubclass, reinterpret_cast<DWORD_PTR>(this));
    SetWindowSubclass(view_window_, ViewProc, kViewSubclass, reinterpret_cast<DWORD_PTR>(this));
    installed_ = true;
    title_island_.Theme(DarkTheme());
    pane_island_.Theme(DarkTheme());
    ColorButtons();
    Fill();
    Sync();
    Layout();
}

void NavigationPane::Uninstall() {
    if (!installed_) return;
    installed_ = false;
    if (IsWindow(top_)) RemoveWindowSubclass(top_, TopProc, kTopSubclass);
    if (IsWindow(view_window_)) RemoveWindowSubclass(view_window_, ViewProc, kViewSubclass);
    entries_.clear();
    nav_ = nullptr;
    title_text_ = nullptr;
    title_island_.Close();
    pane_island_.Close();
    if (closing_ || !IsWindow(top_)) return;
    try {
        auto bar = windowing::AppWindow::GetFromWindowId(winrt::Microsoft::UI::GetWindowIdFromWindow(top_)).TitleBar();
        bar.ExtendsContentIntoTitleBar(false);
    } catch (const winrt::hresult_error&) {
    }
    if (IsWindow(view_window_)) {
        RECT client;
        GetClientRect(top_, &client);
        SetWindowPos(view_window_, nullptr, 0, 0, client.right, client.bottom, SWP_NOZORDER | SWP_NOACTIVATE);
        Frame(client);
    }
}

void NavigationPane::Frame(const RECT& place) {
    // Lynx lays the page out at its own frame, in DIPs, which Lynxtron keeps at the window's size.
    const double scale = GetDpiForWindow(top_) / 96.0;
    lynx_view_set_frame(view_, (float)(place.left / scale), (float)(place.top / scale),
                        (float)((place.right - place.left) / scale), (float)((place.bottom - place.top) / scale));
}

void NavigationPane::Layout() {
    if (!installed_ || closing_ || !IsWindow(top_) || !IsWindow(view_window_)) return;
    RECT client;
    GetClientRect(top_, &client);
    const int title = Px(kTitleHeight), pane = Px(open_ ? kOpenPane : kCompactPane);
    int buttons = 0;
    try {
        buttons = windowing::AppWindow::GetFromWindowId(winrt::Microsoft::UI::GetWindowIdFromWindow(top_))
                      .TitleBar()
                      .RightInset();
    } catch (const winrt::hresult_error&) {
    }
    // Mica runs under the caption buttons too; the system draws them, in windows kept above the islands.
    title_island_.Place(0, 0, std::max(1L, client.right), title);
    std::vector<HWND> system;  // Collected first: raising one reorders the siblings being walked.
    for (HWND child = GetWindow(top_, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
        wchar_t name[64] = {};
        GetClassNameW(child, name, 64);
        if (!wcscmp(name, L"ReunionWindowingCaptionControls") || !wcscmp(name, L"InputNonClientPointerSource")) {
            system.push_back(child);
        }
    }
    for (HWND child : system) SetWindowPos(child, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    pane_island_.Place(0, title, pane, std::max(1L, client.bottom - title));
    view_place_ = {pane, title, std::max(pane + 1L, client.right), std::max(title + 1L, client.bottom)};
    SetWindowPos(view_window_, nullptr, view_place_.left, view_place_.top, view_place_.right - view_place_.left,
                 view_place_.bottom - view_place_.top, SWP_NOZORDER | SWP_NOACTIVATE);
    Frame(view_place_);
    try {
        // The title strip drags the window, though an island lies over it.
        const winrt::Windows::Graphics::RectInt32 caption{0, 0, std::max(1L, client.right - buttons), title};
        winrt::Microsoft::UI::Input::InputNonClientPointerSource::GetForWindowId(
            winrt::Microsoft::UI::GetWindowIdFromWindow(top_))
            .SetRegionRects(winrt::Microsoft::UI::Input::NonClientRegionKind::Caption, {caption});
    } catch (const winrt::hresult_error& failure) {
        DebugLog("caption: %s", Utf8(failure.message()).c_str());
    }
}

void NavigationPane::Fill() {
    if (!nav_) return;
    syncing_ = true;
    entries_.clear();
    nav_.MenuItems().Clear();
    nav_.FooterMenuItems().Clear();
    auto item = [this](const json::Value& value, const std::string& prefix) {
        controls::NavigationViewItem entry;
        const std::string id = value.Get("id").text;
        entry.Content(winrt::box_value(H(value.Get("label").text)));
        entry.Tag(winrt::box_value(H(prefix + id)));
        const std::string glyph = value.Get("glyph").text;
        if (!glyph.empty()) {
            controls::FontIcon icon;
            icon.Glyph(H(glyph));
            entry.Icon(icon);
        }
        if (prefix.empty()) entries_.push_back({id, entry});
        else entry.SelectsOnInvoked(false);  // An action is not a place: the selection stays.
        return entry;
    };
    for (const json::Value& value : json::Parse(items_).items) {
        if (value.Get("items").type == json::Value::Array) {
            controls::NavigationViewItemHeader header;
            header.Content(winrt::box_value(H(value.Get("title").text)));
            nav_.MenuItems().Append(header);
            for (const json::Value& child : value.Get("items").items) nav_.MenuItems().Append(item(child, ""));
        } else {
            nav_.MenuItems().Append(item(value, ""));
        }
    }
    for (const json::Value& value : json::Parse(actions_).items) nav_.FooterMenuItems().Append(item(value, "action:"));
    syncing_ = false;
}

void NavigationPane::Sync() {
    if (!nav_) return;
    syncing_ = true;
    title_text_.Text(H(title_));
    IInspectable chosen{nullptr};
    for (const auto& [id, entry] : entries_)
        if (id == selected_) chosen = entry;
    nav_.SelectedItem(chosen);
    syncing_ = false;
}

void NavigationPane::ColorButtons() {
    try {
        auto bar = windowing::AppWindow::GetFromWindowId(winrt::Microsoft::UI::GetWindowIdFromWindow(top_)).TitleBar();
        const auto clear = winrt::Microsoft::UI::Colors::Transparent();
        const auto ink = DarkTheme() ? winrt::Microsoft::UI::Colors::White() : winrt::Microsoft::UI::Colors::Black();
        bar.ButtonBackgroundColor(clear);
        bar.ButtonInactiveBackgroundColor(clear);
        bar.ButtonForegroundColor(ink);
        bar.ButtonHoverForegroundColor(ink);
        bar.ButtonHoverBackgroundColor(winrt::Windows::UI::ColorHelper::FromArgb(DarkTheme() ? 24 : 16, 128, 128, 128));
    } catch (const winrt::hresult_error&) {
    }
}

LRESULT CALLBACK TopProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam, UINT_PTR, DWORD_PTR data) {
    auto* pane = reinterpret_cast<NavigationPane*>(data);
    switch (message) {
        case WM_CLOSE:
        case WM_DESTROY:
            pane->Closing();
            break;
        case WM_NCDESTROY:
            RemoveWindowSubclass(hwnd, TopProc, kTopSubclass);
            break;
        case WM_SIZE:
        case WM_DPICHANGED: {
            const LRESULT result = DefSubclassProc(hwnd, message, wparam, lparam);
            pane->Layout();
            return result;
        }
    }
    return DefSubclassProc(hwnd, message, wparam, lparam);
}

LRESULT CALLBACK ViewProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam, UINT_PTR, DWORD_PTR data) {
    if (message == WM_WINDOWPOSCHANGING) {
        // Lynxtron sizes its view to the whole window; while the pane shows, it keeps beside it.
        RECT place;
        auto* pos = reinterpret_cast<WINDOWPOS*>(lparam);
        if (reinterpret_cast<NavigationPane*>(data)->ViewPlace(place)) {
            pos->x = place.left;
            pos->y = place.top;
            pos->cx = place.right - place.left;
            pos->cy = place.bottom - place.top;
            pos->flags &= ~(SWP_NOMOVE | SWP_NOSIZE);
        }
    } else if (message == WM_NCDESTROY) {
        RemoveWindowSubclass(hwnd, ViewProc, kViewSubclass);
    }
    return DefSubclassProc(hwnd, message, wparam, lparam);
}

lynx_native_view_t* CreatePane(void* view) { return (new NavigationPane(view))->native_view(); }

void OnLynxView(lynx_extension_module_t*, lynx_view_t* view) {
    lynx_view_register_native_view(view, "native-winui-navigation-view", CreatePane, view);
}

lynx_extension_module_t* CreateModule(void* opaque) {
    lynx_extension_module_t* module = lynx_extension_module_create(opaque);
    lynx_extension_module_bind_lynx_view_create(module, OnLynxView);
    return module;
}
}  // namespace

std::vector<std::string> WindowElementTags() { return {"native-winui-navigation-view"}; }

void RegisterWindowElements() {
    lynx_env_register_extension_module("SveltynxWinUIWindow", CreateModule, false, nullptr);
}

void RegisterWindowModule(napi_env, napi_value) {}
}  // namespace sveltynx::win
