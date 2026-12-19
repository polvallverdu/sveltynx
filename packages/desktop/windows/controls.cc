// The WinUI 3 controls of @sveltynx/kit/win-ui. Each is a real WinUI control in its own XAML island,
// placed over the Lynx view where the page lays out its element.

#include "xaml.h"

#include <commctrl.h>
#include <winrt/Microsoft.UI.Xaml.Automation.h>

#include <chrono>
#include <ctime>
#include <map>
#include <sstream>
#include <vector>

#include "json.h"

namespace sveltynx::win {
namespace {
using winrt::Windows::Foundation::IInspectable;
namespace automation = winrt::Microsoft::UI::Xaml::Automation;

void Stretch(const xaml::FrameworkElement& element) {
    element.HorizontalAlignment(xaml::HorizontalAlignment::Stretch);
    element.VerticalAlignment(xaml::VerticalAlignment::Stretch);
}

void Name(const xaml::DependencyObject& element, const std::string& label) {
    automation::AutomationProperties::SetName(element, H(label));
}

/** XAML text for an element, so it can use {ThemeResource} brushes that follow the theme. */
xaml::UIElement Load(const std::wstring& markup) {
    return xaml::Markup::XamlReader::Load(
               L"<Grid xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'>" + markup + L"</Grid>")
        .as<xaml::Controls::Grid>()
        .Children()
        .GetAt(0);
}

std::wstring Escape(const std::wstring& text) {
    std::wstring out;
    for (wchar_t c : text) {
        switch (c) {
            case L'&': out += L"&amp;"; break;
            case L'<': out += L"&lt;"; break;
            case L'>': out += L"&gt;"; break;
            case L'"': out += L"&quot;"; break;
            case L'\'': out += L"&apos;"; break;
            default: out += c;
        }
    }
    return out;
}

winrt::Windows::Foundation::DateTime ToDateTime(double ms) {
    return winrt::clock::from_sys(std::chrono::system_clock::time_point(std::chrono::milliseconds((int64_t)ms)));
}
double FromDateTime(winrt::Windows::Foundation::DateTime time) {
    return (double)std::chrono::duration_cast<std::chrono::milliseconds>(winrt::clock::to_sys(time).time_since_epoch())
        .count();
}
tm Local(double ms) {
    const __time64_t seconds = (__time64_t)std::floor(ms / 1000);
    tm local{};
    _localtime64_s(&local, &seconds);
    return local;
}
double FromLocal(tm local) {
    local.tm_isdst = -1;
    return (double)_mktime64(&local) * 1000;
}

struct Option {
    std::string value;
    std::wstring label;
    bool disabled = false;
};
std::vector<Option> Options(const std::string& text) {
    std::vector<Option> options;
    for (const json::Value& item : json::Parse(text).items) {
        Option option;
        option.value = item.Get("value").text;
        const std::string label = item.Get("label").text;
        option.label = Wide(label.empty() ? option.value : label);
        option.disabled = item.Get("disabled").boolean;
        options.push_back(option);
    }
    return options;
}

// Button: `default`, `accent` (AccentButtonStyle) or `subtle`, without a bezel until hovered.
class Button final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "variant")) variant_ = Str(attrs, "variant");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        button_ = controls::Button();
        Stretch(button_);
        button_.Click(Guard([this](auto&&, auto&&) { TriggerEvent("press", Map()); }));
        Sync();
        return button_;
    }
    void Sync() {
        if (!button_) return;
        button_.Content(winrt::box_value(H(label_)));
        button_.IsEnabled(!disabled_);
        if (variant_ == "accent") {
            button_.Style(Resource(L"AccentButtonStyle").as<xaml::Style>());
        } else {
            button_.ClearValue(xaml::FrameworkElement::StyleProperty());
        }
        if (variant_ == "subtle") {
            button_.Background(xaml::Media::SolidColorBrush(winrt::Microsoft::UI::Colors::Transparent()));
            button_.BorderThickness(xaml::Thickness{0, 0, 0, 0});
        } else {
            button_.ClearValue(controls::Control::BackgroundProperty());
            button_.ClearValue(controls::Control::BorderThicknessProperty());
        }
    }
    controls::Button button_{nullptr};
    std::string label_, variant_ = "default";
    bool disabled_ = false;
};

// TextBox, and PasswordBox for `native-winui-password-box`. Return reports `confirm`.
class TextBox final : public XamlView {
 public:
    TextBox(void* view, bool password) : XamlView(view), password_(password) {}
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "value")) value_ = Str(attrs, "value");
        if (Has(attrs, "placeholder")) placeholder_ = Str(attrs, "placeholder");
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        auto confirm = Guard([this](IInspectable const&, xaml::Input::KeyRoutedEventArgs const& args) {
            if (args.Key() == winrt::Windows::System::VirtualKey::Enter) TriggerEvent("confirm", Map());
        });
        if (password_) {
            password_box_ = controls::PasswordBox();
            Stretch(password_box_);
            password_box_.PasswordChanged(Guard([this](auto&&, auto&&) {
                if (syncing_) return;
                value_ = Utf8(password_box_.Password());
                TriggerEvent("input", Detail("value", value_));
            }));
            password_box_.KeyDown(confirm);
        } else {
            text_box_ = controls::TextBox();
            Stretch(text_box_);
            text_box_.TextChanged(Guard([this](auto&&, auto&&) {
                if (syncing_) return;
                value_ = Utf8(text_box_.Text());
                TriggerEvent("input", Detail("value", value_));
            }));
            text_box_.KeyDown(confirm);
        }
        Sync();
        if (password_) return password_box_;
        return text_box_;
    }
    void Sync() {
        syncing_ = true;
        if (text_box_) {
            if (Utf8(text_box_.Text()) != value_) text_box_.Text(H(value_));
            text_box_.PlaceholderText(H(placeholder_));
            text_box_.IsEnabled(!disabled_);
            Name(text_box_, label_.empty() ? placeholder_ : label_);
        }
        if (password_box_) {
            if (Utf8(password_box_.Password()) != value_) password_box_.Password(H(value_));
            password_box_.PlaceholderText(H(placeholder_));
            password_box_.IsEnabled(!disabled_);
            Name(password_box_, label_.empty() ? placeholder_ : label_);
        }
        syncing_ = false;
    }
    const bool password_;
    controls::TextBox text_box_{nullptr};
    controls::PasswordBox password_box_{nullptr};
    std::string value_, placeholder_, label_;
    bool disabled_ = false;
};

