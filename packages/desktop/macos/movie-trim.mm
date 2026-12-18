#import <AVKit/AVKit.h>

#include "movie-trim.h"

namespace {
using sveltynx::desktop::FinishJSON;

NSDictionary* Failure(NSString* message) {
    return @{@"error": @{@"code": @"ERR_FAILED_TO_EDIT", @"message": message}};
}

NSString* ExportPreset(id quality) {
    if ([quality isKindOfClass:NSNumber.class]) {
        switch ([quality integerValue]) {
            case 1: return AVAssetExportPresetMediumQuality;
            case 2: return AVAssetExportPresetLowQuality;
            case 3: return AVAssetExportPreset640x480;
            case 4: return AVAssetExportPreset1280x720;
            case 5: return AVAssetExportPreset960x540;
        }
    }
    return AVAssetExportPresetHighestQuality;
}

void Export(AVURLAsset* asset, CMTimeRange range, NSString* preset, napi_threadsafe_function callback) {
    if (!CMTIMERANGE_IS_VALID(range) || !CMTIME_IS_NUMERIC(range.duration) ||
        CMTimeCompare(range.duration, kCMTimeZero) <= 0) {
        FinishJSON(callback, Failure(@"Select a positive range of the video"));
        return;
    }
    AVAssetExportSession* session = [[AVAssetExportSession alloc] initWithAsset:asset presetName:preset];
    NSArray* types = session.supportedFileTypes;
    const bool mov = [types containsObject:AVFileTypeQuickTimeMovie];
    if (!mov && ![types containsObject:AVFileTypeMPEG4]) {
        FinishJSON(callback, Failure(@"Could not export this video"));
        return;
    }
    NSURL* output = [asset.URL.URLByDeletingLastPathComponent URLByAppendingPathComponent:
        [NSUUID.UUID.UUIDString stringByAppendingPathExtension:mov ? @"mov" : @"mp4"]];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    session.outputURL = output;
    session.outputFileType = mov ? AVFileTypeQuickTimeMovie : AVFileTypeMPEG4;
    session.timeRange = range;
    [session exportAsynchronouslyWithCompletionHandler:^{
        if (session.status == AVAssetExportSessionStatusCompleted) {
            [NSFileManager.defaultManager removeItemAtURL:asset.URL error:nullptr];
            FinishJSON(callback, @{@"value": output.absoluteString});
        } else {
            [NSFileManager.defaultManager removeItemAtURL:output error:nullptr];
            FinishJSON(callback, Failure(session.error.localizedDescription ?: @"Could not export the video"));
        }
    }];
#pragma clang diagnostic pop
}
}

@interface SveltynxMovieTrimSheet : NSObject
- (void)show:(AVURLAsset*)asset inWindow:(NSWindow*)parent preset:(NSString*)preset
        callback:(napi_threadsafe_function)callback;
@end

@implementation SveltynxMovieTrimSheet {
    __weak NSWindow* _parent;
    NSPanel* _panel;
    id _closing;
    AVPlayerItem* _item;
    AVPlayerView* _playerView;
    NSButton* _trim;
    NSTextField* _status;
    NSString* _error;
    BOOL _finished;
    BOOL _trimming;
}

