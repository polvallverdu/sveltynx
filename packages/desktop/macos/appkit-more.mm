// The rest of `@sveltynx/kit/app-kit`: NSDatePicker, NSStepper, NSColorWell, NSLevelIndicator, a
// separator NSBox, NSSecureTextField, a link, a label, a disclosure button, a context menu, a table
// and NSAlert. All but the alert are drawn over the page like the controls in appkit-controls.mm.
#import <AppKit/AppKit.h>

#include <cmath>
#include <lynx/registration.h>
#include "appkit-shared.h"
#include "overlay-view.h"

using sveltynx::desktop::ControlView;
using sveltynx::desktop::OnMain;
using namespace sveltynx::appkit;

namespace {
NSColor* ParseColor(NSString* text) {
    NSString* hex = [text hasPrefix:@"#"] ? [text substringFromIndex:1] : text;
    if (hex.length != 6 && hex.length != 8) return nil;
    unsigned long long raw = 0;
    if (![[NSScanner scannerWithString:hex] scanHexLongLong:&raw]) return nil;
    if (hex.length == 6) raw = (raw << 8) | 0xff;
    return [NSColor colorWithSRGBRed:((raw >> 24) & 0xff) / 255.0 green:((raw >> 16) & 0xff) / 255.0
                                blue:((raw >> 8) & 0xff) / 255.0 alpha:(raw & 0xff) / 255.0];
}

NSString* FormatColor(NSColor* color) {
    NSColor* srgb = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    if (!srgb) return @"#000000ff";
    auto byte = [](CGFloat value) { return (int)std::lround(std::fmin(1, std::fmax(0, value)) * 255); };
    return [NSString stringWithFormat:@"#%02x%02x%02x%02x", byte(srgb.redComponent), byte(srgb.greenComponent),
                                      byte(srgb.blueComponent), byte(srgb.alphaComponent)];
}

bool Flag(const lynx::pub::LynxValue& attrs, const char* key, bool* value) {
    if (!attrs.HasProperty(key)) return false;
    *value = attrs.GetProperty(key).Bool();
    return true;
}

bool Number(const lynx::pub::LynxValue& attrs, const char* key, double* value) {
    if (!attrs.HasProperty(key)) return false;
    *value = attrs.GetProperty(key).Number();
    return std::isfinite(*value);
}

void Describe(NSView* view, NSString* label) {
    if (label) [view setAccessibilityLabel:label.length ? label : nil];
}

// A moment in milliseconds since 1970, as `Date.now()` gives it.
class DatePicker final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(NSDatePicker* control) {
                owner->TriggerEvent("change", Detail("value", control.dateValue.timeIntervalSince1970 * 1000));
            };
            control_ = [NSDatePicker new];
            control_.datePickerStyle = NSDatePickerStyleTextFieldAndStepper;
            control_.datePickerElements = NSDatePickerElementFlagYearMonthDay;
            control_.bezeled = YES;
            control_.target = target_;
            control_.action = @selector(fire:);
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        double value = 0, min = 0, max = 0;
        const bool has_value = Number(attrs, "value", &value);
        const bool has_min = Number(attrs, "min", &min);
        const bool has_max = Number(attrs, "max", &max);
        bool disabled = false;
        const bool has_disabled = Flag(attrs, "disabled", &disabled);
        NSString* mode = Text(attrs, "mode");
        NSString* style = Text(attrs, "variant");
        NSString* label = Text(attrs, "label");
        OnMain(^{
            if (mode) {
                control_.datePickerElements = [mode isEqualToString:@"time"] ? NSDatePickerElementFlagHourMinute
                    : [mode isEqualToString:@"datetime"]
                        ? NSDatePickerElementFlagYearMonthDay | NSDatePickerElementFlagHourMinute
                        : NSDatePickerElementFlagYearMonthDay;
            }
            if (style) {
                control_.datePickerStyle = [style isEqualToString:@"graphical"] ? NSDatePickerStyleClockAndCalendar
                    : [style isEqualToString:@"field"] ? NSDatePickerStyleTextField
                    : NSDatePickerStyleTextFieldAndStepper;
                control_.bezeled = ![style isEqualToString:@"graphical"];
                control_.drawsBackground = ![style isEqualToString:@"graphical"];
            }
            if (has_value) control_.dateValue = [NSDate dateWithTimeIntervalSince1970:value / 1000];
            if (has_min) control_.minDate = [NSDate dateWithTimeIntervalSince1970:min / 1000];
            if (has_max) control_.maxDate = [NSDate dateWithTimeIntervalSince1970:max / 1000];
            if (has_disabled) control_.enabled = !disabled;
            Describe(control_, label);
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ target_.fired = nil; control_ = nil; target_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSDatePicker* control_ = nil;
    SveltynxActionTarget* target_ = nil;
};

class Stepper final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(NSStepper* control) {
                owner->TriggerEvent("change", Detail("value", control.doubleValue));
            };
            control_ = [NSStepper new];
            control_.valueWraps = NO;
            control_.autorepeat = YES;
            control_.target = target_;
            control_.action = @selector(fire:);
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        double value = 0, min = 0, max = 0, step = 0;
        const bool has_value = Number(attrs, "value", &value);
        const bool has_min = Number(attrs, "min", &min);
        const bool has_max = Number(attrs, "max", &max);
        const bool has_step = Number(attrs, "step", &step);
        bool disabled = false;
        const bool has_disabled = Flag(attrs, "disabled", &disabled);
        NSString* label = Text(attrs, "label");
        OnMain(^{
            if (has_min) control_.minValue = min;
            if (has_max) control_.maxValue = max;
            if (has_step && step > 0) control_.increment = step;
            if (has_value) control_.doubleValue = value;
            if (has_disabled) control_.enabled = !disabled;
            Describe(control_, label);
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ target_.fired = nil; control_ = nil; target_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSStepper* control_ = nil;
    SveltynxActionTarget* target_ = nil;
};

// Answers with `#rrggbbaa`. The shared color panel shows opacity while this well uses it.
class ColorWell final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(NSColorWell* control) {
                owner->TriggerEvent("change", Detail("value", FormatColor(control.color)));
            };
            control_ = [NSColorWell colorWellWithStyle:NSColorWellStyleDefault];
            control_.target = target_;
            control_.action = @selector(fire:);
            observer_ = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowDidBecomeKeyNotification
                                                            object:NSColorPanel.sharedColorPanel queue:nil
                                                        usingBlock:^(NSNotification*) {
                if (owner->control_.isActive) NSColorPanel.sharedColorPanel.showsAlpha = owner->opacity_;
            }];
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* color = Text(attrs, "value");
        NSString* style = Text(attrs, "variant");
        NSString* label = Text(attrs, "label");
        bool opacity = false, disabled = false;
        const bool has_opacity = Flag(attrs, "supportsOpacity", &opacity);
        const bool has_disabled = Flag(attrs, "disabled", &disabled);
        OnMain(^{
            NSColor* parsed = color ? ParseColor(color) : nil;
            if (parsed) control_.color = parsed;
            if (style) {
                control_.colorWellStyle = [style isEqualToString:@"minimal"] ? NSColorWellStyleMinimal
                    : [style isEqualToString:@"expanded"] ? NSColorWellStyleExpanded : NSColorWellStyleDefault;
            }
            if (has_opacity) opacity_ = opacity;
            if (has_disabled) control_.enabled = !disabled;
            Describe(control_, label);
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{
            if (observer_) [NSNotificationCenter.defaultCenter removeObserver:observer_];
            observer_ = nil;
            [control_ deactivate];
            target_.fired = nil;
            control_ = nil;
            target_ = nil;
        });
    }

 private:
    NSView* Control() const override { return control_; }
    NSColorWell* control_ = nil;
    SveltynxActionTarget* target_ = nil;
    id observer_ = nil;
    bool opacity_ = true;
};

// A gauge: capacity bars, discrete segments, relevancy or stars.
class LevelIndicator final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            control_ = [NSLevelIndicator new];
            control_.levelIndicatorStyle = NSLevelIndicatorStyleContinuousCapacity;
            control_.minValue = 0;
            control_.maxValue = 1;
            control_.editable = NO;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        double value = 0, min = 0, max = 0, warning = 0, critical = 0;
        const bool has_value = Number(attrs, "value", &value);
        const bool has_min = Number(attrs, "min", &min);
        const bool has_max = Number(attrs, "max", &max);
        const bool has_warning = Number(attrs, "warning", &warning);
        const bool has_critical = Number(attrs, "critical", &critical);
        NSString* style = Text(attrs, "variant");
        NSString* label = Text(attrs, "label");
        OnMain(^{
            if (style) {
                control_.levelIndicatorStyle = [style isEqualToString:@"discrete"]
                    ? NSLevelIndicatorStyleDiscreteCapacity
                    : [style isEqualToString:@"relevancy"] ? NSLevelIndicatorStyleRelevancy
                    : [style isEqualToString:@"rating"] ? NSLevelIndicatorStyleRating
                    : NSLevelIndicatorStyleContinuousCapacity;
            }
            if (has_min) control_.minValue = min;
            if (has_max) control_.maxValue = max;
            if (has_warning) control_.warningValue = warning;
            if (has_critical) control_.criticalValue = critical;
            if (has_value) control_.doubleValue = value;
            Describe(control_, label);
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ control_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSLevelIndicator* control_ = nil;
};

class Separator final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            control_ = [NSBox new];
            control_.boxType = NSBoxSeparator;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue&, const lynx::pub::LynxValue&) override {}

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ control_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSBox* control_ = nil;
};