// CheckBox, with its label.
class CheckBox final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "value")) value_ = Bool(attrs, "value");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        box_ = controls::CheckBox();
        Stretch(box_);
        box_.MinWidth(0);
        box_.Click(Guard([this](auto&&, auto&&) {
            value_ = box_.IsChecked() && box_.IsChecked().Value();
            TriggerEvent("change", Detail("value", value_));
        }));
        Sync();
        return box_;
    }
    void Sync() {
        if (!box_) return;
        box_.Content(label_.empty() ? nullptr : winrt::box_value(H(label_)));
        box_.IsChecked(value_);
        box_.IsEnabled(!disabled_);
    }
    controls::CheckBox box_{nullptr};
    std::string label_;
    bool value_ = false, disabled_ = false;
};

// ToggleSwitch. Its `label` is the accessible name: the page draws the words beside it.
class ToggleSwitch final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "value")) value_ = Bool(attrs, "value");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        toggle_ = controls::ToggleSwitch();
        toggle_.OnContent(winrt::box_value(L""));
        toggle_.OffContent(winrt::box_value(L""));
        toggle_.MinWidth(0);
        toggle_.VerticalAlignment(xaml::VerticalAlignment::Center);
        toggle_.Toggled(Guard([this](auto&&, auto&&) {
            if (syncing_) return;
            value_ = toggle_.IsOn();
            TriggerEvent("change", Detail("value", value_));
        }));
        Sync();
        return toggle_;
    }
    void Sync() {
        if (!toggle_) return;
        syncing_ = true;
        toggle_.IsOn(value_);
        toggle_.IsEnabled(!disabled_);
        Name(toggle_, label_);
        syncing_ = false;
    }
    controls::ToggleSwitch toggle_{nullptr};
    std::string label_;
    bool value_ = false, disabled_ = false;
};

// ComboBox: chooses one of `options`.
class ComboBox final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "options")) options_ = Options(Str(attrs, "options")), reload_ = true;
        if (Has(attrs, "value")) value_ = Str(attrs, "value");
        if (Has(attrs, "placeholder")) placeholder_ = Str(attrs, "placeholder");
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        combo_ = controls::ComboBox();
        Stretch(combo_);
        combo_.SelectionChanged(Guard([this](auto&&, auto&&) {
            if (syncing_) return;
            const int index = combo_.SelectedIndex();
            if (index < 0 || index >= (int)options_.size()) return;
            value_ = options_[index].value;
            TriggerEvent("change", Detail("value", value_));
        }));
        Sync();
        return combo_;
    }
    void Sync() {
        if (!combo_) return;
        syncing_ = true;
        if (reload_) {
            reload_ = false;
            combo_.Items().Clear();
            for (const Option& option : options_) {
                controls::ComboBoxItem item;
                item.Content(winrt::box_value(winrt::hstring(option.label)));
                item.IsEnabled(!option.disabled);
                combo_.Items().Append(item);
            }
        }
        int chosen = -1;
        for (size_t i = 0; i < options_.size(); ++i)
            if (options_[i].value == value_) chosen = (int)i;
        combo_.SelectedIndex(chosen);
        combo_.PlaceholderText(H(placeholder_));
        combo_.IsEnabled(!disabled_);
        Name(combo_, label_);
        syncing_ = false;
    }
    controls::ComboBox combo_{nullptr};
    std::vector<Option> options_;
    std::string value_, placeholder_, label_;
    bool disabled_ = false, reload_ = true;
};

controls::MenuFlyout BuildMenu(const json::Value& items, const std::function<void(const std::string&)>& chosen) {
    controls::MenuFlyout menu;
    std::function<void(const json::Value&, winrt::Windows::Foundation::Collections::IVector<controls::MenuFlyoutItemBase>)>
        fill = [&](const json::Value& list, auto target) {
            for (const json::Value& item : list.items) {
                if (item.Get("divider").boolean) {
                    target.Append(controls::MenuFlyoutSeparator());
                    continue;
                }
                const winrt::hstring label = H(item.Get("label").text);
                const json::Value& submenu = item.Get("menu");
                if (!submenu.items.empty()) {
                    controls::MenuFlyoutSubItem sub;
                    sub.Text(label);
                    fill(submenu, sub.Items());
                    target.Append(sub);
                    continue;
                }
                const std::string id = item.Get("id").text.empty() ? item.Get("value").text : item.Get("id").text;
                controls::MenuFlyoutItem entry{nullptr};
                if (item.Get("checked").type == json::Value::Bool) {
                    controls::ToggleMenuFlyoutItem toggle;
                    toggle.IsChecked(item.Get("checked").boolean);
                    entry = toggle;
                } else {
                    entry = controls::MenuFlyoutItem();
                }
                entry.Text(label);
                entry.IsEnabled(!item.Get("disabled").boolean);
                if (item.Get("role").text == "destructive") {
                    entry.Foreground(xaml::Media::SolidColorBrush(winrt::Windows::UI::ColorHelper::FromArgb(255, 196, 43, 28)));
                }
                entry.Click([chosen, id](auto&&, auto&&) { chosen(id); });
                target.Append(entry);
            }
        };
    fill(items, menu.Items());
    return menu;
}

