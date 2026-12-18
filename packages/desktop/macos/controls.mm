#import <AppKit/AppKit.h>
#import <IOKit/pwr_mgt/IOPMLib.h>

#include <lynx/registration.h>
#include <lynx_native_view.h>
#include <string>

napi_value ReadLocalization(napi_env env, napi_callback_info info);
napi_value ReadDevice(napi_env env, napi_callback_info info);
napi_value ReadUptime(napi_env env, napi_callback_info info);
napi_value ReadMemoryLimit(napi_env env, napi_callback_info info);
napi_value ReadBattery(napi_env env, napi_callback_info info);
napi_value ReadNetwork(napi_env env, napi_callback_info info);
napi_value LegacyDigest(napi_env env, napi_callback_info info);
napi_value PresentDatePicker(napi_env env, napi_callback_info info);
napi_value DismissDatePicker(napi_env env, napi_callback_info info);
napi_value OpenBrowserWindow(napi_env env, napi_callback_info info);
napi_value PickFiles(napi_env env, napi_callback_info info);
napi_value FileMimeType(napi_env env, napi_callback_info info);
napi_value LocalAuthentication(napi_env env, napi_callback_info info);
napi_value KeychainRequest(napi_env env, napi_callback_info info);
napi_value KeychainBiometrics(napi_env env, napi_callback_info info);
napi_value ImagePickerRequest(napi_env env, napi_callback_info info);
napi_value ShowCamera(napi_env env, napi_callback_info info);
napi_value ScanBarcodes(napi_env env, napi_callback_info info);
napi_value ShowSharing(napi_env env, napi_callback_info info);
napi_value CloseBrowserWindow(napi_env env, napi_callback_info info);

@interface SveltynxButtonTarget : NSObject
@property(nonatomic, copy) void (^pressed)(void);
- (void)press:(id)sender;
@end

@implementation SveltynxButtonTarget
- (void)press:(id)sender {
    if (self.pressed) self.pressed();
}
@end

@interface SveltynxTextTarget : NSObject <NSTextFieldDelegate>
@property(nonatomic, copy) void (^changed)(NSString*);
@property(nonatomic, copy) void (^submitted)(void);
@end

@implementation SveltynxTextTarget
- (void)controlTextDidChange:(NSNotification*)notification {
    NSTextField* field = notification.object;
    if (self.changed) self.changed(field.stringValue);
}

- (BOOL)control:(NSControl*)control textView:(NSTextView*)editor
    doCommandBySelector:(SEL)selector {
    if (selector != @selector(insertNewline:) || !self.submitted) return NO;
    self.submitted();
    return YES;
}
@end

@interface SveltynxControlClipView : NSView
@end

@implementation SveltynxControlClipView
- (BOOL)isFlipped { return YES; }
- (NSView*)hitTest:(NSPoint)point {
    NSView* target = [super hitTest:point];
    return target == self ? nil : target;
}
@end

namespace {
void OnMain(void (^work)(void)) {
    if ([NSThread isMainThread]) work();
    else dispatch_sync(dispatch_get_main_queue(), work);
}

class ControlView : public lynx::pub::LynxNativeView {
 public:
    explicit ControlView(void* view) : view_(static_cast<lynx_view_t*>(view)) {}

    void OnLayoutChanged(float left, float top, float width, float height, float) override {
        OnMain(^{
            layout_ = NSMakeRect(left, top, width, height);
            has_layout_ = true;
            UpdateFrame();
        });
    }

    void OnDetach() override {
        OnMain(^{
            has_layout_ = false;
            [clip_view_ removeFromSuperview];
        });
    }

    void OnDestroy() override {
        OnDetach();
        OnMain(^{ clip_view_ = nil; });
    }