class SecureField final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxTextTarget new];
            auto* owner = this;
            target_.changed = ^(NSString* value) { owner->TriggerEvent("change", Detail("value", value)); };
            target_.submitted = ^{ owner->TriggerEvent("submit", Detail("value", owner->control_.stringValue)); };
            control_ = [NSSecureTextField new];
            control_.bezelStyle = NSTextFieldRoundedBezel;
            control_.delegate = target_;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* value = Text(attrs, "value");
        NSString* placeholder = Text(attrs, "placeholder");
        NSString* label = Text(attrs, "label");
        bool disabled = false;
        const bool has_disabled = Flag(attrs, "disabled", &disabled);
        OnMain(^{
            if (value && ![value isEqualToString:control_.stringValue]) control_.stringValue = value;
            if (placeholder) control_.placeholderString = placeholder;
            if (has_disabled) control_.enabled = !disabled;
            Describe(control_, label ?: placeholder);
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
    NSSecureTextField* control_ = nil;
    SveltynxTextTarget* target_ = nil;
};
}  // namespace

// A hyperlink: link-colored text with the pointing hand.
@interface SveltynxLinkButton : NSButton
@end

@implementation SveltynxLinkButton
- (void)resetCursorRects {
    [self addCursorRect:self.bounds cursor:NSCursor.pointingHandCursor];
}
@end