// DropDownButton: keeps saying `label` and opens a menu of `options`.
class DropDownButton final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "options")) options_ = Str(attrs, "options");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        button_ = controls::DropDownButton();
        Stretch(button_);
        Sync();
        return button_;
    }
    void Sync() {
        if (!button_) return;
        button_.Content(winrt::box_value(H(label_)));
        button_.IsEnabled(!disabled_);
        auto menu = BuildMenu(json::Parse(options_), Guard([this](const std::string& value) {
                                  TriggerEvent("select", Detail("value", value));
                              }));
        menu.Placement(controls::Primitives::FlyoutPlacementMode::BottomEdgeAlignedLeft);
        menu.ShouldConstrainToRootBounds(false);
        button_.Flyout(menu);
    }
    controls::DropDownButton button_{nullptr};
    std::string label_, options_ = "[]";
    bool disabled_ = false;
};

// SelectorBar: one of a few `options` side by side, WinUI's segmented choice.
class SelectorBar final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "options")) options_ = Options(Str(attrs, "options")), reload_ = true;
        if (Has(attrs, "value")) value_ = Str(attrs, "value");
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        bar_ = controls::SelectorBar();
        bar_.VerticalAlignment(xaml::VerticalAlignment::Center);
        // Items selected before the bar loads draw no selection until they are selected again.
        bar_.Loaded(Guard([this](auto&&, auto&&) { Sync(); }));
        bar_.SelectionChanged(Guard([this](auto&&, auto&&) {
            if (syncing_) return;
            const auto chosen = bar_.SelectedItem();
            for (size_t i = 0; i < items_.size(); ++i) {
                if (items_[i] == chosen && options_[i].value != value_) {
                    value_ = options_[i].value;
                    TriggerEvent("change", Detail("value", value_));
                }
            }
        }));
        Sync();
        return bar_;
    }
    void Sync() {
        if (!bar_) return;
        syncing_ = true;
        if (reload_) {
            reload_ = false;
            bar_.Items().Clear();
            items_.clear();
            for (const Option& option : options_) {
                controls::SelectorBarItem item;
                item.Text(winrt::hstring(option.label));
                item.IsEnabled(!option.disabled);
                bar_.Items().Append(item);
                items_.push_back(item);
            }
        }
        // SelectorBar draws its selection from each item's IsSelected.
        for (size_t i = 0; i < items_.size(); ++i) items_[i].IsSelected(options_[i].value == value_);
        bar_.IsEnabled(!disabled_);
        Name(bar_, label_);
        syncing_ = false;
    }
    controls::SelectorBar bar_{nullptr};
    std::vector<controls::SelectorBarItem> items_;
    std::vector<Option> options_;
    std::string value_, label_;
    bool disabled_ = false, reload_ = true;
};

// Slider.
class Slider final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "min")) min_ = Num(attrs, "min");
        if (Has(attrs, "max")) max_ = Num(attrs, "max", 1);
        if (Has(attrs, "step")) step_ = Num(attrs, "step");
        if (Has(attrs, "value")) value_ = Num(attrs, "value");
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        slider_ = controls::Slider();
        slider_.HorizontalAlignment(xaml::HorizontalAlignment::Stretch);
        slider_.VerticalAlignment(xaml::VerticalAlignment::Center);
        slider_.ValueChanged(Guard([this](auto&&, auto&&) {
            if (syncing_ || slider_.Value() == value_) return;
            value_ = slider_.Value();
            TriggerEvent("change", Detail("value", value_));
        }));
        Sync();
        return slider_;
    }
    void Sync() {
        if (!slider_) return;
        syncing_ = true;
        const double range = std::max(1e-9, max_ - min_);
        slider_.Minimum(min_);
        slider_.Maximum(max_);
        slider_.StepFrequency(step_ > 0 ? step_ : range / 1000);
        slider_.SmallChange(step_ > 0 ? step_ : range / 100);
        slider_.Value(value_);
        slider_.IsEnabled(!disabled_);
        Name(slider_, label_);
        syncing_ = false;
    }
    controls::Slider slider_{nullptr};
    double min_ = 0, max_ = 1, step_ = 0, value_ = 0;
    std::string label_;
    bool disabled_ = false;
};

