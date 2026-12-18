#pragma once

#import <AppKit/AppKit.h>

#include <lynx_native_view.h>
#include <string>

@interface SveltynxControlClipView : NSView
@end

#include <memory>

namespace sveltynx::desktop {
inline void OnMain(void (^work)(void)) {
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
            OnVisible(false);
            [clip_view_ removeFromSuperview];
        });
    }

    void OnDestroy() override {
        OnDetach();
        auto alive = alive_;
        OnMain(^{
            *alive = false;
            clip_view_ = nil;
        });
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
            // Not waited for: each scroll sends this to every control, and waiting on the main
            // thread for each one holds Lynx's frames up. Blocks run in order and skip a control
            // that has gone.
            auto alive = alive_;
            dispatch_async(dispatch_get_main_queue(), ^{
                if (!*alive) return;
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
            NSView* control = Control();
            focused = control.window && !control.isHiddenOrHasHiddenAncestor &&
                control.acceptsFirstResponder && [control.window makeFirstResponder:control];
        });
        reply(focused ? kSuccess : kInvalidStateError,
              lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsNullTag));
    }

 protected:
    virtual NSView* Control() const = 0;
    virtual void OnVisible(bool) {}

 private:
    void UpdateFrame() {
        if (!has_layout_ || !has_geometry_) return;
        NSView* parent = (__bridge NSView*)lynx_view_get_native_window(view_);
        NSView* control = Control();
        if (!parent || !control) return;
        if (!clip_view_) {
            clip_view_ = [SveltynxControlClipView new];
            clip_view_.clipsToBounds = YES;
            [clip_view_ addSubview:control];
        }
        if (clip_view_.superview != parent) {
            parent.window.autorecalculatesKeyViewLoop = YES;
            [parent addSubview:clip_view_];
        }

        const NSRect frame = NSOffsetRect(has_measured_frame_ ? measured_frame_ : layout_,
                                         -scroll_.x, -scroll_.y);
        const NSRect viewport = NSMakeRect(0, 0, NSWidth(parent.bounds), NSHeight(parent.bounds));
        const NSRect clip = has_clip_ ? NSIntersectionRect(viewport, clip_) : viewport;
        visible_frame_ = NSIntersectionRect(clip, frame);
        const bool hidden = hidden_ || NSIsEmptyRect(visible_frame_);
        if (clip_view_.hidden != hidden) clip_view_.hidden = hidden;
        // Scrolling moves every control, so one out of sight is left where it is, and frames are
        // only set when they change: moving a control that SwiftUI draws makes it work again.
        if (!hidden) {
            const CGFloat y = parent.isFlipped ? NSMinY(clip) : NSHeight(viewport) - NSMaxY(clip);
            const NSRect clip_frame = NSMakeRect(NSMinX(clip), y, NSWidth(clip), NSHeight(clip));
            const NSRect control_frame = NSOffsetRect(frame, -NSMinX(clip), -NSMinY(clip));
            if (!NSEqualRects(clip_view_.frame, clip_frame)) clip_view_.frame = clip_frame;
            if (!NSEqualRects(control.frame, control_frame)) control.frame = control_frame;
        }
        OnVisible(!hidden);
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
    std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
};
}  // namespace sveltynx::desktop
