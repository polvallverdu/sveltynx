#import <AVKit/AVKit.h>

#include <lynx/registration.h>

#include "overlay-view.h"
#include "video-picture-in-picture.h"
#include "video-player.h"

@interface SveltynxVideoView : AVPlayerView <AVPlayerViewDelegate, AVPlayerViewPictureInPictureDelegate>
@property(nonatomic, copy) void (^event)(const char*);
@property(nonatomic, copy) NSNumber* playerKey;
@property(nonatomic) BOOL visibleInLynx;
@property(nonatomic) BOOL handlesInput;
- (BOOL)setFullscreen:(BOOL)enabled;
- (void)setPictureInPicture:(BOOL)enabled reply:(SveltynxPictureInPictureReply)reply;
- (void)dispose;
@end

@implementation SveltynxVideoView {
    id _registry;
    __weak AVPlayerItem* _firstFrame;
    BOOL _disposed;
    BOOL _nativeFullscreen;
    BOOL _nativePictureInPicture;
    SveltynxPictureInPicture* _picture;
    NSTextField* _caption;
    NSLayoutConstraint* _captionBottom;
    NSArray* _menuTracks;
    NSMenu* _subtitlesMenu;
}

- (instancetype)init {
    self = [super initWithFrame:NSZeroRect];
    if (self) {
        self.controlsStyle = AVPlayerViewControlsStyleInline;
        self.showsFullScreenToggleButton = YES;
        self.videoGravity = AVLayerVideoGravityResizeAspect;
        self.updatesNowPlayingInfoCenter = NO;
        self.pictureInPictureDelegate = self;
        if (@available(macOS 12, *)) self.delegate = self;
        self.handlesInput = YES;
        [self addObserver:self forKeyPath:@"readyForDisplay" options:NSKeyValueObservingOptionNew context:nullptr];
        __weak SveltynxVideoView* watching = self;
        _registry = [NSNotificationCenter.defaultCenter
            addObserverForName:sveltynx::desktop::VideoPlayerChanged object:nil queue:nil
            usingBlock:^(NSNotification* note) {
                SveltynxVideoView* view = watching;
                if ([view.playerKey isEqual:note.object]) [view bindPlayer];
            }];
    }
    return self;
}

- (void)setPlayerKey:(NSNumber*)key {
    if ([_playerKey isEqual:key]) return;
    _playerKey = key;
    [self bindPlayer];
}

- (void)bindPlayer {
    AVPlayer* player = self.playerKey ? sveltynx::desktop::VideoPlayerForKey(self.playerKey) : nil;
    if (self.player != player) {
        _firstFrame = nil;
        [_picture dispose];
        _picture = nil;
        self.player = player;
    }
    [self updateSubtitles];
}

- (void)setHandlesInput:(BOOL)enabled {
    _handlesInput = enabled;
    [self updateSubtitles];
}

- (void)selectSubtitle:(NSMenuItem*)item {
    if (!self.playerKey) return;
    sveltynx::desktop::VideoSelectExternalSubtitle(self.playerKey, item.representedObject);
}

- (void)updateMenu {
    NSArray* tracks = self.playerKey && self.handlesInput
        ? sveltynx::desktop::VideoExternalSubtitles(self.playerKey) : nil;
    if (!tracks.count) {
        self.actionPopUpButtonMenu = nil;
        _menuTracks = nil;
        _subtitlesMenu = nil;
        return;
    }
    if (_menuTracks != tracks) {
        _menuTracks = tracks;
        _subtitlesMenu = [[NSMenu alloc] initWithTitle:@"External Subtitles"];
        NSMenuItem* off = [_subtitlesMenu addItemWithTitle:@"Off" action:@selector(selectSubtitle:) keyEquivalent:@""];
        off.target = self;
        for (NSDictionary* track in tracks) {
            NSString* title = [track[@"label"] isKindOfClass:NSString.class] ? track[@"label"] : track[@"language"];
            if (![title isKindOfClass:NSString.class] || !title.length) title = @"Subtitles";
            NSMenuItem* item = [_subtitlesMenu addItemWithTitle:title action:@selector(selectSubtitle:) keyEquivalent:@""];
            item.target = self;
            item.representedObject = track[@"id"];
        }
        NSMenu* actions = [NSMenu new];
        NSMenuItem* section = [actions addItemWithTitle:@"External Subtitles" action:nil keyEquivalent:@""];
        section.submenu = _subtitlesMenu;
        self.actionPopUpButtonMenu = actions;
    }
    NSString* selected = sveltynx::desktop::VideoSelectedExternalSubtitle(self.playerKey);
    for (NSMenuItem* item in _subtitlesMenu.itemArray) {
        item.state = item.representedObject ? ([item.representedObject isEqual:selected] ? NSControlStateValueOn : NSControlStateValueOff)
            : (selected ? NSControlStateValueOff : NSControlStateValueOn);
    }
}

