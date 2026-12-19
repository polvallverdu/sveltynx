#include "overlay.h"
#include "xaml.h"

#include <memory>
#include <set>

namespace sveltynx::win {
namespace {
std::set<ControlView*>& Views() {
    static std::set<ControlView*> views;
    return views;
}

bool dark_theme = false;

LRESULT CALLBACK ClipProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam) {
    switch (message) {
        case WM_NCHITTEST:
            // Only the island takes the mouse: the clip window's own area reaches the page.
            return HTTRANSPARENT;
        case WM_ERASEBKGND:
            return 1;
    }
    return DefWindowProcW(hwnd, message, wparam, lparam);
}

const wchar_t* ClipClass() {
    static ATOM atom = [] {
        WNDCLASSEXW type{sizeof(type)};
        type.lpfnWndProc = ClipProc;
        type.hInstance = Module();
        type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
        type.lpszClassName = L"SveltynxControlClip";
        return RegisterClassExW(&type);
    }();
    return atom ? L"SveltynxControlClip" : nullptr;
}

constexpr UINT kDeferred = WM_APP + 0x40;

LRESULT CALLBACK DeferProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam) {
    if (message == kDeferred) {
        std::unique_ptr<std::function<void()>> work(reinterpret_cast<std::function<void()>*>(lparam));
        (*work)();
        return 0;
    }
    return DefWindowProcW(hwnd, message, wparam, lparam);
}

HWND DeferWindow() {
    static HWND window = [] {
        WNDCLASSEXW type{sizeof(type)};
        type.lpfnWndProc = DeferProc;
        type.hInstance = Module();
        type.lpszClassName = L"SveltynxDeferred";
        RegisterClassExW(&type);
        return CreateWindowExW(0, L"SveltynxDeferred", L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, Module(), nullptr);
    }();
    return window;
}
}  // namespace

HINSTANCE Module() {
    HMODULE module = nullptr;
    GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                       reinterpret_cast<LPCWSTR>(&Module), &module);
    return module;
}

bool DarkTheme() { return dark_theme; }

void SetDarkTheme(bool dark) {
    dark_theme = dark;
    ForEachControl([](ControlView* view) { view->OnThemeChanged(); });
}

void ForEachControl(const std::function<void(ControlView*)>& visit) {
    const std::set<ControlView*> copy = Views();
    for (ControlView* view : copy)
        if (Views().count(view)) visit(view);
}

void Defer(ControlView* view, std::function<void()> work) {
    auto* task = new std::function<void()>([view, work = std::move(work)] {
        if (!view || Views().count(view)) work();
    });
    if (!PostMessageW(DeferWindow(), kDeferred, 0, reinterpret_cast<LPARAM>(task))) delete task;
}

HWND TopWindow(HWND host) { return host ? GetAncestor(host, GA_ROOT) : nullptr; }

ControlView::ControlView(void* view) : view_(static_cast<lynx_view_t*>(view)) { Views().insert(this); }

ControlView::~ControlView() { Views().erase(this); }

HWND ControlView::Host() {
    // Ask Lynx once. After the window closes the view is gone, so only the cached handle is used.
    if (!host_) host_ = static_cast<HWND>(lynx_view_get_native_window(view_));
    return host_ && IsWindow(host_) ? host_ : nullptr;
}

UINT ControlView::Dpi() const {
    const UINT dpi = host_ && IsWindow(host_) ? GetDpiForWindow(host_) : 96;
    return dpi ? dpi : 96;
}

void ControlView::OnLayoutChanged(float left, float top, float width, float height, float) {
    layout_ = {left, top, width, height};
    has_layout_ = true;
    UpdateFrame();
}

void ControlView::OnDetach() {
    has_layout_ = false;
    shown_ = false;
    if (clip_ && IsWindow(clip_)) ShowWindow(clip_, SW_HIDE);
    OnVisible(false);
}

void ControlView::OnDestroy() {
    OnDetach();
    if (clip_ && IsWindow(clip_)) DestroyWindow(clip_);
    clip_ = nullptr;
}

ControlView::Rect ControlView::Intersect(const Rect& a, const Rect& b) {
    const double left = std::max(a.left, b.left);
    const double top = std::max(a.top, b.top);
    return {left, top, std::max(0.0, std::min(a.left + a.width, b.left + b.width) - left),
            std::max(0.0, std::min(a.top + a.height, b.top + b.height) - top)};
}