// The disclosure triangle and its title, which also toggles, as SwiftUI's DisclosureGroup on Mac.
@interface SveltynxDisclosureView : NSStackView
@property(nonatomic, strong) NSButton* triangle;
@property(nonatomic, strong) NSButton* title;
@property(nonatomic, copy) void (^toggled)(BOOL expanded);
@end

@implementation SveltynxDisclosureView
- (instancetype)init {
    self = [super init];
    _triangle = [NSButton buttonWithTitle:@"" target:self action:@selector(flip:)];
    _triangle.bezelStyle = NSBezelStyleDisclosure;
    [_triangle setButtonType:NSButtonTypePushOnPushOff];
    _title = [NSButton buttonWithTitle:@"" target:self action:@selector(title:)];
    _title.bordered = NO;
    _title.font = [NSFont systemFontOfSize:NSFont.systemFontSize weight:NSFontWeightSemibold];
    self.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    self.spacing = 4;
    self.alignment = NSLayoutAttributeCenterY;
    [self addArrangedSubview:_triangle];
    [self addArrangedSubview:_title];
    return self;
}

- (void)flip:(NSButton*)sender {
    if (self.toggled) self.toggled(sender.state == NSControlStateValueOn);
}

- (void)title:(id)sender {
    self.triangle.state = self.triangle.state == NSControlStateValueOn ? NSControlStateValueOff : NSControlStateValueOn;
    [self flip:self.triangle];
}
@end