- (void)updateSubtitles {
    if (_disposed) return;
    [self updateMenu];
    NSString* text = self.playerKey ? sveltynx::desktop::VideoCaptionForKey(self.playerKey) : nil;
    if (!text.length) {
        _caption.hidden = YES;
        return;
    }
    NSView* overlay = self.contentOverlayView;
    if (!overlay) return;
    if (_caption.superview != overlay) {
        [_caption removeFromSuperview];
        _caption = [NSTextField wrappingLabelWithString:@""];
        _caption.translatesAutoresizingMaskIntoConstraints = NO;
        _caption.alignment = NSTextAlignmentCenter;
        _caption.font = [NSFont systemFontOfSize:15 weight:NSFontWeightSemibold];
        _caption.textColor = NSColor.whiteColor;
        _caption.backgroundColor = [NSColor.blackColor colorWithAlphaComponent:0.75];
        _caption.drawsBackground = YES;
        [_caption setAccessibilityLabel:@"Subtitles"];
        [overlay addSubview:_caption];
        _captionBottom = [_caption.bottomAnchor constraintEqualToAnchor:overlay.bottomAnchor constant:-12];
        [NSLayoutConstraint activateConstraints:@[
            [_caption.centerXAnchor constraintEqualToAnchor:overlay.centerXAnchor],
            [_caption.widthAnchor constraintLessThanOrEqualToAnchor:overlay.widthAnchor multiplier:0.86],
            _captionBottom,
        ]];
    }
    _captionBottom.constant = self.handlesInput ? -45 : -12;
    if (![_caption.stringValue isEqualToString:text]) _caption.stringValue = text;
    _caption.hidden = NO;
}

- (void)setVisibleInLynx:(BOOL)visible {
    _visibleInLynx = visible;
    if (visible) [self checkDisplay];
}

- (NSView*)hitTest:(NSPoint)point {
    return self.handlesInput || self.inFullScreenMode || _nativeFullscreen ? [super hitTest:point] : nil;
}

- (void)observeValueForKeyPath:(NSString*)key ofObject:(id)object
                       change:(NSDictionary*)change context:(void*)context {
    dispatch_async(dispatch_get_main_queue(), ^{ [self checkDisplay]; });
}

- (void)checkDisplay {
    AVPlayerItem* item = self.player.currentItem;
    if (!_disposed && self.visibleInLynx && self.readyForDisplay && item && _firstFrame != item) {
        [self updateSubtitles];
        _firstFrame = item;
        if (self.event) self.event("firstframerender");
    }
}

- (BOOL)setFullscreen:(BOOL)enabled {
    if (enabled == self.inFullScreenMode) return YES;
    if (enabled) {
        NSScreen* screen = self.window.screen;
        if (!screen || !self.player || ![self enterFullScreenMode:screen withOptions:
            @{NSFullScreenModeAllScreens: @NO}]) return NO;
        if (self.event) self.event("fullscreenenter");
    } else {
        [self exitFullScreenModeWithOptions:nil];
        if (self.event) self.event("fullscreenexit");
    }
    return YES;
}

- (void)cancelOperation:(id)sender {
    if (self.inFullScreenMode) [self setFullscreen:NO];
    else [super cancelOperation:sender];
}

- (void)playerViewDidEnterFullScreen:(AVPlayerView*)playerView {
    _nativeFullscreen = YES;
    if (self.event) self.event("fullscreenenter");
}
- (void)playerViewDidExitFullScreen:(AVPlayerView*)playerView {
    _nativeFullscreen = NO;
    if (self.event) self.event("fullscreenexit");
}
- (void)setPictureInPicture:(BOOL)enabled reply:(SveltynxPictureInPictureReply)reply {
    if (enabled && !self.allowsPictureInPicturePlayback) {
        reply(@"ERR_PIP_UNSUPPORTED", @"Picture in picture is disabled for this video view");
        return;
    }
    if (_nativePictureInPicture) {
        if (enabled) reply(nil, nil);
        else reply(@"ERR_PIP_NOT_READY", @"Use the picture-in-picture window to close native playback");
        return;
    }
    if (!_picture) {
        if (!enabled) { reply(nil, nil); return; }
        _picture = [SveltynxPictureInPicture new];
        __weak SveltynxVideoView* watching = self;
        _picture.didChange = ^(BOOL active) {
            SveltynxVideoView* view = watching;
            if (view.event) view.event(active ? "pictureinpicturestart" : "pictureinpicturestop");
        };
    }
    if (enabled) {
        NSView* overlay = self.contentOverlayView;
        NSView* source = overlay.window && !NSIsEmptyRect(overlay.bounds) ? overlay : self;
        [_picture start:self.player from:source gravity:self.videoGravity reply:reply];
    } else [_picture stop:reply];
}