    void OnMethodInvoked(const char* method, const lynx::pub::LynxValue& params,
                         std::function<void(int, lynx::pub::LynxValue&&)> reply) override {
        const std::string name = method ? method : "";
        if (name == "getRenderedFrame") {
            __block NSRect frame = NSZeroRect;
            OnMain(^{
                if (clip_view_.window && !clip_view_.isHidden) frame = visible_frame_;
            });
            lynx::pub::LynxValue result(lynx::pub::LynxValue::kCreateAsMapTag);
            result.SetProperty("left", lynx::pub::LynxValue(NSMinX(frame)));
            result.SetProperty("top", lynx::pub::LynxValue(NSMinY(frame)));
            result.SetProperty("width", lynx::pub::LynxValue(NSWidth(frame)));
            result.SetProperty("height", lynx::pub::LynxValue(NSHeight(frame)));
            reply(kSuccess, std::move(result));
            return;
        }
        if (name == "setScrollGeometry") {
            const double x = params.GetProperty("x").Number();
            const double y = params.GetProperty("y").Number();
            const bool clipped = params.HasProperty("left");
            const NSRect clip = clipped ? NSMakeRect(params.GetProperty("left").Number(),
                params.GetProperty("top").Number(), params.GetProperty("width").Number(),
                params.GetProperty("height").Number()) : NSZeroRect;
            const bool hidden = params.GetProperty("hidden").Bool();
            const bool has_frame = params.HasProperty("frame");
            const auto measured = params.GetProperty("frame");
            const NSRect frame = has_frame ? NSMakeRect(measured.GetProperty("left").Number(),
                measured.GetProperty("top").Number(), measured.GetProperty("width").Number(),
                measured.GetProperty("height").Number()) : NSZeroRect;
            OnMain(^{
                scroll_ = NSMakePoint(x, y);
                has_geometry_ = true;
                has_clip_ = clipped;
                clip_ = clip;
                has_measured_frame_ = has_frame;
                measured_frame_ = frame;
                hidden_ = hidden;
                UpdateFrame();
            });
            reply(kSuccess, lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsNullTag));
            return;
        }
        if (name != "focus") {
            LynxNativeView::OnMethodInvoked(method, params, reply);
            return;
        }
        __block bool focused;
        OnMain(^{
            NSControl* control = Control();
            focused = !clip_view_.isHidden && [control.window makeFirstResponder:control];
        });
        reply(focused ? kSuccess : kInvalidStateError,
              lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsNullTag));
    }

 protected:
    virtual NSControl* Control() const = 0;

 private:
    void UpdateFrame() {
        if (!has_layout_ || !has_geometry_) return;
        NSView* parent = (__bridge NSView*)lynx_view_get_native_window(view_);
        NSControl* control = Control();
        if (!parent || !control) return;
        if (!clip_view_) {
            clip_view_ = [SveltynxControlClipView new];
            clip_view_.clipsToBounds = YES;
            [clip_view_ addSubview:control];
        }
        if (clip_view_.superview != parent) [parent addSubview:clip_view_];

        const NSRect frame = NSOffsetRect(has_measured_frame_ ? measured_frame_ : layout_,
                                         -scroll_.x, -scroll_.y);
        const NSRect viewport = NSMakeRect(0, 0, NSWidth(parent.bounds), NSHeight(parent.bounds));
        const NSRect clip = has_clip_ ? NSIntersectionRect(viewport, clip_) : viewport;
        visible_frame_ = NSIntersectionRect(clip, frame);
        clip_view_.hidden = hidden_ || NSIsEmptyRect(visible_frame_);
        const CGFloat y = parent.isFlipped ? NSMinY(clip) : NSHeight(viewport) - NSMaxY(clip);
        clip_view_.frame = NSMakeRect(NSMinX(clip), y, NSWidth(clip), NSHeight(clip));
        control.frame = NSOffsetRect(frame, -NSMinX(clip), -NSMinY(clip));
    }

    lynx_view_t* view_;
    SveltynxControlClipView* clip_view_ = nil;
    NSRect layout_ = NSZeroRect;
    NSRect clip_ = NSZeroRect;
    NSRect measured_frame_ = NSZeroRect;
    NSRect visible_frame_ = NSZeroRect;
    NSPoint scroll_ = NSZeroPoint;
    bool has_layout_ = false;
    bool has_geometry_ = false;
    bool has_clip_ = false;
    bool has_measured_frame_ = false;
    bool hidden_ = false;
};

