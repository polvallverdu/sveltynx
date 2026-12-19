#import <AppKit/AppKit.h>
#import <objc/runtime.h>
#import <IOKit/pwr_mgt/IOPMLib.h>
#import <StoreKit/StoreKit.h>

#include <lynx/registration.h>
#include "overlay-view.h"
#include "window-request.h"
#include <cmath>
#include <string>

napi_value InitializeNotifications(napi_env env, napi_callback_info info);
napi_value NotificationRequest(napi_env env, napi_callback_info info);
napi_value NotificationEvents(napi_env env, napi_callback_info info);
napi_value MailClients(napi_env env, napi_callback_info info);
napi_value MailRequest(napi_env env, napi_callback_info info);
napi_value LocationRequest(napi_env env, napi_callback_info info);
napi_value LocationEvents(napi_env env, napi_callback_info info);
napi_value SpeechRequest(napi_env env, napi_callback_info info);
napi_value SpeechEvents(napi_env env, napi_callback_info info);
napi_value ContactsRequest(napi_env env, napi_callback_info info);
napi_value ObserveContacts(napi_env env, napi_callback_info info);
napi_value CalendarRequest(napi_env env, napi_callback_info info);
napi_value ReadLocalization(napi_env env, napi_callback_info info);
napi_value ReadDevice(napi_env env, napi_callback_info info);
napi_value ReadUptime(napi_env env, napi_callback_info info);
napi_value ReadMemoryLimit(napi_env env, napi_callback_info info);
napi_value ReadBattery(napi_env env, napi_callback_info info);
napi_value ReadNetwork(napi_env env, napi_callback_info info);
napi_value LegacyDigest(napi_env env, napi_callback_info info);
napi_value PresentDatePicker(napi_env env, napi_callback_info info);
napi_value PageOrigin(napi_env env, napi_callback_info info);
napi_value DismissDatePicker(napi_env env, napi_callback_info info);
napi_value OpenBrowserWindow(napi_env env, napi_callback_info info);
napi_value PickFiles(napi_env env, napi_callback_info info);
napi_value FileMimeType(napi_env env, napi_callback_info info);
napi_value LocalAuthentication(napi_env env, napi_callback_info info);
napi_value KeychainRequest(napi_env env, napi_callback_info info);
napi_value KeychainBiometrics(napi_env env, napi_callback_info info);
napi_value ImagePickerRequest(napi_env env, napi_callback_info info);
napi_value ConfigureCameraView(napi_env env, napi_callback_info info);
napi_value VideoRequest(napi_env env, napi_callback_info info);
napi_value VideoCanPictureInPicture(napi_env env, napi_callback_info info);
napi_value AudioRecorderRequest(napi_env env, napi_callback_info info);
napi_value AudioRequest(napi_env env, napi_callback_info info);
napi_value EditMedia(napi_env env, napi_callback_info info);
napi_value ShowCamera(napi_env env, napi_callback_info info);
napi_value ScanBarcodes(napi_env env, napi_callback_info info);
napi_value ShowSharing(napi_env env, napi_callback_info info);
napi_value CloseBrowserWindow(napi_env env, napi_callback_info info);
napi_value ReadApplication(napi_env env, napi_callback_info info);
napi_value AppleAuthenticationRequest(napi_env env, napi_callback_info info);
napi_value AppleAuthenticationEvents(napi_env env, napi_callback_info info);

namespace {
int effectiveAppearanceContext;
}

@interface SveltynxAppearanceObserver : NSObject
- (instancetype)initWithCallback:(napi_threadsafe_function)callback;
- (void)stop;
@end

@implementation SveltynxAppearanceObserver {
    napi_threadsafe_function callback_;
}

- (instancetype)initWithCallback:(napi_threadsafe_function)callback {
    if (self = [super init]) {
        callback_ = callback;
        [NSApp addObserver:self forKeyPath:@"effectiveAppearance" options:0 context:&effectiveAppearanceContext];
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(scrollerStyleChanged:)
            name:NSPreferredScrollerStyleDidChangeNotification object:nil];
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(scrollerStyleChanged:)
            name:NSSystemColorsDidChangeNotification object:nil];
    }
    return self;
}

- (void)changed {
    __weak SveltynxAppearanceObserver* observer = self;
    dispatch_async(dispatch_get_main_queue(), ^{
        SveltynxAppearanceObserver* active = observer;
        if (active && active->callback_) napi_call_threadsafe_function(active->callback_, nullptr, napi_tsfn_nonblocking);
    });
}

- (void)scrollerStyleChanged:(NSNotification*)notification { [self changed]; }