// Takes only a secondary click, so the page under it keeps every other click and scroll.
@interface SveltynxMenuArea : NSView
@property(nonatomic, strong) NSMenu* contextMenu;
@end

@implementation SveltynxMenuArea
- (NSView*)hitTest:(NSPoint)point {
    NSEvent* event = NSApp.currentEvent;
    const bool secondary = event.type == NSEventTypeRightMouseDown ||
        (event.type == NSEventTypeLeftMouseDown && (event.modifierFlags & NSEventModifierFlagControl));
    return secondary && self.contextMenu ? [super hitTest:point] : nil;
}

- (NSMenu*)menuForEvent:(NSEvent*)event {
    return self.contextMenu;
}

- (void)mouseDown:(NSEvent*)event {
    [NSMenu popUpContextMenu:self.contextMenu withEvent:event forView:self];
}
@end

// A one-column table of { id, title, subtitle, symbol } rows.
@interface SveltynxTableSource : NSObject <NSTableViewDataSource, NSTableViewDelegate>
@property(nonatomic, copy) NSArray<NSDictionary*>* rows;
@property(nonatomic, copy) void (^selected)(NSString* identifier);
@property(nonatomic, copy) void (^opened)(NSString* identifier);
@property(nonatomic) BOOL updating;
@end

@implementation SveltynxTableSource
- (NSInteger)numberOfRowsInTableView:(NSTableView*)table {
    return (NSInteger)self.rows.count;
}