class Button final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxButtonTarget new];
            target_.pressed = ^{
                TriggerEvent("press", lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsMapTag));
            };
            control_ = [NSButton buttonWithTitle:@"" target:target_ action:@selector(press:)];
            control_.bezelStyle = NSBezelStyleRounded;
            control_.controlSize = NSControlSizeRegular;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs,
                             const lynx::pub::LynxValue&) override {
        const bool hasTitle = attrs.HasProperty("label");
        const bool hasDisabled = attrs.HasProperty("disabled");
        const bool hasVariant = attrs.HasProperty("variant");
        const std::string title = hasTitle ? attrs.GetProperty("label").StdString() : "";
        const bool disabled = hasDisabled && attrs.GetProperty("disabled").Bool();
        const std::string variant = hasVariant ? attrs.GetProperty("variant").StdString() : "";
        OnMain(^{
            if (hasTitle) control_.title = [NSString stringWithUTF8String:title.c_str()] ?: @"";
            if (hasDisabled) control_.enabled = !disabled;
            if (hasVariant) {
                control_.bordered = variant != "text";
                control_.bezelColor = variant == "filled" ? NSColor.controlAccentColor : nil;
            }
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{
            target_.pressed = nil;
            control_ = nil;
            target_ = nil;
        });
    }

 private:
    NSControl* Control() const override { return control_; }

    NSButton* control_ = nil;
    SveltynxButtonTarget* target_ = nil;
};

class TextField final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxTextTarget new];
            target_.changed = ^(NSString* value) {
                lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
                detail.SetProperty("value", lynx::pub::LynxValue(value.UTF8String ?: ""));
                TriggerEvent("input", std::move(detail));
            };
            target_.submitted = ^{
                TriggerEvent("confirm", lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsMapTag));
            };
            control_ = [NSTextField textFieldWithString:@""];
            control_.delegate = target_;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs,
                             const lynx::pub::LynxValue&) override {
        const bool hasValue = attrs.HasProperty("value");
        const bool hasPlaceholder = attrs.HasProperty("placeholder");
        const std::string value = hasValue ? attrs.GetProperty("value").StdString() : "";
        const std::string placeholder = hasPlaceholder ? attrs.GetProperty("placeholder").StdString() : "";
        OnMain(^{
            if (hasValue) {
                NSString* text = [NSString stringWithUTF8String:value.c_str()] ?: @"";
                if (![control_.stringValue isEqualToString:text]) control_.stringValue = text;
            }
            if (hasPlaceholder) {
                control_.placeholderString = [NSString stringWithUTF8String:placeholder.c_str()] ?: @"";
                [control_ setAccessibilityLabel:control_.placeholderString];
            }
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{
            control_.delegate = nil;
            target_.changed = nil;
            target_.submitted = nil;
            control_ = nil;
            target_ = nil;
        });
    }

 private:
    NSControl* Control() const override { return control_; }

    NSTextField* control_ = nil;
    SveltynxTextTarget* target_ = nil;
};

class Toggle final : public ControlView {
 public:
    Toggle(void* view, bool checkbox) : ControlView(view), checkbox_(checkbox) {}

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxButtonTarget new];
            target_.pressed = ^{
                const NSControlStateValue state = checkbox_ ? [(NSButton*)control_ state]
                    : [(NSSwitch*)control_ state];
                lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
                detail.SetProperty("value", lynx::pub::LynxValue(state == NSControlStateValueOn));
                TriggerEvent("change", std::move(detail));
            };
            if (checkbox_) {
                control_ = [NSButton checkboxWithTitle:@"" target:target_ action:@selector(press:)];
            } else {
                control_ = [[NSSwitch alloc] initWithFrame:NSZeroRect];
                control_.target = target_;
                control_.action = @selector(press:);
            }
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs,
                             const lynx::pub::LynxValue&) override {
        const bool has_label = attrs.HasProperty("label");
        const bool has_disabled = attrs.HasProperty("disabled");
        const bool has_value = attrs.HasProperty("value");
        const std::string label = has_label ? attrs.GetProperty("label").StdString() : "";
        const bool disabled = has_disabled && attrs.GetProperty("disabled").Bool();
        const NSControlStateValue state = has_value && attrs.GetProperty("value").Bool()
            ? NSControlStateValueOn : NSControlStateValueOff;
        OnMain(^{
            if (has_disabled) control_.enabled = !disabled;
            if (has_label) {
                NSString* title = [NSString stringWithUTF8String:label.c_str()] ?: @"";
                if (checkbox_) [(NSButton*)control_ setTitle:title];
                else [control_ setAccessibilityLabel:title.length ? title : nil];
            }
            if (has_value) {
                if (checkbox_) [(NSButton*)control_ setState:state];
                else [(NSSwitch*)control_ setState:state];
            }
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{
            target_.pressed = nil;
            control_ = nil;
            target_ = nil;
        });
    }

 private:
    NSControl* Control() const override { return control_; }

    const bool checkbox_;
    NSControl* control_ = nil;
    SveltynxButtonTarget* target_ = nil;
};

