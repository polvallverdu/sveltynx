#import <AVKit/AVKit.h>

#include <lynx/registration.h>

#include "overlay-view.h"
#include "video-player.h"

@interface SveltynxVideoView : AVPlayerView <AVPlayerViewDelegate, AVPlayerViewPictureInPictureDelegate>
@property(nonatomic, copy) void (^event)(const char*);
@property(nonatomic, copy) NSNumber* playerKey;
@property(nonatomic) BOOL visibleInLynx;
@property(nonatomic) BOOL handlesInput;
- (BOOL)setFullscreen:(BOOL)enabled;
- (void)dispose;
@end

@implementation SveltynxVideoView {
    id _registry;
    __weak AVPlayerItem* _firstFrame;
    BOOL _disposed;
    BOOL _nativeFullscreen;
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
        self.player = player;
    }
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
- (void)playerViewDidStartPictureInPicture:(AVPlayerView*)playerView {
    if (self.event) self.event("pictureinpicturestart");
}
- (void)playerViewDidStopPictureInPicture:(AVPlayerView*)playerView {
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
    self.player = nil;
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
            view_ = [SveltynxVideoView new];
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
        } else {
            ControlView::OnMethodInvoked(method, params, std::move(reply));
        }
    }

    void OnDestroy() override {
        OnMain(^{ [view_ dispose]; });
        ControlView::OnDestroy();
        OnMain(^{ view_ = nil; });
    }

 private:
    NSView* Control() const override { return view_; }
    void OnVisible(bool visible) override { view_.visibleInLynx = visible; }
    SveltynxVideoView* view_ = nil;
};

lynx_native_view_t* CreateVideo(void* view) { return (new VideoView(view))->native_view(); }
}

LYNX_REGISTER_ELEMENT("SveltynxDesktopVideo", "native-video", CreateVideo, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxDesktopVideoSurface", "native-video-surface", CreateVideo, false, nullptr)