// ProgressBar, or ProgressRing with `variant: "ring"`. Without `value` it is indeterminate.
class Progress final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "value")) {
            const auto type = attrs.GetProperty("value").Type();
            determinate_ = type != lynx_value_null && type != lynx_value_undefined && Str(attrs, "value") != "";
            if (determinate_) value_ = std::clamp(Num(attrs, "value"), 0.0, 1.0);
        }
        if (Has(attrs, "variant") && !Built()) ring_ = Str(attrs, "variant") == "ring";
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        if (ring_) {
            ring_control_ = controls::ProgressRing();
            Stretch(ring_control_);
            ring_control_.MinWidth(0);
            ring_control_.MinHeight(0);
        } else {
            bar_ = controls::ProgressBar();
            bar_.HorizontalAlignment(xaml::HorizontalAlignment::Stretch);
            bar_.VerticalAlignment(xaml::VerticalAlignment::Center);
            bar_.Maximum(100);
        }
        Sync();
        if (ring_) return ring_control_;
        return bar_;
    }
    void Sync() {
        if (bar_) {
            bar_.IsIndeterminate(!determinate_);
            bar_.Value(value_ * 100);
            Name(bar_, label_);
        }
        if (ring_control_) {
            ring_control_.IsActive(true);
            ring_control_.IsIndeterminate(!determinate_);
            ring_control_.Maximum(100);
            ring_control_.Value(value_ * 100);
            Name(ring_control_, label_);
        }
    }
    void OnVisible(bool shown) override {
        // An indeterminate ring animates; a hidden one need not.
        if (ring_control_) ring_control_.IsActive(shown);
    }
    controls::ProgressBar bar_{nullptr};
    controls::ProgressRing ring_control_{nullptr};
    std::string label_;
    double value_ = 0;
    bool determinate_ = false, ring_ = false;
};

// DatePicker and TimePicker by `mode` (both for `datetime`), or CalendarView with `variant: "calendar"`.
class DatePicker final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "value")) value_ = Num(attrs, "value");
        if (Has(attrs, "mode") && !Built()) mode_ = Str(attrs, "mode");
        if (Has(attrs, "variant") && !Built()) calendar_ = Str(attrs, "variant") == "calendar";
        if (Has(attrs, "min")) min_ = Num(attrs, "min", NAN);
        if (Has(attrs, "max")) max_ = Num(attrs, "max", NAN);
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    void Changed(double next) {
        if (syncing_ || next == value_) return;
        value_ = next;
        TriggerEvent("change", Detail("value", value_));
    }
    double WithDate(int year, int month, int day) const {
        tm local = Local(value_);
        local.tm_year = year - 1900;
        local.tm_mon = month - 1;
        local.tm_mday = day;
        return FromLocal(local);
    }
    xaml::UIElement Content() override {
        if (calendar_) {
            calendar_view_ = controls::CalendarView();
            Stretch(calendar_view_);
            calendar_view_.SelectionMode(controls::CalendarViewSelectionMode::Single);
            calendar_view_.SelectedDatesChanged(Guard([this](auto&&, controls::CalendarViewSelectedDatesChangedEventArgs const& args) {
                if (!args.AddedDates().Size()) return;
                const tm picked = Local(FromDateTime(args.AddedDates().GetAt(0)));
                Changed(WithDate(picked.tm_year + 1900, picked.tm_mon + 1, picked.tm_mday));
            }));
            Sync();
            return calendar_view_;
        }
        controls::StackPanel panel;
        panel.Orientation(controls::Orientation::Horizontal);
        panel.Spacing(8);
        panel.VerticalAlignment(xaml::VerticalAlignment::Center);
        if (mode_ != "time") {
            date_ = controls::DatePicker();
            date_.MinWidth(0);
            date_.SelectedDateChanged(Guard([this](auto&&, controls::DatePickerSelectedValueChangedEventArgs const& args) {
                if (!args.NewDate()) return;
                const tm picked = Local(FromDateTime(args.NewDate().Value()));
                Changed(WithDate(picked.tm_year + 1900, picked.tm_mon + 1, picked.tm_mday));
            }));
            panel.Children().Append(date_);
        }
        if (mode_ != "date") {
            time_ = controls::TimePicker();
            time_.MinWidth(0);
            time_.SelectedTimeChanged(Guard([this](auto&&, controls::TimePickerSelectedValueChangedEventArgs const& args) {
                if (!args.NewTime()) return;
                const auto minutes = std::chrono::duration_cast<std::chrono::minutes>(args.NewTime().Value()).count();
                tm local = Local(value_);
                local.tm_hour = (int)(minutes / 60);
                local.tm_min = (int)(minutes % 60);
                local.tm_sec = 0;
                Changed(FromLocal(local));
            }));
            panel.Children().Append(time_);
        }
        Sync();
        return panel;
    }
    void Sync() {
        syncing_ = true;
        const auto when = ToDateTime(value_);
        if (calendar_view_) {
            calendar_view_.SelectedDates().Clear();
            calendar_view_.SelectedDates().Append(when);
            calendar_view_.SetDisplayDate(when);
            if (!std::isnan(min_)) calendar_view_.MinDate(ToDateTime(min_));
            if (!std::isnan(max_)) calendar_view_.MaxDate(ToDateTime(max_));
            calendar_view_.IsEnabled(!disabled_);
            Name(calendar_view_, label_);
        }
        if (date_) {
            date_.SelectedDate(winrt::Windows::Foundation::IReference<winrt::Windows::Foundation::DateTime>(when));
            if (!std::isnan(min_)) date_.MinYear(ToDateTime(min_));
            if (!std::isnan(max_)) date_.MaxYear(ToDateTime(max_));
            date_.IsEnabled(!disabled_);
            Name(date_, label_);
        }
        if (time_) {
            const tm local = Local(value_);
            const winrt::Windows::Foundation::TimeSpan span = std::chrono::hours(local.tm_hour) +
                                                               std::chrono::minutes(local.tm_min);
            time_.SelectedTime(winrt::Windows::Foundation::IReference<winrt::Windows::Foundation::TimeSpan>(span));
            time_.IsEnabled(!disabled_);
            Name(time_, label_);
        }
        syncing_ = false;
    }
    controls::CalendarView calendar_view_{nullptr};
    controls::DatePicker date_{nullptr};
    controls::TimePicker time_{nullptr};
    double value_ = 0, min_ = NAN, max_ = NAN;
    std::string mode_ = "date", label_;
    bool calendar_ = false, disabled_ = false;
};