lynx_native_view_t* CreateButton(void* view) { return (new Button(view))->native_view(); }
lynx_native_view_t* CreateTextField(void* view) { return (new TextField(view))->native_view(); }
lynx_native_view_t* CreateCheckbox(void* view) { return (new Toggle(view, true))->native_view(); }
lynx_native_view_t* CreateSwitch(void* view) { return (new Toggle(view, false))->native_view(); }

napi_value ReadAppearance(napi_env env, napi_callback_info info) {
    __block bool dark;
    __block bool overlay;
    OnMain(^{
        NSString* match = [NSApp.effectiveAppearance bestMatchFromAppearancesWithNames:
            @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]];
        dark = [match isEqualToString:NSAppearanceNameDarkAqua];
        overlay = NSScroller.preferredScrollerStyle == NSScrollerStyleOverlay;
    });
    napi_value settings;
    napi_value colorScheme;
    napi_value scrollbarAutoHide;
    napi_create_object(env, &settings);
    napi_create_string_utf8(env, dark ? "dark" : "light", NAPI_AUTO_LENGTH, &colorScheme);
    napi_get_boolean(env, overlay, &scrollbarAutoHide);
    napi_set_named_property(env, settings, "colorScheme", colorScheme);
    napi_set_named_property(env, settings, "scrollbarAutoHide", scrollbarAutoHide);
    return settings;
}

napi_value ClipboardChangeCount(napi_env env, napi_callback_info info) {
    __block int64_t count;
    OnMain(^{ count = NSPasteboard.generalPasteboard.changeCount; });
    napi_value result;
    napi_create_int64(env, count, &result);
    return result;
}

napi_value ReadClipboardURL(napi_env env, napi_callback_info info) {
    __block NSString* text;
    OnMain(^{
        text = [NSURL URLFromPasteboard:NSPasteboard.generalPasteboard].absoluteString;
    });
    napi_value result;
    if (text) napi_create_string_utf8(env, text.UTF8String, NAPI_AUTO_LENGTH, &result);
    else napi_get_null(env, &result);
    return result;
}

napi_value WriteClipboardURL(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value value;
    size_t length;
    if (napi_get_cb_info(env, info, &argc, &value, nullptr, nullptr) != napi_ok || argc != 1 ||
        napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected a URL string");
        return nullptr;
    }
    std::string text(length + 1, '\0');
    napi_get_value_string_utf8(env, value, text.data(), text.size(), nullptr);
    NSString* address = [NSString stringWithUTF8String:text.c_str()];
    NSURL* url = address ? [NSURL URLWithString:address] : nil;
    if (!url.scheme) {
        napi_throw_type_error(env, nullptr, "Expected an absolute URL");
        return nullptr;
    }
    __block bool written;
    OnMain(^{
        NSPasteboard* clipboard = NSPasteboard.generalPasteboard;
        [clipboard clearContents];
        written = [clipboard writeObjects:@[url]];
    });
    if (!written) {
        napi_throw_error(env, nullptr, "Could not write the URL to the clipboard");
        return nullptr;
    }
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}