void ControlView::OnMethodInvoked(const char* method, const LynxValue& params,
                                  std::function<void(int, LynxValue&&)> reply) {
    const std::string name = method ? method : "";
    if (name == "getRenderedFrame") {
        LynxValue result = Map();
        result.SetProperty("left", LynxValue(shown_ ? visible_.left : 0.0));
        result.SetProperty("top", LynxValue(shown_ ? visible_.top : 0.0));
        result.SetProperty("width", LynxValue(shown_ ? visible_.width : 0.0));
        result.SetProperty("height", LynxValue(shown_ ? visible_.height : 0.0));
        reply(kSuccess, std::move(result));
        return;
    }
    if (name == "setScrollGeometry") {
        scroll_x_ = params.GetProperty("x").Number();
        scroll_y_ = params.GetProperty("y").Number();
        has_clip_ = params.HasProperty("left");
        if (has_clip_) {
            clip_rect_ = {params.GetProperty("left").Number(), params.GetProperty("top").Number(),
                          params.GetProperty("width").Number(), params.GetProperty("height").Number()};
        }
        hidden_ = params.HasProperty("hidden") && params.GetProperty("hidden").Bool();
        has_measured_ = params.HasProperty("frame");
        if (has_measured_) {
            const LynxValue frame = params.GetProperty("frame");
            measured_ = {frame.GetProperty("left").Number(), frame.GetProperty("top").Number(),
                         frame.GetProperty("width").Number(), frame.GetProperty("height").Number()};
        }
        has_geometry_ = true;
        UpdateFrame();
        reply(kSuccess, LynxValue(LynxValue::kCreateAsNullTag));
        return;
    }
    if (name == "focus") {
        reply(shown_ && Focus() ? kSuccess : kInvalidStateError, LynxValue(LynxValue::kCreateAsNullTag));
        return;
    }
    LynxNativeView::OnMethodInvoked(method, params, reply);
}

void ControlView::UpdateFrame() {
    // Window chrome takes no room in the page, and Lynx may lay out nothing for it.
    if ((!has_layout_ && !Chrome()) || !has_geometry_) return;
    HWND parent = Host();
    if (!parent) return;

    const Rect base = has_measured_ ? measured_ : layout_;
    const Rect frame = {base.left - scroll_x_, base.top - scroll_y_, base.width, base.height};
    RECT client;
    GetClientRect(parent, &client);
    const double scale = Scale();
    const Rect viewport = {0, 0, client.right / scale, client.bottom / scale};
    const Rect clip = has_clip_ ? Intersect(viewport, clip_rect_) : viewport;
    visible_ = Intersect(clip, frame);
    // Window chrome takes no room in the page: it shows unless its page is hidden.
    shown_ = !hidden_ && (Chrome() || (visible_.width > 0 && visible_.height > 0));

    if (Windowless()) {
        if (!built_) {
            built_ = true;
            Build();
        }
        OnVisible(shown_);
        return;
    }
    if (!clip_) {
        SetWindowLongPtrW(parent, GWL_STYLE, GetWindowLongPtrW(parent, GWL_STYLE) | WS_CLIPCHILDREN);
        clip_ = CreateWindowExW(WS_EX_CONTROLPARENT, ClipClass(), L"",
                                WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS, 0, 0, 0, 0, parent, nullptr, Module(),
                                nullptr);
        if (!clip_) return;
    }
    if (!built_) {
        built_ = true;
        Build();
    }
    // The clip window covers only the part of the control on screen: sibling windows clip each other,
    // so one as large as the scroll view would hide every control below it. It stays above Lynx's
    // presenting window, which is also a child of the Lynx view.
    // Scrolling moves every control, so one out of sight is only hidden, and windows move only when
    // their place changes.
    if (!shown_) {
        if (IsWindowVisible(clip_)) ShowWindow(clip_, SW_HIDE);
        OnVisible(false);
        return;
    }
    const RECT shown = {Px(visible_.left), Px(visible_.top), Px(visible_.left + visible_.width),
                        Px(visible_.top + visible_.height)};
    const RECT place = {Px(frame.left) - shown.left, Px(frame.top) - shown.top, Px(frame.width), Px(frame.height)};
    if (!EqualRect(&shown, &placed_clip_) || !IsWindowVisible(clip_)) {
        placed_clip_ = shown;
        SetWindowPos(clip_, HWND_TOP, shown.left, shown.top, std::max(1L, shown.right - shown.left),
                     std::max(1L, shown.bottom - shown.top), SWP_NOACTIVATE | SWP_SHOWWINDOW);
    }
    if (!EqualRect(&place, &placed_control_)) {
        placed_control_ = place;
        Place(place.left, place.top, place.right, place.bottom);
    }
    OnVisible(true);
}

}  // namespace sveltynx::win
