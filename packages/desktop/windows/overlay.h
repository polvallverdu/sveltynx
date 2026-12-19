#pragma once

// Win32 counterpart of macos/overlay-view.h. Each control lives in a clip window, a child of the
// Lynx view's own window (class FLUTTERVIEW), which follows the enclosing Lynx scroll views. Lynx
// presents through a child "Intermediate D3D Window", so a clip window is kept above it.
// Lynxtron calls native views, Node and the window procedures on one thread. Modal UI must still
// be deferred, never run inside a Lynx callback.

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#undef GetCurrentTime

#include <lynx/registration.h>
#include <lynx_native_view.h>

#include <algorithm>
#include <cmath>
#include <functional>
#include <memory>
#include <string>

namespace sveltynx::win {

using lynx::pub::LynxValue;

inline std::wstring Wide(const std::string& text) {
    if (text.empty()) return {};
    const int size = MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), nullptr, 0);
    std::wstring out(size, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), out.data(), size);
    return out;
}

inline std::string Utf8(std::wstring_view text) {
    if (text.empty()) return {};
    const int size = WideCharToMultiByte(CP_UTF8, 0, text.data(), (int)text.size(), nullptr, 0, nullptr, nullptr);
    std::string out(size, '\0');
    WideCharToMultiByte(CP_UTF8, 0, text.data(), (int)text.size(), out.data(), size, nullptr, nullptr);
    return out;
}

inline bool Has(const LynxValue& attrs, const char* key) { return attrs.HasProperty(key); }
inline std::string Str(const LynxValue& attrs, const char* key) {
    if (!attrs.HasProperty(key)) return {};
    const LynxValue value = attrs.GetProperty(key);
    if (value.Type() == lynx_value_string) return value.StdString();
    if (value.Type() == lynx_value_null || value.Type() == lynx_value_undefined) return {};
    // Lynx passes an empty attribute, such as label="", as true.
    if (value.Type() == lynx_value_bool) return {};
    char text[32];
    sprintf_s(text, "%.15g", value.Number());
    return text;
}
inline double Num(const LynxValue& attrs, const char* key, double fallback = 0) {
    if (!attrs.HasProperty(key)) return fallback;
    const LynxValue value = attrs.GetProperty(key);
    if (value.Type() == lynx_value_string) {
        try { return std::stod(value.StdString()); } catch (...) { return fallback; }
    }
    if (value.Type() == lynx_value_null || value.Type() == lynx_value_undefined) return fallback;
    return value.Number();
}
inline bool Bool(const LynxValue& attrs, const char* key) {
    if (!attrs.HasProperty(key)) return false;
    const LynxValue value = attrs.GetProperty(key);
    if (value.Type() == lynx_value_string) {
        const std::string text = value.StdString();
        return text == "true" || text == "1";
    }
    if (value.Type() == lynx_value_bool) return value.Bool();
    return value.Number() != 0;
}

inline LynxValue Map() { return LynxValue(LynxValue::kCreateAsMapTag); }
inline LynxValue Detail(const char* key, const std::string& value) {
    LynxValue detail = Map();
    detail.SetProperty(key, LynxValue(value.c_str()));
    return detail;
}
inline LynxValue Detail(const char* key, double value) {
    LynxValue detail = Map();
    detail.SetProperty(key, LynxValue(value));
    return detail;
}
inline LynxValue Detail(const char* key, bool value) {
    LynxValue detail = Map();
    detail.SetProperty(key, LynxValue(value));
    return detail;
}

/** Whether the controls draw dark. The window's own choice, else the system's. */
bool DarkTheme();
void SetDarkTheme(bool dark);
HINSTANCE Module();
void ForEachControl(const std::function<void(class ControlView*)>& visit);
/** Runs `work` from the message loop, after the current Lynx callback, if `view` still exists. */
void Defer(class ControlView* view, std::function<void()> work);
/** The top-level window that holds the Lynx view. */
HWND TopWindow(HWND host);

class ControlView : public lynx::pub::LynxNativeView {
 public:
    explicit ControlView(void* view);
    ~ControlView() override;

    void OnLayoutChanged(float left, float top, float width, float height, float ratio) override;
    void OnDetach() override;
    void OnDestroy() override;
    void OnMethodInvoked(const char* method, const LynxValue& params,
                         std::function<void(int, LynxValue&&)> reply) override;

    /** The app's light or dark choice changed. */
    virtual void OnThemeChanged() {}
    /** The part of the view on screen, in Lynx's coordinates, when it shows. */
    bool VisibleRect(double& left, double& top, double& width, double& height) const {
        left = visible_.left; top = visible_.top; width = visible_.width; height = visible_.height;
        return shown_;
    }
    double Scale() const { return Dpi() / 96.0; }
    /** The Lynx view's window, until it closes. */
    HWND Host();

 protected:
    /** Creates the control inside Clip(). Called once, on the first placement. */
    virtual void Build() = 0;
    /** Places the control in Clip(), in pixels. */
    virtual void Place(int x, int y, int width, int height) = 0;
    /** Moves keyboard focus into the control. */
    virtual bool Focus() { return false; }
    virtual void OnVisible(bool) {}
    /** A view without a window, such as the context menu, only tracks where it is. */
    virtual bool Windowless() const { return Chrome(); }
    /** Window chrome, such as the navigation pane: windowless, and shown whenever its page is. */
    virtual bool Chrome() const { return false; }
    HWND Clip() const { return clip_; }
    UINT Dpi() const;
    int Px(double dips) const { return (int)std::lround(dips * Dpi() / 96.0); }
    bool Built() const { return built_; }
    lynx_view_t* view_;

 private:
    void UpdateFrame();
    struct Rect { double left = 0, top = 0, width = 0, height = 0; };
    static Rect Intersect(const Rect& a, const Rect& b);

    HWND clip_ = nullptr;
    HWND host_ = nullptr;
    // Where the clip window and the control were last put, in pixels; the control's as x, y, width, height.
    RECT placed_clip_{}, placed_control_{};
    Rect layout_, clip_rect_, measured_, visible_;
    double scroll_x_ = 0, scroll_y_ = 0;
    bool has_layout_ = false, has_geometry_ = false, has_clip_ = false, has_measured_ = false;
    bool hidden_ = false, built_ = false, shown_ = false;
};

}  // namespace sveltynx::win