// NumberBox, with WinUI's inline spin buttons. It clamps to `min` and `max`.
class NumberBox final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "value")) value_ = Num(attrs, "value");
        if (Has(attrs, "min")) min_ = Num(attrs, "min", -1e300);
        if (Has(attrs, "max")) max_ = Num(attrs, "max", 1e300);
        if (Has(attrs, "step")) step_ = Num(attrs, "step", 1);
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        box_ = controls::NumberBox();
        Stretch(box_);
        box_.SpinButtonPlacementMode(controls::NumberBoxSpinButtonPlacementMode::Inline);
        box_.ValidationMode(controls::NumberBoxValidationMode::InvalidInputOverwritten);
        box_.ValueChanged(Guard([this](auto&&, controls::NumberBoxValueChangedEventArgs const& args) {
            if (syncing_ || std::isnan(args.NewValue()) || args.NewValue() == value_) return;
            value_ = args.NewValue();
            TriggerEvent("change", Detail("value", value_));
        }));
        Sync();
        return box_;
    }
    void Sync() {
        if (!box_) return;
        syncing_ = true;
        box_.Minimum(min_);
        box_.Maximum(max_);
        box_.SmallChange(step_);
        box_.LargeChange(step_ * 10);
        box_.Value(value_);
        box_.IsEnabled(!disabled_);
        Name(box_, label_);
        syncing_ = false;
    }
    controls::NumberBox box_{nullptr};
    double value_ = 0, min_ = -1e300, max_ = 1e300, step_ = 1;
    std::string label_;
    bool disabled_ = false;
};

bool ParseColor(const std::string& text, winrt::Windows::UI::Color& color) {
    unsigned value = 0;
    if ((text.size() != 7 && text.size() != 9) || text[0] != '#' || sscanf_s(text.c_str() + 1, "%x", &value) != 1)
        return false;
    const BYTE alpha = text.size() == 9 ? value & 0xff : 255;
    if (text.size() == 9) value >>= 8;
    color = winrt::Windows::UI::ColorHelper::FromArgb(alpha, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);
    return true;
}

// ColorPicker: a swatch button whose flyout holds WinUI's ColorPicker. It answers with `#rrggbbaa`.
class ColorPicker final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "value")) ParseColor(Str(attrs, "value"), color_);
        if (Has(attrs, "supportsOpacity")) opacity_ = Bool(attrs, "supportsOpacity");
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        button_ = controls::DropDownButton();
        Stretch(button_);
        swatch_ = xaml::Shapes::Rectangle();
        swatch_.Width(24);
        swatch_.Height(16);
        swatch_.RadiusX(2);
        swatch_.RadiusY(2);
        button_.Content(swatch_);
        picker_ = controls::ColorPicker();
        picker_.ColorSpectrumShape(controls::ColorSpectrumShape::Ring);
        picker_.IsMoreButtonVisible(false);
        picker_.IsColorChannelTextInputVisible(false);
        picker_.IsHexInputVisible(true);
        picker_.ColorChanged(Guard([this](auto&&, controls::ColorChangedEventArgs const& args) {
            if (syncing_) return;
            color_ = args.NewColor();
            swatch_.Fill(xaml::Media::SolidColorBrush(color_));
            char text[10];
            sprintf_s(text, "#%02x%02x%02x%02x", color_.R, color_.G, color_.B, color_.A);
            TriggerEvent("change", Detail("value", std::string(text)));
        }));
        controls::Flyout flyout;
        flyout.ShouldConstrainToRootBounds(false);
        // The swatch sits at the trailing edge of a settings row, so the picker opens toward the page.
        flyout.Placement(controls::Primitives::FlyoutPlacementMode::BottomEdgeAlignedRight);
        flyout.Content(picker_);
        button_.Flyout(flyout);
        Sync();
        return button_;
    }
    void Sync() {
        if (!button_) return;
        syncing_ = true;
        swatch_.Fill(xaml::Media::SolidColorBrush(color_));
        picker_.Color(color_);
        picker_.IsAlphaEnabled(opacity_);
        button_.IsEnabled(!disabled_);
        Name(button_, label_);
        syncing_ = false;
    }
    controls::DropDownButton button_{nullptr};
    controls::ColorPicker picker_{nullptr};
    xaml::Shapes::Rectangle swatch_{nullptr};
    winrt::Windows::UI::Color color_ = winrt::Windows::UI::ColorHelper::FromArgb(255, 0, 0, 0);
    std::string label_;
    bool opacity_ = true, disabled_ = false;
};