- (NSView*)tableView:(NSTableView*)table viewForTableColumn:(NSTableColumn*)column row:(NSInteger)index {
    NSDictionary* row = self.rows[index];
    NSTableCellView* cell = [table makeViewWithIdentifier:@"row" owner:self];
    if (!cell) {
        cell = [NSTableCellView new];
        cell.identifier = @"row";
        NSImageView* image = [NSImageView new];
        image.translatesAutoresizingMaskIntoConstraints = NO;
        NSTextField* title = [NSTextField labelWithString:@""];
        title.lineBreakMode = NSLineBreakByTruncatingTail;
        NSTextField* subtitle = [NSTextField labelWithString:@""];
        subtitle.textColor = NSColor.secondaryLabelColor;
        subtitle.font = [NSFont systemFontOfSize:NSFont.smallSystemFontSize];
        subtitle.lineBreakMode = NSLineBreakByTruncatingTail;
        subtitle.tag = 2;
        NSStackView* words = [NSStackView stackViewWithViews:@[ title, subtitle ]];
        words.orientation = NSUserInterfaceLayoutOrientationVertical;
        words.alignment = NSLayoutAttributeLeading;
        words.spacing = 1;
        NSStackView* line = [NSStackView stackViewWithViews:@[ image, words ]];
        line.spacing = 6;
        line.translatesAutoresizingMaskIntoConstraints = NO;
        [cell addSubview:line];
        cell.imageView = image;
        cell.textField = title;
        [NSLayoutConstraint activateConstraints:@[
            [line.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor constant:2],
            [line.trailingAnchor constraintLessThanOrEqualToAnchor:cell.trailingAnchor constant:-2],
            [line.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
        ]];
    }
    NSString* title = String(row[@"title"]) ?: @"";
    cell.textField.stringValue = title;
    NSImage* symbol = Symbol(row[@"symbol"], title);
    cell.imageView.image = symbol;
    cell.imageView.hidden = !symbol;
    NSTextField* subtitle = [cell viewWithTag:2];
    subtitle.stringValue = String(row[@"subtitle"]) ?: @"";
    subtitle.hidden = subtitle.stringValue.length == 0;
    return cell;
}

- (void)tableViewSelectionDidChange:(NSNotification*)notification {
    NSTableView* table = notification.object;
    if (self.updating || table.selectedRow < 0 || !self.selected) return;
    self.selected(String(self.rows[(NSUInteger)table.selectedRow][@"id"]) ?: @"");
}

- (void)open:(NSTableView*)table {
    if (table.clickedRow < 0 || !self.opened) return;
    self.opened(String(self.rows[(NSUInteger)table.clickedRow][@"id"]) ?: @"");
}
@end

@interface SveltynxAlertLink : NSObject
@property(nonatomic) void* element;
@property(nonatomic, strong) NSAlert* shown;
@end

@implementation SveltynxAlertLink
@end

namespace {
class Link final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(id) {
                NSURL* url = owner->url_.length ? [NSURL URLWithString:owner->url_] : nil;
                if (url) [NSWorkspace.sharedWorkspace openURL:url];
                owner->TriggerEvent("press", lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsMapTag));
            };
            control_ = [SveltynxLinkButton buttonWithTitle:@"" target:target_ action:@selector(fire:)];
            control_.bordered = NO;
            control_.alignment = NSTextAlignmentLeft;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* label = Text(attrs, "label");
        NSString* url = Text(attrs, "url");
        OnMain(^{
            if (url) url_ = url;
            if (label) {
                control_.attributedTitle = [[NSAttributedString alloc] initWithString:label attributes:@{
                    NSForegroundColorAttributeName : NSColor.linkColor,
                    NSFontAttributeName : [NSFont systemFontOfSize:NSFont.systemFontSize],
                }];
            }
            [control_ setAccessibilityRole:NSAccessibilityLinkRole];
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ target_.fired = nil; control_ = nil; target_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSButton* control_ = nil;
    SveltynxActionTarget* target_ = nil;
    NSString* url_ = nil;
};

// An SF Symbol and its title, as SwiftUI's Label.
class Label final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            image_ = [NSImageView new];
            title_ = [NSTextField labelWithString:@""];
            control_ = [NSStackView stackViewWithViews:@[ image_, title_ ]];
            control_.spacing = 6;
            control_.alignment = NSLayoutAttributeCenterY;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* title = Text(attrs, "label");
        NSString* symbol = Text(attrs, "symbol");
        OnMain(^{
            if (title) title_.stringValue = title;
            if (symbol) {
                image_.image = Symbol(symbol, nil);
                image_.hidden = !image_.image;
            }
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ control_ = nil; image_ = nil; title_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    NSStackView* control_ = nil;
    NSImageView* image_ = nil;
    NSTextField* title_ = nil;
};

class Disclosure final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            control_ = [SveltynxDisclosureView new];
            auto* owner = this;
            control_.toggled = ^(BOOL expanded) { owner->TriggerEvent("change", Detail("value", (bool)expanded)); };
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* label = Text(attrs, "label");
        bool expanded = false, disabled = false;
        const bool has_expanded = Flag(attrs, "expanded", &expanded);
        const bool has_disabled = Flag(attrs, "disabled", &disabled);
        OnMain(^{
            if (label) {
                control_.title.title = label;
                [control_.triangle setAccessibilityLabel:label];
            }
            if (has_expanded) control_.triangle.state = expanded ? NSControlStateValueOn : NSControlStateValueOff;
            if (has_disabled) control_.triangle.enabled = control_.title.enabled = !disabled;
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ control_.toggled = nil; control_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    SveltynxDisclosureView* control_ = nil;
};

// Items are { id, label, symbol, role, checked, disabled, menu } or { divider: true }.
NSMenu* BuildMenu(NSArray* items, SveltynxActionTarget* target) {
    NSMenu* menu = [NSMenu new];
    menu.autoenablesItems = NO;
    for (id raw in items) {
        if (![raw isKindOfClass:NSDictionary.class]) continue;
        NSDictionary* item = raw;
        if ([item[@"divider"] boolValue]) {
            [menu addItem:NSMenuItem.separatorItem];
            continue;
        }
        NSString* label = String(item[@"label"]) ?: @"";
        NSMenuItem* entry = [[NSMenuItem alloc] initWithTitle:label action:@selector(fire:) keyEquivalent:@""];
        entry.target = target;
        entry.representedObject = String(item[@"id"]);
        entry.image = Symbol(item[@"symbol"], label);
        entry.enabled = ![item[@"disabled"] boolValue];
        if ([item[@"checked"] boolValue]) entry.state = NSControlStateValueOn;
        if ([String(item[@"role"]) isEqualToString:@"destructive"]) {
            entry.attributedTitle = [[NSAttributedString alloc] initWithString:label attributes:@{
                NSForegroundColorAttributeName : NSColor.systemRedColor,
            }];
        }
        if ([item[@"menu"] isKindOfClass:NSArray.class]) {
            entry.submenu = BuildMenu(item[@"menu"], target);
            entry.action = nil;
        }
        [menu addItem:entry];
    }
    return menu;
}

class ContextMenu final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            target_ = [SveltynxActionTarget new];
            auto* owner = this;
            target_.fired = ^(NSMenuItem* item) {
                if (item.representedObject) owner->TriggerEvent("select", Detail("id", item.representedObject));
            };
            control_ = [SveltynxMenuArea new];
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* items = Text(attrs, "items");
        OnMain(^{
            if (!items) return;
            id decoded = Json(items);
            control_.contextMenu = [decoded isKindOfClass:NSArray.class] && [decoded count]
                ? BuildMenu(decoded, target_) : nil;
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{ target_.fired = nil; control_ = nil; target_ = nil; });
    }

 private:
    NSView* Control() const override { return control_; }
    SveltynxMenuArea* control_ = nil;
    SveltynxActionTarget* target_ = nil;
};

class Table final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            source_ = [SveltynxTableSource new];
            auto* owner = this;
            source_.selected = ^(NSString* identifier) { owner->TriggerEvent("select", Detail("id", identifier)); };
            source_.opened = ^(NSString* identifier) { owner->TriggerEvent("open", Detail("id", identifier)); };
            table_ = [NSTableView new];
            NSTableColumn* column = [[NSTableColumn alloc] initWithIdentifier:@"row"];
            column.resizingMask = NSTableColumnAutoresizingMask;
            [table_ addTableColumn:column];
            table_.headerView = nil;
            table_.style = NSTableViewStyleInset;
            table_.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
            table_.dataSource = source_;
            table_.delegate = source_;
            table_.target = source_;
            table_.doubleAction = @selector(open:);
            table_.rowHeight = 24;
            control_ = [NSScrollView new];
            control_.documentView = table_;
            control_.hasVerticalScroller = YES;
            control_.autohidesScrollers = YES;
            control_.drawsBackground = NO;
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* items = Text(attrs, "items");
        NSString* selected = Text(attrs, "selected");
        NSString* style = Text(attrs, "variant");
        NSString* label = Text(attrs, "label");
        bool alternating = false;
        const bool has_alternating = Flag(attrs, "alternatingRows", &alternating);
        OnMain(^{
            source_.updating = YES;
            if (items) {
                id decoded = Json(items);
                NSMutableArray* rows = [NSMutableArray array];
                bool tall = false;
                if ([decoded isKindOfClass:NSArray.class]) {
                    for (id row in decoded) {
                        if (![row isKindOfClass:NSDictionary.class]) continue;
                        [rows addObject:row];
                        tall = tall || [String(row[@"subtitle"]) length] > 0;
                    }
                }
                source_.rows = rows;
                table_.rowHeight = tall ? 38 : 24;
                [table_ reloadData];
            }
            if (selected) selected_ = selected;
            if (items || selected) {
                NSUInteger index = [source_.rows indexOfObjectPassingTest:^BOOL(NSDictionary* row, NSUInteger, BOOL*) {
                    return [String(row[@"id"]) isEqualToString:selected_];
                }];
                if (index == NSNotFound) [table_ deselectAll:nil];
                else [table_ selectRowIndexes:[NSIndexSet indexSetWithIndex:index] byExtendingSelection:NO];
            }
            if (style) {
                table_.style = [style isEqualToString:@"plain"] ? NSTableViewStylePlain
                    : [style isEqualToString:@"fullWidth"] ? NSTableViewStyleFullWidth : NSTableViewStyleInset;
                control_.borderType = [style isEqualToString:@"bordered"] ? NSBezelBorder : NSNoBorder;
                if ([style isEqualToString:@"bordered"]) table_.style = NSTableViewStyleFullWidth;
            }
            if (has_alternating) table_.usesAlternatingRowBackgroundColors = alternating;
            Describe(table_, label);
            source_.updating = NO;
        });
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{
            table_.dataSource = nil;
            table_.delegate = nil;
            source_.selected = nil;
            source_.opened = nil;
            control_ = nil;
            table_ = nil;
            source_ = nil;
        });
    }

 private:
    NSView* Control() const override { return control_; }
    NSScrollView* control_ = nil;
    NSTableView* table_ = nil;
    SveltynxTableSource* source_ = nil;
    NSString* selected_ = nil;
};

