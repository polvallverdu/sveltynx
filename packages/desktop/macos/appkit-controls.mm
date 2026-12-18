// More AppKit controls for `@sveltynx/kit/app-kit`, drawn over the page like the button and
// text field in controls.mm: NSSegmentedControl, NSPopUpButton, NSSlider and NSProgressIndicator.
#import <AppKit/AppKit.h>

#include <cmath>
#include <lynx/registration.h>
#include <string>
#include "overlay-view.h"

using sveltynx::desktop::ControlView;
using sveltynx::desktop::OnMain;

@interface SveltynxActionTarget : NSObject
@property(nonatomic, copy) void (^fired)(id sender);
- (void)fire:(id)sender;
@end

@implementation SveltynxActionTarget
- (void)fire:(id)sender {
    if (self.fired) self.fired(sender);
}
@end

namespace {
NSString* Text(const lynx::pub::LynxValue& attrs, const char* key) {
    if (!attrs.HasProperty(key)) return nil;
    const std::string value = attrs.GetProperty(key).StdString();
    return [NSString stringWithUTF8String:value.c_str()] ?: @"";
}

NSArray<NSDictionary*>* Options(NSString* json) {
    NSData* data = [json dataUsingEncoding:NSUTF8StringEncoding];
    id decoded = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
    NSMutableArray* options = [NSMutableArray array];
    if (![decoded isKindOfClass:NSArray.class]) return options;
    for (id option in decoded) {
        if (![option isKindOfClass:NSDictionary.class] || ![option[@"value"] isKindOfClass:NSString.class]) continue;
        [options addObject:option];
    }
    return options;
}

NSString* Label(NSDictionary* option) {
    id label = option[@"label"];
    return [label isKindOfClass:NSString.class] ? label : option[@"value"];
}

NSImage* Symbol(NSDictionary* option) {
    id name = option[@"symbol"];
    return [name isKindOfClass:NSString.class] && [name length]
        ? [NSImage imageWithSystemSymbolName:name accessibilityDescription:Label(option)] : nil;
}

lynx::pub::LynxValue Detail(NSString* value) {
    lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
    detail.SetProperty("value", lynx::pub::LynxValue(value.UTF8String ?: ""));
    return detail;
}

class Segmented final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(NSSegmentedControl* control) {
                const NSInteger index = control.selectedSegment;
                if (index < 0 || index >= (NSInteger)owner->options_.count) return;
                owner->TriggerEvent("change", Detail(owner->options_[index][@"value"]));
            };
            control_ = [NSSegmentedControl segmentedControlWithLabels:@[] trackingMode:NSSegmentSwitchTrackingSelectOne
                                                               target:target_ action:@selector(fire:)];
            control_.segmentStyle = NSSegmentStyleAutomatic;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* options = Text(attrs, "options");
        NSString* value = Text(attrs, "value");
        NSString* label = Text(attrs, "label");
        const bool has_disabled = attrs.HasProperty("disabled");
        const bool disabled = has_disabled && attrs.GetProperty("disabled").Bool();
        OnMain(^{
            if (options) {
                options_ = Options(options);
                control_.segmentCount = options_.count;
                for (NSUInteger index = 0; index < options_.count; index++) {
                    NSImage* image = Symbol(options_[index]);
                    if (image) {
                        [control_ setImage:image forSegment:index];
                        [control_ setToolTip:Label(options_[index]) forSegment:index];
                    } else {
                        [control_ setLabel:Label(options_[index]) forSegment:index];
                    }
                    [control_ setWidth:0 forSegment:index];
                }
            }
            if (value) value_ = value;
            if (options || value) {
                NSUInteger index = [options_ indexOfObjectPassingTest:^BOOL(NSDictionary* option, NSUInteger, BOOL*) {
                    return [option[@"value"] isEqualToString:value_];
                }];
                control_.selectedSegment = index == NSNotFound ? -1 : (NSInteger)index;
            }
            if (label) [control_ setAccessibilityLabel:label.length ? label : nil];
            if (has_disabled) control_.enabled = !disabled;
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ target_.fired = nil; control_ = nil; target_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSSegmentedControl* control_ = nil;
    SveltynxActionTarget* target_ = nil;
    NSArray<NSDictionary*>* options_ = @[];
    NSString* value_ = nil;
};

// A pop-up button chooses one value. With `pullsDown` it is a menu: its title stays and each item
// fires `select`.
class PopUp final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(NSPopUpButton* control) {
                NSString* value = control.selectedItem.representedObject;
                if (!value) return;
                owner->TriggerEvent(owner->pulls_down_ ? "select" : "change", Detail(value));
            };
            control_ = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
            control_.target = target_;
            control_.action = @selector(fire:);
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* options = Text(attrs, "options");
        NSString* value = Text(attrs, "value");
        NSString* label = Text(attrs, "label");
        NSString* symbol = Text(attrs, "symbol");
        const bool has_pulls = attrs.HasProperty("pullsDown");
        const bool pulls = has_pulls && attrs.GetProperty("pullsDown").Bool();
        const bool has_disabled = attrs.HasProperty("disabled");
        const bool disabled = has_disabled && attrs.GetProperty("disabled").Bool();
        OnMain(^{
            if (has_pulls) pulls_down_ = pulls;
            if (label) label_ = label;
            if (symbol) symbol_ = symbol;
            if (options) options_ = Options(options);
            if (value) value_ = value;
            control_.pullsDown = pulls_down_;
            [control_ removeAllItems];
            if (pulls_down_) {
                // A pull-down shows its first item as its title.
                [control_ addItemWithTitle:label_ ?: @""];
                if (symbol_.length) {
                    control_.lastItem.image = [NSImage imageWithSystemSymbolName:symbol_ accessibilityDescription:label_];
                }
            }
            for (NSDictionary* option in options_) {
                NSMenuItem* item = [[NSMenuItem alloc] initWithTitle:Label(option) action:nil keyEquivalent:@""];
                item.representedObject = option[@"value"];
                item.image = Symbol(option);
                item.enabled = ![option[@"disabled"] boolValue];
                [control_.menu addItem:item];
            }
            control_.autoenablesItems = NO;
            if (!pulls_down_) {
                NSInteger index = [control_ indexOfItemWithRepresentedObject:value_];
                if (index >= 0) [control_ selectItemAtIndex:index];
            }
            [control_ setAccessibilityLabel:label_.length ? label_ : nil];
            if (has_disabled) control_.enabled = !disabled;
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ target_.fired = nil; control_ = nil; target_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSPopUpButton* control_ = nil;
    SveltynxActionTarget* target_ = nil;
    NSArray<NSDictionary*>* options_ = @[];
    NSString* value_ = nil;
    NSString* label_ = nil;
    NSString* symbol_ = nil;
    bool pulls_down_ = false;
};

class Slider final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(NSSlider* control) {
                lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
                detail.SetProperty("value", lynx::pub::LynxValue(owner->Snap(control.doubleValue)));
                owner->TriggerEvent("change", std::move(detail));
            };
            control_ = [NSSlider sliderWithValue:0 minValue:0 maxValue:1 target:target_ action:@selector(fire:)];
            control_.continuous = YES;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        auto number = [&](const char* key, double& out) {
            if (!attrs.HasProperty(key)) return false;
            out = attrs.GetProperty(key).Number();
            return true;
        };
        double min = 0, max = 1, value = 0, step = 0;
        const bool has_min = number("min", min);
        const bool has_max = number("max", max);
        const bool has_value = number("value", value);
        const bool has_step = number("step", step);
        NSString* label = Text(attrs, "label");
        const bool has_disabled = attrs.HasProperty("disabled");
        const bool disabled = has_disabled && attrs.GetProperty("disabled").Bool();
        OnMain(^{
            if (has_min) control_.minValue = min;
            if (has_max) control_.maxValue = max;
            if (has_step) {
                step_ = step > 0 ? step : 0;
                const double span = control_.maxValue - control_.minValue;
                const double marks = step_ > 0 ? span / step_ + 1 : 0;
                control_.numberOfTickMarks = marks > 1 && marks <= 21 ? (NSInteger)std::lround(marks) : 0;
                control_.allowsTickMarkValuesOnly = control_.numberOfTickMarks > 0;
            }
            if (has_value && control_.doubleValue != value) control_.doubleValue = value;
            if (label) [control_ setAccessibilityLabel:label.length ? label : nil];
            if (has_disabled) control_.enabled = !disabled;
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ target_.fired = nil; control_ = nil; target_ = nil; });
    }

 private:
    double Snap(double value) const {
        if (step_ <= 0) return value;
        const double min = control_.minValue;
        return std::fmin(control_.maxValue, min + std::round((value - min) / step_) * step_);
    }

    NSView* Control() const override { return control_; }
    NSSlider* control_ = nil;
    SveltynxActionTarget* target_ = nil;
    double step_ = 0;
};

// Without `value` it spins or sweeps: indeterminate.
class Progress final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            control_ = [NSProgressIndicator new];
            control_.style = NSProgressIndicatorStyleBar;
            control_.indeterminate = YES;
            control_.minValue = 0;
            control_.maxValue = 1;
            control_.displayedWhenStopped = YES;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* style = Text(attrs, "variant");
        NSString* label = Text(attrs, "label");
        const bool has_value = attrs.HasProperty("value");
        const double value = has_value ? attrs.GetProperty("value").Number() : 0;
        const bool determinate = has_value && std::isfinite(value) && value >= 0;
        OnMain(^{
            if (style) {
                control_.style = [style isEqualToString:@"spinner"] ? NSProgressIndicatorStyleSpinning
                    : NSProgressIndicatorStyleBar;
            }
            if (has_value) {
                control_.indeterminate = !determinate;
                if (determinate) control_.doubleValue = std::fmin(1, value);
            }
            if (label) [control_ setAccessibilityLabel:label.length ? label : nil];
            visible_ ? [control_ startAnimation:nil] : [control_ stopAnimation:nil];
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ [control_ stopAnimation:nil]; control_ = nil; });
    }

 private:
    void OnVisible(bool visible) override {
        visible_ = visible;
        visible ? [control_ startAnimation:nil] : [control_ stopAnimation:nil];
    }

    NSView* Control() const override { return control_; }
    NSProgressIndicator* control_ = nil;
    bool visible_ = false;
};

lynx_native_view_t* CreateSegmented(void* view) { return (new Segmented(view))->native_view(); }
lynx_native_view_t* CreatePopUp(void* view) { return (new PopUp(view))->native_view(); }
lynx_native_view_t* CreateSlider(void* view) { return (new Slider(view))->native_view(); }
lynx_native_view_t* CreateProgress(void* view) { return (new Progress(view))->native_view(); }
}  // namespace

LYNX_REGISTER_ELEMENT("SveltynxAppKitSegmented", "native-appkit-segmented-control", CreateSegmented, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitPopUp", "native-appkit-pop-up-button", CreatePopUp, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitSlider", "native-appkit-slider", CreateSlider, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitProgress", "native-appkit-progress-indicator", CreateProgress, false, nullptr)