// Separator: a one-pixel line in WinUI's divider brush, across or down its frame.
class Separator final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "orientation") && !Built()) vertical_ = Str(attrs, "orientation") == "vertical";
    }

 private:
    xaml::UIElement Content() override {
        return Load(vertical_ ? L"<Rectangle Width='1' HorizontalAlignment='Center' VerticalAlignment='Stretch' "
                                L"Fill='{ThemeResource DividerStrokeColorDefaultBrush}'/>"
                              : L"<Rectangle Height='1' VerticalAlignment='Center' HorizontalAlignment='Stretch' "
                                L"Fill='{ThemeResource DividerStrokeColorDefaultBrush}'/>");
    }
    bool vertical_ = false;
};

// HyperlinkButton: the system opens `url`, and `press` is reported.
class Hyperlink final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "url")) url_ = Str(attrs, "url");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        link_ = controls::HyperlinkButton();
        link_.Padding(xaml::Thickness{4, 2, 4, 2});
        link_.VerticalAlignment(xaml::VerticalAlignment::Center);
        link_.Click(Guard([this](auto&&, auto&&) { TriggerEvent("press", Map()); }));
        Sync();
        return link_;
    }
    void Sync() {
        if (!link_) return;
        link_.Content(winrt::box_value(H(label_)));
        const bool web = url_.rfind("https://", 0) == 0 || url_.rfind("http://", 0) == 0 || url_.rfind("mailto:", 0) == 0;
        if (web) link_.NavigateUri(winrt::Windows::Foundation::Uri(H(url_)));
        else link_.ClearValue(controls::HyperlinkButton::NavigateUriProperty());
    }
    controls::HyperlinkButton link_{nullptr};
    std::string label_, url_;
};

// Expander: WinUI's header and chevron. The page draws what it shows below the header.
class Expander final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        if (Has(attrs, "expanded")) expanded_ = Bool(attrs, "expanded");
        if (Has(attrs, "disabled")) disabled_ = Bool(attrs, "disabled");
        Sync();
    }

 private:
    xaml::UIElement Content() override {
        expander_ = controls::Expander();
        expander_.HorizontalAlignment(xaml::HorizontalAlignment::Stretch);
        expander_.HorizontalContentAlignment(xaml::HorizontalAlignment::Stretch);
        expander_.VerticalAlignment(xaml::VerticalAlignment::Top);
        auto changed = Guard([this](auto&&, auto&&) {
            if (syncing_ || expander_.IsExpanded() == expanded_) return;
            expanded_ = expander_.IsExpanded();
            TriggerEvent("change", Detail("value", expanded_));
        });
        expander_.Expanding(changed);
        expander_.Collapsed(changed);
        Sync();
        return expander_;
    }
    void Sync() {
        if (!expander_) return;
        syncing_ = true;
        expander_.Header(winrt::box_value(H(label_)));
        expander_.IsExpanded(expanded_);
        expander_.IsEnabled(!disabled_);
        syncing_ = false;
    }
    controls::Expander expander_{nullptr};
    std::string label_;
    bool expanded_ = false, disabled_ = false;
};

// ListView: rows of { id, title, subtitle } with WinUI's selection and keyboard. A double click opens one.
class ListView final : public XamlView {
 public:
    using XamlView::XamlView;
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "items")) {
            rows_.clear();
            for (const json::Value& item : json::Parse(Str(attrs, "items")).items)
                rows_.push_back({item.Get("id").text, Wide(item.Get("title").text), Wide(item.Get("subtitle").text)});
            reload_ = true;
        }
        if (Has(attrs, "selected")) selected_ = Str(attrs, "selected");
        if (Has(attrs, "label")) label_ = Str(attrs, "label");
        Sync();
    }

 private:
    struct Row { std::string id; std::wstring title, subtitle; };
    xaml::UIElement Content() override {
        list_ = controls::ListView();
        Stretch(list_);
        list_.SelectionMode(controls::ListViewSelectionMode::Single);
        list_.SelectionChanged(Guard([this](auto&&, auto&&) {
            if (syncing_) return;
            const int index = list_.SelectedIndex();
            if (index < 0 || index >= (int)rows_.size()) return;
            selected_ = rows_[index].id;
            TriggerEvent("select", Detail("id", selected_));
        }));
        list_.DoubleTapped(Guard([this](auto&&, auto&&) {
            const int index = list_.SelectedIndex();
            if (index >= 0 && index < (int)rows_.size()) TriggerEvent("open", Detail("id", rows_[index].id));
        }));
        list_.KeyDown(Guard([this](auto&&, xaml::Input::KeyRoutedEventArgs const& args) {
            const int index = list_.SelectedIndex();
            if (args.Key() == winrt::Windows::System::VirtualKey::Enter && index >= 0 && index < (int)rows_.size())
                TriggerEvent("open", Detail("id", rows_[index].id));
        }));
        Sync();
        return list_;
    }
    void Sync() {
        if (!list_) return;
        syncing_ = true;
        if (reload_) {
            reload_ = false;
            list_.Items().Clear();
            for (const Row& row : rows_) {
                std::wstring markup = L"<StackPanel Padding='0,6,0,6'><TextBlock Text=\"" + Escape(row.title) +
                                      L"\" Style='{StaticResource BodyTextBlockStyle}'/>";
                if (!row.subtitle.empty()) {
                    markup += L"<TextBlock Text=\"" + Escape(row.subtitle) +
                              L"\" Style='{StaticResource CaptionTextBlockStyle}' "
                              L"Foreground='{ThemeResource TextFillColorSecondaryBrush}'/>";
                }
                markup += L"</StackPanel>";
                list_.Items().Append(Load(markup));
            }
        }
        int index = -1;
        for (size_t i = 0; i < rows_.size(); ++i)
            if (rows_[i].id == selected_) index = (int)i;
        list_.SelectedIndex(index);
        Name(list_, label_);
        syncing_ = false;
    }
    controls::ListView list_{nullptr};
    std::vector<Row> rows_;
    std::string selected_, label_;
    bool reload_ = true;
};