// NSAlert, as a sheet on the window. `actions` are { id, label, role }: the first that isn't
// `cancel` is the default button, and a `cancel` one answers Escape.
class Alert final : public lynx::pub::LynxNativeView {
 public:
    explicit Alert(void* view) : view_(static_cast<lynx_view_t*>(view)) {
        OnMain(^{
            link_ = [SveltynxAlertLink new];
            link_.element = this;
        });
    }

    void OnLayoutChanged(float, float, float, float, float) override {}

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        NSString* title = Text(attrs, "title");
        NSString* message = Text(attrs, "message");
        NSString* actions = Text(attrs, "actions");
        NSString* style = Text(attrs, "variant");
        bool presented = false;
        const bool has_presented = Flag(attrs, "presented", &presented);
        OnMain(^{
            if (title) title_ = title;
            if (message) message_ = message;
            if (actions) actions_ = Json(actions);
            if (style) style_ = style;
            if (has_presented) presented_ = presented;
        });
        SveltynxAlertLink* link = link_;
        // Showing or ending a sheet lays out the window, which must not happen inside a Lynx task.
        dispatch_async(dispatch_get_main_queue(), ^{
            if (link.element) static_cast<Alert*>(link.element)->Apply();
        });
    }

    void OnDetach() override { OnMain(^{ Close(); }); }

    void OnDestroy() override {
        OnMain(^{
            link_.element = nullptr;
            Close();
        });
    }

 private:
    void Apply() {
        if (!presented_) {
            Close();
            return;
        }
        if (link_.shown) return;
        NSView* page = (__bridge NSView*)lynx_view_get_native_window(view_);
        NSWindow* window = page.window;
        if (!window) return;
        NSAlert* alert = [NSAlert new];
        alert.messageText = title_ ?: @"";
        alert.informativeText = message_ ?: @"";
        alert.alertStyle = [style_ isEqualToString:@"critical"] ? NSAlertStyleCritical
            : [style_ isEqualToString:@"informational"] ? NSAlertStyleInformational : NSAlertStyleWarning;
        NSMutableArray<NSString*>* order = [NSMutableArray array];
        NSArray* actions = [actions_ isKindOfClass:NSArray.class] ? actions_ : @[];
        NSMutableArray* sorted = [NSMutableArray array];
        for (id action in actions) {
            if ([action isKindOfClass:NSDictionary.class] && ![String(action[@"role"]) isEqualToString:@"cancel"])
                [sorted addObject:action];
        }
        for (id action in actions) {
            if ([action isKindOfClass:NSDictionary.class] && [String(action[@"role"]) isEqualToString:@"cancel"])
                [sorted addObject:action];
        }
        for (NSDictionary* action in sorted) {
            NSButton* button = [alert addButtonWithTitle:String(action[@"label"]) ?: @"OK"];
            NSString* role = String(action[@"role"]);
            if ([role isEqualToString:@"cancel"]) button.keyEquivalent = @"\e";
            if ([role isEqualToString:@"destructive"]) button.hasDestructiveAction = YES;
            [order addObject:String(action[@"id"]) ?: @""];
        }
        if (!sorted.count) {
            [alert addButtonWithTitle:@"OK"];
            [order addObject:@""];
        }
        link_.shown = alert;
        SveltynxAlertLink* link = link_;
        [alert beginSheetModalForWindow:window completionHandler:^(NSModalResponse response) {
            const NSInteger index = response - NSAlertFirstButtonReturn;
            const bool chosen = link.shown == alert && index >= 0 && index < (NSInteger)order.count;
            if (link.shown == alert) link.shown = nil;
            if (!link.element) return;
            auto* owner = static_cast<Alert*>(link.element);
            owner->presented_ = false;
            if (chosen && order[index].length) owner->TriggerEvent("action", Detail("id", order[index]));
            owner->TriggerEvent("dismiss", lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsMapTag));
        }];
    }

    void Close() {
        NSAlert* alert = link_.shown;
        if (!alert) return;
        link_.shown = nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            NSWindow* parent = alert.window.sheetParent;
            if (parent) [parent endSheet:alert.window returnCode:NSModalResponseAbort];
        });
    }

    lynx_view_t* view_;
    SveltynxAlertLink* link_ = nil;
    NSString* title_ = nil;
    NSString* message_ = nil;
    NSString* style_ = nil;
    id actions_ = nil;
    bool presented_ = false;
};