- (void)show:(AVURLAsset*)asset inWindow:(NSWindow*)parent preset:(NSString*)preset
        callback:(napi_threadsafe_function)callback {
    _parent = parent;
    _panel = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, 720, 510)
       styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
    _panel.title = @"Trim Video";

    _playerView = [[AVPlayerView alloc] initWithFrame:NSMakeRect(20, 62, 680, 428)];
    _item = [AVPlayerItem playerItemWithAsset:asset];
    _playerView.player = [AVPlayer playerWithPlayerItem:_item];
    _playerView.controlsStyle = AVPlayerViewControlsStyleInline;
    [_panel.contentView addSubview:_playerView];

    _status = [NSTextField labelWithString:@"Opening video…"];
    _status.frame = NSMakeRect(20, 24, 448, 20);
    [_panel.contentView addSubview:_status];
    NSButton* cancel = [NSButton buttonWithTitle:@"Cancel" target:self action:@selector(cancel:)];
    cancel.frame = NSMakeRect(505, 15, 91, 32);
    cancel.keyEquivalent = @"\033";
    [_panel.contentView addSubview:cancel];
    _trim = [NSButton buttonWithTitle:@"Trim…" target:self action:@selector(beginTrim:)];
    _trim.frame = NSMakeRect(609, 15, 91, 32);
    _trim.keyEquivalent = @"\r";
    _trim.enabled = NO;
    [_panel.contentView addSubview:_trim];

    __weak SveltynxMovieTrimSheet* watching = self;
    _closing = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowWillCloseNotification
        object:parent queue:nil usingBlock:^(NSNotification*) { [watching cancel:nil]; }];
    [_item addObserver:self forKeyPath:@"status" options:NSKeyValueObservingOptionNew context:nullptr];
    [_playerView addObserver:self forKeyPath:@"canBeginTrimming" options:NSKeyValueObservingOptionNew context:nullptr];
    [parent beginSheet:_panel completionHandler:^(NSModalResponse response) {
        self->_finished = YES;
        [NSNotificationCenter.defaultCenter removeObserver:self->_closing];
        [self->_item removeObserver:self forKeyPath:@"status"];
        [self->_playerView removeObserver:self forKeyPath:@"canBeginTrimming"];
        [self->_playerView.player pause];
        [self->_panel orderOut:nil];

        if (self->_error) {
            FinishJSON(callback, Failure(self->_error));
        } else if (response != NSModalResponseOK) {
            FinishJSON(callback, @{@"value": NSNull.null});
        } else {
            CMTime start = self->_item.reversePlaybackEndTime;
            if (!CMTIME_IS_NUMERIC(start) || CMTimeCompare(start, kCMTimeZero) < 0) start = kCMTimeZero;
            CMTime duration = self->_item.duration;
            CMTime end = self->_item.forwardPlaybackEndTime;
            if (!CMTIME_IS_NUMERIC(end) || CMTimeCompare(end, duration) > 0) end = duration;
            Export(asset, CMTimeRangeFromTimeToTime(start, end), preset, callback);
        }
        self->_playerView.player = nil;
    }];
    [self update];
}

- (void)observeValueForKeyPath:(NSString*)key ofObject:(id)object
                        change:(NSDictionary*)change context:(void*)context {
    dispatch_async(dispatch_get_main_queue(), ^{ [self update]; });
}

- (void)update {
    if (_finished) return;
    if (_item.status == AVPlayerItemStatusFailed) {
        _error = _item.error.localizedDescription ?: @"Could not open this video";
        [self cancel:nil];
        return;
    }
    _trim.enabled = !_trimming && _playerView.canBeginTrimming;
    if (_trim.enabled) _status.stringValue = @"";
    else if (!_trimming && _item.status == AVPlayerItemStatusReadyToPlay) {
        _status.stringValue = @"This video cannot be trimmed.";
    }
}

- (void)cancel:(id)sender {
    if (!_finished) [_parent endSheet:_panel returnCode:NSModalResponseCancel];
}

- (void)beginTrim:(id)sender {
    if (_finished || _trimming || !_playerView.canBeginTrimming) return;
    _trimming = YES;
    _trim.enabled = NO;
    _trim.keyEquivalent = @"";
    __weak SveltynxMovieTrimSheet* watching = self;
    [_playerView beginTrimmingWithCompletionHandler:^(AVPlayerViewTrimResult result) {
        SveltynxMovieTrimSheet* sheet = watching;
        if (sheet && !sheet->_finished) {
            [sheet->_parent endSheet:sheet->_panel returnCode:
                result == AVPlayerViewTrimOKButton ? NSModalResponseOK : NSModalResponseCancel];
        }
    }];
}
@end

void TrimMovie(NSView* owner, NSURL* file, NSDictionary* options, napi_threadsafe_function callback) {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow* window = owner.window;
        if (!window || window.attachedSheet || !window.isVisible) {
            FinishJSON(callback, @{@"value": NSNull.null});
            return;
        }
        AVURLAsset* asset = [AVURLAsset URLAssetWithURL:file options:@{AVURLAssetPreferPreciseDurationAndTimingKey: @YES}];
        SveltynxMovieTrimSheet* sheet = [SveltynxMovieTrimSheet new];
        [sheet show:asset inWindow:window preset:ExportPreset(options[@"videoQuality"]) callback:callback];
    });
}