/**
 * A transparent island over the Lynx view, for what WinUI shows above the page: the whole view for a
 * dialog, which centers on it and dims it, or one pixel at a point to anchor a menu, whose windowed
 * popup leaves the island. Sibling windows clip each other, so a large one hides the controls below.
 */
class Overlay {
 public:
    bool Open(HWND host, const RECT* area = nullptr) {
        if (!StartXaml() || !host) return false;
        RECT place;
        if (area) {
            place = *area;
        } else {
            GetClientRect(host, &place);
        }
        const int width = std::max(1L, place.right - place.left), height = std::max(1L, place.bottom - place.top);
        window_ = CreateWindowExW(0, L"STATIC", L"", WS_CHILD | WS_CLIPCHILDREN, place.left, place.top, width, height,
                                  host, nullptr, Module(), nullptr);
        SetWindowPos(window_, HWND_TOP, place.left, place.top, width, height, SWP_SHOWWINDOW | SWP_NOACTIVATE);
        surface_ = controls::Grid();
        surface_.Background(xaml::Media::SolidColorBrush(winrt::Microsoft::UI::Colors::Transparent()));
        island_.Create(window_, surface_);
        island_.Theme(DarkTheme());
        island_.Place(0, 0, width, height);
        return true;
    }
    void Close() {
        island_.Close();
        if (window_ && IsWindow(window_)) DestroyWindow(window_);
        window_ = nullptr;
    }
    controls::Grid Surface() const { return surface_; }
    xaml::XamlRoot Root() const { return island_.Root(); }

 private:
    Island island_;
    controls::Grid surface_{nullptr};
    HWND window_ = nullptr;
};

// ContextMenu: no window of its own. A right click inside it, on the Lynx view, opens a MenuFlyout.
class ContextMenu;
std::vector<ContextMenu*>& Menus() {
    static std::vector<ContextMenu*> menus;
    return menus;
}
LRESULT CALLBACK HostProc(HWND, UINT, WPARAM, LPARAM, UINT_PTR, DWORD_PTR);

class ContextMenu final : public ControlView {
 public:
    using ControlView::ControlView;
    ~ContextMenu() override {
        std::erase(Menus(), this);
        overlay_.Close();
    }
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "items")) items_ = Str(attrs, "items");
    }
    bool Contains(double x, double y) const {
        double left, top, width, height;
        return VisibleRect(left, top, width, height) && x >= left && y >= top && x < left + width && y < top + height;
    }
    void Open(double x, double y) {
        Defer(this, [this, x, y] {
            overlay_.Close();
            const RECT anchor = {Px(x), Px(y), Px(x) + 1, Px(y) + 1};
            if (!overlay_.Open(Host(), &anchor)) return;
            DebugLog("context menu at %ld,%ld", anchor.left, anchor.top);
            auto alive = alive_;
            auto menu = BuildMenu(json::Parse(items_), [this, alive](const std::string& id) {
                if (*alive) TriggerEvent("select", Detail("id", id));
            });
            menu.Closed([this, alive](auto&&, auto&&) {
                if (*alive) Defer(this, [this] { overlay_.Close(); });
            });
            menu.ShouldConstrainToRootBounds(false);
            xaml::Controls::Primitives::FlyoutShowOptions options;
            options.Position(winrt::Windows::Foundation::Point{0, 0});
            options.ShowMode(xaml::Controls::Primitives::FlyoutShowMode::Standard);
            try {
                menu.ShowAt(overlay_.Surface(), options);
            } catch (const winrt::hresult_error& failure) {
                DebugLog("context menu failed: %s", Utf8(failure.message()).c_str());
                overlay_.Close();
            }
        });
    }

 private:
    bool Windowless() const override { return true; }
    void Build() override {
        Menus().push_back(this);
        if (HWND host = Host()) SetWindowSubclass(host, HostProc, 0x5c11, 0);
    }
    void Place(int, int, int, int) override {}
    void OnDestroy() override {
        *alive_ = false;
        ControlView::OnDestroy();
    }
    std::string items_ = "[]";
    Overlay overlay_;
    std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
};

LRESULT CALLBACK HostProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam, UINT_PTR, DWORD_PTR) {
    if (message == WM_RBUTTONUP) {
        const int x = (short)LOWORD(lparam), y = (short)HIWORD(lparam);
        DebugLog("right click %d,%d over %zu menus", x, y, Menus().size());
        // The innermost menu is the one created last.
        for (auto it = Menus().rbegin(); it != Menus().rend(); ++it) {
            const double scale = (*it)->Scale();
            if (!(*it)->Contains(x / scale, y / scale)) continue;
            (*it)->Open(x / scale, y / scale);
            break;
        }
    } else if (message == WM_NCDESTROY) {
        RemoveWindowSubclass(hwnd, HostProc, 0x5c11);
    }
    return DefSubclassProc(hwnd, message, wparam, lparam);
}