- (void)observeValueForKeyPath:(NSString*)keyPath ofObject:(id)object
                       change:(NSDictionary*)change context:(void*)context {
    if (context == &effectiveAppearanceContext) [self changed];
    else [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
}

- (void)stop {
    [NSApp removeObserver:self forKeyPath:@"effectiveAppearance" context:&effectiveAppearanceContext];
    [NSNotificationCenter.defaultCenter removeObserver:self];
    napi_release_threadsafe_function(callback_, napi_tsfn_abort);
    callback_ = nullptr;
}
@end

@interface SveltynxDimmingView : NSView
@property(nonatomic) double brightness;
@end

@implementation SveltynxDimmingView
- (NSView*)hitTest:(NSPoint)point { return nil; }
@end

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

@implementation SveltynxControlClipView
- (BOOL)isFlipped { return YES; }
- (NSView*)hitTest:(NSPoint)point {
    NSView* target = [super hitTest:point];
    return target == self ? nil : target;
}
@end

namespace {
using sveltynx::desktop::ControlView;
using sveltynx::desktop::OnMain;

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
    NSView* Control() const override { return control_; }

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
            [control_ setAccessibilityElement:YES];
            [control_ setAccessibilityRole:NSAccessibilityTextFieldRole];
            control_.delegate = target_;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs,
                             const lynx::pub::LynxValue&) override {
        const bool hasValue = attrs.HasProperty("value");
        const bool hasPlaceholder = attrs.HasProperty("placeholder");
        const bool hasAccessibilityLabel = attrs.HasProperty("label");
        const std::string value = hasValue ? attrs.GetProperty("value").StdString() : "";
        const std::string placeholder = hasPlaceholder ? attrs.GetProperty("placeholder").StdString() : "";
        const std::string accessibilityLabel = hasAccessibilityLabel
            ? attrs.GetProperty("label").StdString() : "";
        OnMain(^{
            if (hasValue) {
                NSString* text = [NSString stringWithUTF8String:value.c_str()] ?: @"";
                if (![control_.stringValue isEqualToString:text]) control_.stringValue = text;
            }
            if (hasPlaceholder) control_.placeholderString = [NSString stringWithUTF8String:placeholder.c_str()];
            if (hasAccessibilityLabel) label_ = [NSString stringWithUTF8String:accessibilityLabel.c_str()];
            if (hasPlaceholder || hasAccessibilityLabel) {
                [control_ setAccessibilityLabel:label_.length ? label_ : control_.placeholderString];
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
    NSView* Control() const override { return control_; }

    NSTextField* control_ = nil;
    NSString* label_ = nil;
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
    NSView* Control() const override { return control_; }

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
    __block NSString* accent = nil;
    OnMain(^{
        NSColor* color = [NSColor.controlAccentColor colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
        if (color) accent = [NSString stringWithFormat:@"#%02x%02x%02x", (int)std::lround(color.redComponent * 255),
            (int)std::lround(color.greenComponent * 255), (int)std::lround(color.blueComponent * 255)];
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
    if (accent) {
        napi_value accentColor;
        napi_create_string_utf8(env, accent.UTF8String, NAPI_AUTO_LENGTH, &accentColor);
        napi_set_named_property(env, settings, "accentColor", accentColor);
    }
    return settings;
}

SveltynxAppearanceObserver* appearanceObserver;

void DeliverAppearanceChange(napi_env env, napi_value callback, void*, void*) {
    if (!env || !callback) return;
    napi_value receiver;
    napi_get_undefined(env, &receiver);
    napi_call_function(env, receiver, callback, 0, nullptr, nullptr);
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
    napi_threadsafe_function callback = nullptr;
    if (type == napi_function) {
        napi_value name;
        napi_create_string_utf8(env, "Sveltynx appearance", NAPI_AUTO_LENGTH, &name);
        if (napi_create_threadsafe_function(env, value, nullptr, name, 1, 1, nullptr, nullptr,
                                            nullptr, DeliverAppearanceChange, &callback) != napi_ok) {
            napi_throw_error(env, nullptr, "Could not subscribe to changes in macOS appearance");
            return nullptr;
        }
        napi_unref_threadsafe_function(env, callback);
    }
    OnMain(^{
        [appearanceObserver stop];
        appearanceObserver = callback ? [[SveltynxAppearanceObserver alloc] initWithCallback:callback] : nil;
    });
    return nullptr;
}

napi_value SetWindowAppearance(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2];
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 2) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window handle and an appearance");
        return nullptr;
    }
    NSView* view = sveltynx::desktop::ReadWindowHandle(env, args[0]);
    NSString* choice = sveltynx::desktop::ReadText(env, args[1]);
    if (!view || !choice) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window handle and an appearance");
        return nullptr;
    }
    OnMain(^{
        NSAppearance* appearance = nil;
        if ([choice isEqualToString:@"dark"]) appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
        else if ([choice isEqualToString:@"light"]) appearance = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
        view.window.appearance = appearance;
    });
    return nullptr;
}

char windowBrightnessKey;

napi_value WindowBrightness(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!ReadWindowRequest(env, info, "Sveltynx window brightness", view, options, callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow* window = view.window;
        if (!window.contentView) {
            FinishJSON(callback, @{@"error": @{@"code": @"ERR_UNAVAILABLE", @"message": @"The AppKit window is closed"}});
            return;
        }
        SveltynxDimmingView* dimmer = objc_getAssociatedObject(window, &windowBrightnessKey);
        double previous = dimmer ? dimmer.brightness : 1;
        id brightness = options[@"brightness"];
        if (!brightness) {
            FinishJSON(callback, @{@"value": @(previous)});
            return;
        }
        double next = [brightness isKindOfClass:NSNumber.class] && CFGetTypeID((__bridge CFTypeRef)brightness) != CFBooleanGetTypeID()
            ? [brightness doubleValue] : -1;
        if (!std::isfinite(next) || next < 0 || next > 1) {
            FinishJSON(callback, @{@"error": @{@"code": @"ERR_INVALID_ARGUMENT", @"message": @"Expected brightness between 0 and 1"}});
            return;
        }
        if (next == 1) {
            [dimmer removeFromSuperview];
            objc_setAssociatedObject(window, &windowBrightnessKey, nil, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        } else {
            if (!dimmer) {
                NSView* content = window.contentView;
                dimmer = [[SveltynxDimmingView alloc] initWithFrame:content.bounds];
                dimmer.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
                dimmer.wantsLayer = YES;
                dimmer.layer.backgroundColor = NSColor.blackColor.CGColor;
                dimmer.layer.zPosition = 1024;
                [dimmer setAccessibilityElement:NO];
                [content addSubview:dimmer positioned:NSWindowAbove relativeTo:nil];
                objc_setAssociatedObject(window, &windowBrightnessKey, dimmer, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            }
            dimmer.brightness = next;
            dimmer.alphaValue = 1 - next;
        }
        FinishJSON(callback, @{@"value": @{@"changed": @(previous != next), @"brightness": @(next)}});
    });
    return nullptr;
}

bool HasAppStoreReceipt() {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    NSURL* receipt = NSBundle.mainBundle.appStoreReceiptURL;
#pragma clang diagnostic pop
    return receipt && [receipt checkResourceIsReachableAndReturnError:nil];
}

napi_value StoreReviewUrl(napi_env env, napi_callback_info info) {
    id raw = [NSBundle.mainBundle objectForInfoDictionaryKey:@"SveltynxAppStoreUrl"];
    NSString* url = [raw isKindOfClass:NSString.class] ? raw : nil;
    napi_value value;
    if (url.length) napi_create_string_utf8(env, url.UTF8String, NAPI_AUTO_LENGTH, &value);
    else napi_get_null(env, &value);
    return value;
}

napi_value CanRequestStoreReview(napi_env env, napi_callback_info info) {
    napi_value value;
    napi_get_boolean(env, HasAppStoreReceipt(), &value);
    return value;
}

napi_value RequestStoreReview(napi_env env, napi_callback_info info) {
    if (HasAppStoreReceipt()) {
        OnMain(^{
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
            [SKStoreReviewController requestReview];
#pragma clang diagnostic pop
        });
    }
    return nullptr;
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
        {"initializeNotifications", nullptr, InitializeNotifications, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"notificationRequest", nullptr, NotificationRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"notificationEvents", nullptr, NotificationEvents, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"mailClients", nullptr, MailClients, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"mailRequest", nullptr, MailRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"locationRequest", nullptr, LocationRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"locationEvents", nullptr, LocationEvents, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"speechRequest", nullptr, SpeechRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"speechEvents", nullptr, SpeechEvents, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"contactsRequest", nullptr, ContactsRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"observeContacts", nullptr, ObserveContacts, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"calendarRequest", nullptr, CalendarRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readAppearance", nullptr, ReadAppearance, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"observeAppearance", nullptr, ObserveAppearance, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"setWindowAppearance", nullptr, SetWindowAppearance, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"windowBrightness", nullptr, WindowBrightness, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"storeReviewUrl", nullptr, StoreReviewUrl, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"canRequestStoreReview", nullptr, CanRequestStoreReview, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"requestStoreReview", nullptr, RequestStoreReview, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readLocalization", nullptr, ReadLocalization, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readDevice", nullptr, ReadDevice, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readUptime", nullptr, ReadUptime, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readMemoryLimit", nullptr, ReadMemoryLimit, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readBattery", nullptr, ReadBattery, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"readNetwork", nullptr, ReadNetwork, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"legacyDigest", nullptr, LegacyDigest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"presentDatePicker", nullptr, PresentDatePicker, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"pageOrigin", nullptr, PageOrigin, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"dismissDatePicker", nullptr, DismissDatePicker, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"scanBarcodes", nullptr, ScanBarcodes, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"configureCameraView", nullptr, ConfigureCameraView, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"videoRequest", nullptr, VideoRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"videoCanPictureInPicture", nullptr, VideoCanPictureInPicture, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"audioRecorderRequest", nullptr, AudioRecorderRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"audioRequest", nullptr, AudioRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"editMedia", nullptr, EditMedia, nullptr, nullptr, nullptr, napi_default, nullptr},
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
        {"readApplication", nullptr, ReadApplication, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"appleAuthenticationRequest", nullptr, AppleAuthenticationRequest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"appleAuthenticationEvents", nullptr, AppleAuthenticationEvents, nullptr, nullptr, nullptr, napi_default, nullptr},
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