- (void)playerViewDidStartPictureInPicture:(AVPlayerView*)playerView {
    _nativePictureInPicture = YES;
    if (self.event) self.event("pictureinpicturestart");
}
- (void)playerViewDidStopPictureInPicture:(AVPlayerView*)playerView {
    _nativePictureInPicture = NO;
    if (self.event) self.event("pictureinpicturestop");
}

- (void)dispose {
    if (_disposed) return;
    _disposed = YES;
    self.event = nil;
    [self removeObserver:self forKeyPath:@"readyForDisplay"];
    [NSNotificationCenter.defaultCenter removeObserver:_registry];
    _registry = nil;
    [self setFullscreen:NO];
    [_picture dispose];
    _picture = nil;
    self.player = nil;
    [_caption removeFromSuperview];
    self.actionPopUpButtonMenu = nil;
    self.pictureInPictureDelegate = nil;
    if (@available(macOS 12, *)) self.delegate = nil;
}
@end

namespace {
using Value = lynx::pub::LynxValue;
using sveltynx::desktop::ControlView;
using sveltynx::desktop::OnMain;

class VideoView final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            container_ = [SveltynxControlClipView new];
            view_ = [SveltynxVideoView new];
            view_.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            [container_ addSubview:view_];
            view_.event = ^(const char* name) {
                TriggerEvent(name, Value(Value::kCreateAsMapTag));
            };
        });
        return true;
    }

    void OnPropertiesChanged(const Value& attrs, const Value&) override {
        OnMain(^{
            if (attrs.HasProperty("player")) {
                const double key = attrs.GetProperty("player").Number();
                view_.playerKey = key > 0 ? @(static_cast<uint64_t>(key)) : nil;
            }
            if (attrs.HasProperty("content-fit")) {
                const std::string fit = attrs.GetProperty("content-fit").StdString();
                view_.videoGravity = fit == "cover" ? AVLayerVideoGravityResizeAspectFill :
                    fit == "fill" ? AVLayerVideoGravityResize : AVLayerVideoGravityResizeAspect;
            }
            if (attrs.HasProperty("native-controls")) {
                const bool controls = attrs.GetProperty("native-controls").Bool();
                view_.controlsStyle = controls ? AVPlayerViewControlsStyleInline : AVPlayerViewControlsStyleNone;
                view_.handlesInput = controls;
            }
            if (attrs.HasProperty("allows-picture-in-picture")) {
                view_.allowsPictureInPicturePlayback = attrs.GetProperty("allows-picture-in-picture").Bool();
            }
        });
    }

    void OnMethodInvoked(const char* method, const Value& params,
                         std::function<void(int, Value&&)> reply) override {
        const std::string name = method ? method : "";
        if (name == "enterFullscreen" || name == "exitFullscreen") {
            __block BOOL complete = NO;
            OnMain(^{ complete = [view_ setFullscreen:name == "enterFullscreen"]; });
            reply(complete ? kSuccess : kInvalidStateError, Value(Value::kCreateAsNullTag));
        } else if (name == "startPictureInPicture" || name == "stopPictureInPicture") {
            OnMain(^{
                SveltynxPictureInPictureReply answer = ^(NSString* code, NSString* message) {
                    Value result(Value::kCreateAsMapTag);
                    if (code) {
                        result.SetProperty("code", Value(code.UTF8String));
                        result.SetProperty("message", Value(message.UTF8String ?: ""));
                    }
                    reply(kSuccess, std::move(result));
                };
                if (view_) [view_ setPictureInPicture:name == "startPictureInPicture" reply:answer];
                else answer(@"ERR_PIP_NOT_READY", @"The video view was removed");
            });
        } else {
            ControlView::OnMethodInvoked(method, params, std::move(reply));
        }
    }

    void OnDestroy() override {
        OnMain(^{ [view_ dispose]; });
        ControlView::OnDestroy();
        OnMain(^{
            view_ = nil;
            container_ = nil;
        });
    }

 private:
    NSView* Control() const override { return container_; }
    void OnVisible(bool visible) override { view_.visibleInLynx = visible; }
    SveltynxVideoView* view_ = nil;
    SveltynxControlClipView* container_ = nil;
};

lynx_native_view_t* CreateVideo(void* view) { return (new VideoView(view))->native_view(); }
}

LYNX_REGISTER_ELEMENT("SveltynxDesktopVideo", "native-video", CreateVideo, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxDesktopVideoSurface", "native-video-surface", CreateVideo, false, nullptr)