napi_value KeepDisplayAwake(napi_env env, napi_callback_info info) {
    IOPMAssertionID assertion = kIOPMNullAssertionID;
    const IOReturn status = IOPMAssertionCreateWithName(
        kIOPMAssertionTypePreventUserIdleDisplaySleep, kIOPMAssertionLevelOn,
        CFSTR("Sveltynx application requested that the display stay awake"), &assertion);
    if (status != kIOReturnSuccess) {
        napi_throw_error(env, nullptr, "Could not prevent display sleep");
        return nullptr;
    }
    napi_value result;
    napi_create_uint32(env, assertion, &result);
    return result;
}

napi_value AllowDisplaySleep(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value value;
    uint32_t assertion;
    if (napi_get_cb_info(env, info, &argc, &value, nullptr, nullptr) != napi_ok || argc != 1 ||
        napi_get_value_uint32(env, value, &assertion) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected the display assertion ID");
        return nullptr;
    }
    if (IOPMAssertionRelease(assertion) != kIOReturnSuccess) {
        napi_throw_error(env, nullptr, "Could not release the display sleep assertion");
        return nullptr;
    }
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}

napi_value PerformHaptic(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value value;
    uint32_t pattern;
    if (napi_get_cb_info(env, info, &argc, &value, nullptr, nullptr) != napi_ok || argc != 1 ||
        napi_get_value_uint32(env, value, &pattern) != napi_ok || pattern > 2) {
        napi_throw_type_error(env, nullptr, "Expected an AppKit haptic feedback pattern");
        return nullptr;
    }
    OnMain(^{
        [NSHapticFeedbackManager.defaultPerformer
            performFeedbackPattern:static_cast<NSHapticFeedbackPattern>(pattern)
            performanceTime:NSHapticFeedbackPerformanceTimeNow];
    });
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
}  // namespace

LYNX_REGISTER_ELEMENT("SveltynxDesktopButton", "sveltynx-desktop-button", CreateButton, false,
                      nullptr)
LYNX_REGISTER_ELEMENT("SveltynxDesktopTextField", "sveltynx-desktop-text-field", CreateTextField,
                      false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxDesktopCheckbox", "sveltynx-desktop-checkbox", CreateCheckbox,
                      false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxDesktopSwitch", "sveltynx-desktop-switch", CreateSwitch,
                      false, nullptr)

NAPI_MODULE_INIT() {
    const napi_property_descriptor methods[] = {
        {"readAppearance", nullptr, ReadAppearance, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readLocalization", nullptr, ReadLocalization, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readDevice", nullptr, ReadDevice, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readUptime", nullptr, ReadUptime, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readMemoryLimit", nullptr, ReadMemoryLimit, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readBattery", nullptr, ReadBattery, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readNetwork", nullptr, ReadNetwork, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"legacyDigest", nullptr, LegacyDigest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"presentDatePicker", nullptr, PresentDatePicker, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"dismissDatePicker", nullptr, DismissDatePicker, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"scanBarcodes", nullptr, ScanBarcodes, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"showCamera", nullptr, ShowCamera, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"imagePicker", nullptr, ImagePickerRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"showSharing", nullptr, ShowSharing, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"keychainRequest", nullptr, KeychainRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"keychainBiometrics", nullptr, KeychainBiometrics, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"localAuthentication", nullptr, LocalAuthentication, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"pickFiles", nullptr, PickFiles, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"fileMimeType", nullptr, FileMimeType, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"openBrowserWindow", nullptr, OpenBrowserWindow, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"closeBrowserWindow", nullptr, CloseBrowserWindow, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"clipboardChangeCount", nullptr, ClipboardChangeCount, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readClipboardURL", nullptr, ReadClipboardURL, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"writeClipboardURL", nullptr, WriteClipboardURL, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"keepDisplayAwake", nullptr, KeepDisplayAwake, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"allowDisplaySleep", nullptr, AllowDisplaySleep, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"performHaptic", nullptr, PerformHaptic, nullptr, nullptr, nullptr, napi_default, nullptr},
    };
    napi_define_properties(env, exports, sizeof(methods) / sizeof(methods[0]), methods);
    return exports;
}