// ContentDialog: over the whole window, with WinUI's primary, secondary and close buttons.
class ContentDialog final : public ControlView {
 public:
    using ControlView::ControlView;
    ~ContentDialog() override { overlay_.Close(); }
    void OnPropertiesChanged(const LynxValue& attrs, const LynxValue&) override {
        if (Has(attrs, "title")) title_ = Str(attrs, "title");
        if (Has(attrs, "message")) message_ = Str(attrs, "message");
        if (Has(attrs, "actions")) actions_ = Str(attrs, "actions");
        if (Has(attrs, "presented")) {
            const bool presented = Bool(attrs, "presented");
            if (presented && !showing_) {
                showing_ = true;
                Defer(this, [this] { Show(); });
            } else if (!presented && dialog_) {
                dialog_.Hide();
            }
        }
    }

 private:
    bool Windowless() const override { return true; }
    void Build() override {}
    void Place(int, int, int, int) override {}
    void OnDestroy() override {
        *alive_ = false;
        if (dialog_) dialog_.Hide();
        ControlView::OnDestroy();
    }
    void Show() {
        if (!overlay_.Open(Host())) {
            showing_ = false;
            TriggerEvent("dismiss", Map());
            return;
        }
        dialog_ = controls::ContentDialog();
        dialog_.XamlRoot(overlay_.Root());
        dialog_.Title(winrt::box_value(H(title_)));
        controls::TextBlock body;
        body.Text(H(message_));
        body.TextWrapping(xaml::TextWrapping::Wrap);
        dialog_.Content(body);
        std::string primary, secondary, close;
        for (const json::Value& action : json::Parse(actions_).items) {
            const std::string id = action.Get("id").text;
            const winrt::hstring label = H(action.Get("label").text);
            if (action.Get("role").text == "cancel" && close.empty()) {
                close = id;
                dialog_.CloseButtonText(label);
            } else if (primary.empty()) {
                primary = id;
                dialog_.PrimaryButtonText(label);
            } else if (secondary.empty()) {
                secondary = id;
                dialog_.SecondaryButtonText(label);
            }
        }
        if (primary.empty() && close.empty()) dialog_.CloseButtonText(L"OK");
        dialog_.DefaultButton(primary.empty() ? controls::ContentDialogButton::Close : controls::ContentDialogButton::Primary);
        auto alive = alive_;
        dialog_.ShowAsync().Completed([this, alive, primary, secondary, close](auto&& operation, auto&&) {
            if (!*alive) return;
            const auto result = operation.GetResults();
            const std::string id = result == controls::ContentDialogResult::Primary     ? primary
                                   : result == controls::ContentDialogResult::Secondary ? secondary
                                                                                        : close;
            Defer(this, [this, id] {
                dialog_ = nullptr;
                overlay_.Close();
                showing_ = false;
                if (!id.empty()) TriggerEvent("action", Detail("id", id));
                TriggerEvent("dismiss", Map());
            });
        });
    }
    std::string title_, message_, actions_ = "[]";
    bool showing_ = false;
    controls::ContentDialog dialog_{nullptr};
    Overlay overlay_;
    std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
};

template <typename T>
lynx_native_view_t* Create(void* view) { return (new T(view))->native_view(); }
lynx_native_view_t* CreatePasswordBox(void* view) { return (new TextBox(view, true))->native_view(); }
lynx_native_view_t* CreateTextBox(void* view) { return (new TextBox(view, false))->native_view(); }

struct Element {
    const char* tag;
    lynx_native_view_creator create;
};
const Element kElements[] = {
    {"native-winui-button", Create<Button>},
    {"native-winui-text-box", CreateTextBox},
    {"native-winui-password-box", CreatePasswordBox},
    {"native-winui-check-box", Create<CheckBox>},
    {"native-winui-toggle-switch", Create<ToggleSwitch>},
    {"native-winui-combo-box", Create<ComboBox>},
    {"native-winui-drop-down-button", Create<DropDownButton>},
    {"native-winui-selector-bar", Create<SelectorBar>},
    {"native-winui-slider", Create<Slider>},
    {"native-winui-progress", Create<Progress>},
    {"native-winui-date-picker", Create<DatePicker>},
    {"native-winui-number-box", Create<NumberBox>},
    {"native-winui-color-picker", Create<ColorPicker>},
    {"native-winui-separator", Create<Separator>},
    {"native-winui-hyperlink", Create<Hyperlink>},
    {"native-winui-expander", Create<Expander>},
    {"native-winui-context-menu", Create<ContextMenu>},
    {"native-winui-list-view", Create<ListView>},
    {"native-winui-content-dialog", Create<ContentDialog>},
};

void OnLynxView(lynx_extension_module_t*, lynx_view_t* view) {
    for (const Element& element : kElements) lynx_view_register_native_view(view, element.tag, element.create, view);
}

lynx_extension_module_t* CreateModule(void* opaque) {
    lynx_extension_module_t* module = lynx_extension_module_create(opaque);
    lynx_extension_module_bind_lynx_view_create(module, OnLynxView);
    return module;
}
}  // namespace

std::vector<std::string> WindowElementTags();
void RegisterWindowElements();

std::vector<std::string> ElementTags() {
    std::vector<std::string> tags = WindowElementTags();
    for (const Element& element : kElements) tags.push_back(element.tag);
    return tags;
}

/** Registers the elements with Lynx. Only once WinUI has started, so the page falls back otherwise. */
void RegisterElements() {
    lynx_env_register_extension_module("SveltynxWinUI", CreateModule, false, nullptr);
    RegisterWindowElements();
}

}  // namespace sveltynx::win