lynx_native_view_t* CreateDatePicker(void* view) { return (new DatePicker(view))->native_view(); }
lynx_native_view_t* CreateStepper(void* view) { return (new Stepper(view))->native_view(); }
lynx_native_view_t* CreateColorWell(void* view) { return (new ColorWell(view))->native_view(); }
lynx_native_view_t* CreateLevel(void* view) { return (new LevelIndicator(view))->native_view(); }
lynx_native_view_t* CreateSeparator(void* view) { return (new Separator(view))->native_view(); }
lynx_native_view_t* CreateSecure(void* view) { return (new SecureField(view))->native_view(); }
lynx_native_view_t* CreateLink(void* view) { return (new Link(view))->native_view(); }
lynx_native_view_t* CreateLabel(void* view) { return (new Label(view))->native_view(); }
lynx_native_view_t* CreateDisclosure(void* view) { return (new Disclosure(view))->native_view(); }
lynx_native_view_t* CreateContextMenu(void* view) { return (new ContextMenu(view))->native_view(); }
lynx_native_view_t* CreateTable(void* view) { return (new Table(view))->native_view(); }
lynx_native_view_t* CreateAlert(void* view) { return (new Alert(view))->native_view(); }
}  // namespace

LYNX_REGISTER_ELEMENT("SveltynxAppKitDatePicker", "native-appkit-date-picker", CreateDatePicker, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitStepper", "native-appkit-stepper", CreateStepper, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitColorWell", "native-appkit-color-well", CreateColorWell, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitLevel", "native-appkit-level-indicator", CreateLevel, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitSeparator", "native-appkit-separator", CreateSeparator, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitSecure", "native-appkit-secure-text-field", CreateSecure, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitLink", "native-appkit-link", CreateLink, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitLabel", "native-appkit-label", CreateLabel, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitDisclosure", "native-appkit-disclosure", CreateDisclosure, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitContextMenu", "native-appkit-context-menu", CreateContextMenu, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitTable", "native-appkit-table", CreateTable, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitAlert", "native-appkit-alert", CreateAlert, false, nullptr)
