#import <AVKit/AVKit.h>

#include <algorithm>
#include <cmath>

#include "video-fairplay.h"
#include "video-player.h"
#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;

void Notify(NSNumber* key);

double Seconds(CMTime time) {
    double seconds = CMTimeGetSeconds(time);
    return std::isfinite(seconds) ? std::max(0.0, seconds) : 0;
}

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

CGFloat Dimension(NSDictionary* size, NSString* name) {
    id value = size[name];
    return [value isKindOfClass:NSNumber.class] && [value doubleValue] > 0 ? [value doubleValue] : 0;
}
}

@interface SveltynxVideoPlayer : NSObject
@property(nonatomic, copy) NSNumber* key;
@property(nonatomic) NSUInteger revision;
@property(nonatomic, readonly) AVPlayer* av;
@property(nonatomic) BOOL loop;
@property(nonatomic) BOOL preservesPitch;
@property(nonatomic) BOOL staysActiveInBackground;
@property(nonatomic) double playbackRate;
@property(nonatomic) double timeUpdateEventInterval;
@property(nonatomic, copy) NSDictionary* maxResolution;
@property(nonatomic, copy) NSDictionary* preferredVideoTrack;

- (void)replace:(NSDictionary*)source;
- (void)seek:(double)seconds;
- (void)play;
- (void)select:(NSDictionary*)track characteristic:(AVMediaCharacteristic)kind;
- (NSDictionary*)state;
- (void)installSubtitles:(NSArray*)loaded;
@property(nonatomic, readonly) NSArray<NSDictionary*>* externalSubtitles;
@property(nonatomic, readonly) NSString* selectedExternalSubtitle;
@property(nonatomic, readonly) NSString* caption;
@end

@implementation SveltynxVideoPlayer {
    id _ended;
    BOOL _atEnd;
    NSUInteger _endCount;
    double _playbackRate;
    SveltynxFairPlay* _fairPlay;
    NSString* _drmFailure;
    NSDictionary<NSString*, NSArray*>* _cues;
    NSMutableArray<NSDictionary*>* _visibleCues;
    NSUInteger _cueIndex;
    double _cueTime;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _av = [AVPlayer new];
        _preservesPitch = YES;
        _playbackRate = 1;
        _visibleCues = [NSMutableArray array];
        _externalSubtitles = @[];
    }
    return self;
}

- (void)replace:(NSDictionary*)source {
    [_av pause];
    if (_ended) {
        [NSNotificationCenter.defaultCenter removeObserver:_ended];
        _ended = nil;
    }
    _atEnd = NO;
    [_fairPlay dispose];
    _fairPlay = nil;
    _drmFailure = nil;
    _externalSubtitles = [source[@"subtitles"] copy] ?: @[];
    _cues = nil;
    [self setExternalTrack:nil];
    self.preferredVideoTrack = nil;
    if (!source) {
        [_av replaceCurrentItemWithPlayerItem:nil];
        return;
    }
    NSDictionary* headers = source[@"headers"];
    if (![headers isKindOfClass:NSDictionary.class]) headers = nil;
    NSURL* url = [NSURL URLWithString:source[@"uri"]];
    AVURLAsset* asset = [AVURLAsset URLAssetWithURL:url options:
        headers.count ? @{@"AVURLAssetHTTPHeaderFieldsKey": headers} : nil];
    NSDictionary* drm = source[@"drm"];
    if ([drm isKindOfClass:NSDictionary.class]) {
        __weak SveltynxVideoPlayer* observing = self;
        _fairPlay = [[SveltynxFairPlay alloc] initWithAsset:asset options:drm failed:^(NSString* error) {
            SveltynxVideoPlayer* player = observing;
            if (player.av.currentItem.asset == asset) player->_drmFailure = error;
        }];
    }
    AVPlayerItem* item = [AVPlayerItem playerItemWithAsset:asset automaticallyLoadedAssetKeys:
        @[@"tracks", @"duration", @"availableMediaCharacteristicsWithMediaSelectionOptions"]];
    item.audioTimePitchAlgorithm = _preservesPitch ? AVAudioTimePitchAlgorithmSpectral : AVAudioTimePitchAlgorithmVarispeed;
    [_av replaceCurrentItemWithPlayerItem:item];
    [self updateLimits];
    __weak SveltynxVideoPlayer* watching = self;
    _ended = [NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
        object:item queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification*) {
            SveltynxVideoPlayer* player = watching;
            if (!player || player.av.currentItem != item) return;
            player->_endCount++;
            player->_atEnd = YES;
            if (player.loop) [player play];
        }];
}

- (void)seek:(double)seconds {
    _atEnd = NO;
    [_av seekToTime:CMTimeMakeWithSeconds(std::max(0.0, seconds), 1000)
        toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero];
}

- (void)play {
    if (!_av.currentItem) return;
    if (_atEnd) [self seek:0];
    [_av playImmediatelyAtRate:static_cast<float>(self.playbackRate)];
}

- (double)playbackRate {
    if (@available(macOS 13, *)) return _av.defaultRate;
    return _playbackRate;
}

- (void)setPlaybackRate:(double)rate {
    _playbackRate = rate;
    if (@available(macOS 13, *)) _av.defaultRate = static_cast<float>(rate);
    if (_av.timeControlStatus != AVPlayerTimeControlStatusPaused) {
        [_av playImmediatelyAtRate:static_cast<float>(rate)];
    }
}

- (void)setPreservesPitch:(BOOL)preserve {
    _preservesPitch = preserve;
    _av.currentItem.audioTimePitchAlgorithm = preserve ? AVAudioTimePitchAlgorithmSpectral : AVAudioTimePitchAlgorithmVarispeed;
}

- (void)setMaxResolution:(NSDictionary*)resolution {
    _maxResolution = [resolution copy];
    [self updateLimits];
}

- (void)setPreferredVideoTrack:(NSDictionary*)track {
    _preferredVideoTrack = [track copy];
    [self updateLimits];
}

- (void)updateLimits {
    NSDictionary* size = _preferredVideoTrack[@"size"];
    if (![size isKindOfClass:NSDictionary.class]) size = nil;
    CGFloat width = Dimension(size, @"width");
    CGFloat height = Dimension(size, @"height");
    CGFloat maxWidth = Dimension(_maxResolution, @"width");
    CGFloat maxHeight = Dimension(_maxResolution, @"height");
    if (maxWidth > 0) width = width > 0 ? std::min(width, maxWidth) : maxWidth;
    if (maxHeight > 0) height = height > 0 ? std::min(height, maxHeight) : maxHeight;
    if (width <= 0 || height <= 0) { width = 0; height = 0; }
    _av.currentItem.preferredMaximumResolution = CGSizeMake(width, height);
    NSNumber* bits = _preferredVideoTrack[@"peakBitrate"];
    _av.currentItem.preferredPeakBitRate = [bits isKindOfClass:NSNumber.class] ? bits.doubleValue : 0;
}

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
- (AVMediaSelectionGroup*)group:(AVMediaCharacteristic)kind {
    AVPlayerItem* item = _av.currentItem;
    if (item.status != AVPlayerItemStatusReadyToPlay) return nil;
    return [item.asset mediaSelectionGroupForMediaCharacteristic:kind];
}
#pragma clang diagnostic pop

- (void)installSubtitles:(NSArray*)loaded {
    NSMutableDictionary* cues = [NSMutableDictionary dictionary];
    for (NSDictionary* track in loaded) cues[track[@"id"]] = track[@"cues"];
    _cues = [cues copy];
    [self resetCues];
    [self updateCaption:Seconds(_av.currentTime)];
}

- (void)resetCues {
    _cueIndex = 0;
    _cueTime = -1;
    [_visibleCues removeAllObjects];
}

- (void)setExternalTrack:(NSString*)track {
    if (_selectedExternalSubtitle == track || [_selectedExternalSubtitle isEqualToString:track]) return;
    _selectedExternalSubtitle = [track copy];
    [self resetCues];
    [self updateCaption:Seconds(_av.currentTime)];
    Notify(self.key);
}

- (void)updateCaption:(double)time {
    if (!_selectedExternalSubtitle && !_caption.length) return;
    if (time < _cueTime) [self resetCues];
    _cueTime = time;
    NSArray* active = _selectedExternalSubtitle ? _cues[_selectedExternalSubtitle] : nil;
    while (_cueIndex < active.count) {
        NSDictionary* cue = active[_cueIndex];
        if ([cue[@"start"] doubleValue] > time) break;
        if ([cue[@"end"] doubleValue] > time) [_visibleCues addObject:cue];
        _cueIndex++;
    }
    NSIndexSet* expired = [_visibleCues indexesOfObjectsPassingTest:
        ^BOOL(NSDictionary* cue, NSUInteger, BOOL*) { return [cue[@"end"] doubleValue] <= time; }];
    if (expired.count) [_visibleCues removeObjectsAtIndexes:expired];
    NSString* current = [[_visibleCues valueForKey:@"text"] componentsJoinedByString:@"\n"];
    if (![_caption isEqualToString:current]) {
        _caption = [current copy];
        Notify(self.key);
    }
}

- (void)select:(NSDictionary*)track characteristic:(AVMediaCharacteristic)kind {
    NSString* key = track[@"id"];
    if ([kind isEqualToString:AVMediaCharacteristicLegible]) {
        NSString* outside = nil;
        for (NSDictionary* choice in _externalSubtitles) {
            if ([choice[@"id"] isEqual:key]) { outside = key; break; }
        }
        if (outside) {
            AVMediaSelectionGroup* native = [self group:kind];
            if (native.allowsEmptySelection) [_av.currentItem selectMediaOption:nil inMediaSelectionGroup:native];
            [self setExternalTrack:outside];
            return;
        }
        [self setExternalTrack:nil];
    }
    AVMediaSelectionGroup* group = [self group:kind];
    if (!group) return;
    if (!track) {
        if (group.allowsEmptySelection) [_av.currentItem selectMediaOption:nil inMediaSelectionGroup:group];
        return;
    }
    if (![key isKindOfClass:NSString.class]) return;
    NSInteger index = key.integerValue;
    if (index >= 0 && static_cast<NSUInteger>(index) < group.options.count) {
        [_av.currentItem selectMediaOption:group.options[index] inMediaSelectionGroup:group];
    }
}

- (NSArray*)tracks:(AVMediaCharacteristic)kind current:(NSDictionary* __strong&)current {
    AVMediaSelectionGroup* group = [self group:kind];
    if (!group) return @[];
    AVMediaSelectionOption* selected = [_av.currentItem.currentMediaSelection selectedMediaOptionInMediaSelectionGroup:group];
    NSMutableArray* all = [NSMutableArray array];
    for (AVMediaSelectionOption* option in group.options) {
        NSDictionary* track = @{@"id": [NSString stringWithFormat:@"%lu", all.count],
            @"language": option.extendedLanguageTag ?: NSNull.null, @"label": option.displayName ?: NSNull.null};
        [all addObject:track];
        if (option == selected) current = track;
    }
    return all;
}

- (NSDictionary*)state {
    AVPlayerItem* item = _av.currentItem;
    NSString* status = @"idle";
    if (item) {
        status = item.status == AVPlayerItemStatusFailed ? @"error" :
            item.status == AVPlayerItemStatusReadyToPlay ? @"readyToPlay" : @"loading";
    }
    if (_drmFailure) status = @"error";
    const double position = Seconds(item.currentTime);
    double buffered = 0;
    for (NSValue* value in item.loadedTimeRanges) {
        CMTimeRange range = value.CMTimeRangeValue;
        if (CMTimeRangeContainsTime(range, item.currentTime)) {
            buffered = std::max(buffered, Seconds(CMTimeRangeGetEnd(range)));
        }
    }
    const BOOL live = item.status == AVPlayerItemStatusReadyToPlay && CMTIME_IS_INDEFINITE(item.duration);
    double edge = item.seekableTimeRanges.count ? Seconds(CMTimeRangeGetEnd(item.seekableTimeRanges.lastObject.CMTimeRangeValue)) : 0;
    NSDate* date = live ? item.currentDate : nil;
    NSDictionary* subtitles = nil;
    NSDictionary* audio = nil;
    NSArray* subtitleTracks = [[self tracks:AVMediaCharacteristicLegible current:subtitles]
        arrayByAddingObjectsFromArray:_externalSubtitles];
    if (_selectedExternalSubtitle) {
        AVMediaSelectionGroup* native = [self group:AVMediaCharacteristicLegible];
        if (subtitles && native.allowsEmptySelection) [self setExternalTrack:nil];
        else for (NSDictionary* choice in _externalSubtitles) {
            if ([choice[@"id"] isEqual:_selectedExternalSubtitle]) { subtitles = choice; break; }
        }
    }
    [self updateCaption:position];
    NSArray* audioTracks = [self tracks:AVMediaCharacteristicAudible current:audio];
    NSArray* videoTracks = @[];
    NSDictionary* video = nil;
    CGSize dimensions = item.presentationSize;
    if (dimensions.width > 0 && dimensions.height > 0) {
        video = @{@"id": @"0", @"url": NSNull.null,
            @"size": @{@"width": @(dimensions.width), @"height": @(dimensions.height)},
            @"mimeType": NSNull.null, @"isSupported": @YES, @"averageBitrate": NSNull.null,
            @"peakBitrate": NSNull.null, @"bitrate": NSNull.null, @"frameRate": NSNull.null, @"videoRange": @"sdr"};
        videoTracks = @[video];
    }
    return @{
        @"key": self.key, @"revision": @(_revision), @"playing": @(_av.timeControlStatus == AVPlayerTimeControlStatusPlaying),
        @"status": status, @"error": _drmFailure ?: item.error.localizedDescription ?: NSNull.null,
        @"currentTime": @(position), @"duration": @(Seconds(item.duration)), @"bufferedPosition": @(buffered),
        @"isLive": @(live), @"currentLiveTimestamp": date ? @(date.timeIntervalSince1970 * 1000) : NSNull.null,
        @"currentOffsetFromLive": live && edge > 0 ? @(std::max(0.0, edge - position)) : NSNull.null,
        @"endCount": @(_endCount), @"loop": @(_loop), @"muted": @(_av.muted),
        @"volume": @(_av.volume), @"playbackRate": @(self.playbackRate), @"preservesPitch": @(_preservesPitch),
        @"staysActiveInBackground": @(_staysActiveInBackground), @"timeUpdateEventInterval": @(_timeUpdateEventInterval),
        @"availableSubtitleTracks": subtitleTracks, @"subtitleTrack": subtitles ?: NSNull.null,
        @"availableAudioTracks": audioTracks, @"audioTrack": audio ?: NSNull.null,
        @"availableVideoTracks": videoTracks, @"videoTrack": video ?: NSNull.null,
        @"preferredVideoTrack": _preferredVideoTrack ?: NSNull.null, @"maxResolution": _maxResolution ?: NSNull.null,
    };
}
@end

namespace {
NSMutableDictionary<NSNumber*, SveltynxVideoPlayer*>* videoPlayers;
}
namespace sveltynx::desktop {
NSNotificationName const VideoPlayerChanged = @"SveltynxDesktopVideoPlayerChanged";
AVPlayer* VideoPlayerForKey(NSNumber* key) { return videoPlayers[key].av; }
NSString* VideoCaptionForKey(NSNumber* key) { return videoPlayers[key].caption; }
NSArray<NSDictionary*>* VideoExternalSubtitles(NSNumber* key) { return videoPlayers[key].externalSubtitles; }
NSString* VideoSelectedExternalSubtitle(NSNumber* key) { return videoPlayers[key].selectedExternalSubtitle; }
void VideoSelectExternalSubtitle(NSNumber* key, NSString* track) {
    [videoPlayers[key] select:track ? @{@"id": track} : nil characteristic:AVMediaCharacteristicLegible];
}
}

namespace {
void Notify(NSNumber* key) {
    [NSNotificationCenter.defaultCenter postNotificationName:sveltynx::desktop::VideoPlayerChanged object:key];
}

void Execute(NSDictionary* request, napi_threadsafe_function callback) {
    NSString* method = sveltynx::desktop::StringOption(request, @"method");
    NSNumber* key = request[@"key"];
    id value = request[@"value"];
    if (!videoPlayers) {
        videoPlayers = [NSMutableDictionary dictionary];
        [NSNotificationCenter.defaultCenter addObserverForName:NSApplicationDidResignActiveNotification
            object:nil queue:nil usingBlock:^(NSNotification*) {
                for (SveltynxVideoPlayer* player in videoPlayers.allValues) {
                    if (!player.staysActiveInBackground) [player.av pause];
                }
            }];
    }
    if ([method isEqualToString:@"poll"] || [method isEqualToString:@"releaseAll"]) {
        NSMutableArray* states = [NSMutableArray array];
        for (NSNumber* playerKey in (NSArray*)value) {
            SveltynxVideoPlayer* player = videoPlayers[playerKey];
            if (!player) continue;
            if ([method isEqualToString:@"poll"]) [states addObject:[player state]];
            else {
                [player replace:nil];
                [videoPlayers removeObjectForKey:playerKey];
                Notify(playerKey);
            }
        }
        FinishJSON(callback, @{@"value": states});
        return;
    }

    if (![key isKindOfClass:NSNumber.class]) {
        FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected a video player key"));
        return;
    }
    SveltynxVideoPlayer* player = videoPlayers[key];
    if (!player && [method isEqualToString:@"create"]) {
        player = [SveltynxVideoPlayer new];
        player.key = key;
        videoPlayers[key] = player;
        NSDictionary* options = value;
        id source = options[@"source"];
        [player replace:source == NSNull.null ? nil : source];
        Notify(key);
    } else if (!player) {
        FinishJSON(callback, Failure(@"ERR_VIDEO_PLAYER", @"The video player was released"));
        return;
    } else if ([method isEqualToString:@"release"]) {
        [player replace:nil];
        [videoPlayers removeObjectForKey:key];
        Notify(key);
    } else if ([method isEqualToString:@"replace"]) {
        NSDictionary* options = value;
        id source = options[@"source"];
        player.revision = [options[@"revision"] unsignedIntegerValue];
        [player replace:source == NSNull.null ? nil : source];
        Notify(key);
    } else if ([method isEqualToString:@"subtitles"]) {
        NSDictionary* options = value;
        if (player.revision == [options[@"revision"] unsignedIntegerValue]) {
            [player installSubtitles:options[@"tracks"]];
        }
    } else if ([method isEqualToString:@"play"]) [player play];
    else if ([method isEqualToString:@"pause"]) [player.av pause];
    else if ([method isEqualToString:@"seekBy"]) [player seek:Seconds(player.av.currentTime) + [value doubleValue]];
    else if ([method isEqualToString:@"replay"]) { [player seek:0]; [player play]; }
    else if ([method isEqualToString:@"set"]) {
        NSDictionary* settings = value;
        id field = settings[@"currentTime"];
        if (field) [player seek:[field doubleValue]];
        if ((field = settings[@"loop"])) player.loop = [field boolValue];
        if ((field = settings[@"muted"])) player.av.muted = [field boolValue];
        if ((field = settings[@"volume"])) player.av.volume = [field floatValue];
        if ((field = settings[@"playbackRate"])) player.playbackRate = [field doubleValue];
        if ((field = settings[@"preservesPitch"])) player.preservesPitch = [field boolValue];
        if ((field = settings[@"staysActiveInBackground"])) player.staysActiveInBackground = [field boolValue];
        if ((field = settings[@"timeUpdateEventInterval"])) player.timeUpdateEventInterval = [field doubleValue];
        if ((field = settings[@"subtitleTrack"])) [player select:field == NSNull.null ? nil : field characteristic:AVMediaCharacteristicLegible];
        if ((field = settings[@"audioTrack"])) [player select:field == NSNull.null ? nil : field characteristic:AVMediaCharacteristicAudible];
        if ((field = settings[@"preferredVideoTrack"])) player.preferredVideoTrack = field == NSNull.null ? nil : field;
        if ((field = settings[@"maxResolution"])) player.maxResolution = field == NSNull.null ? nil : field;
    }
    FinishJSON(callback, @{@"value": [player state]});
}
}

napi_value VideoRequest(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2];
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 2) {
        napi_throw_type_error(env, nullptr, "Expected a video command and a callback");
        return nullptr;
    }
    NSDictionary* request = sveltynx::desktop::ReadOptions(env, args[0]);
    napi_threadsafe_function callback;
    if (request && sveltynx::desktop::ReadReply(env, args[1], "Sveltynx Video", callback)) {
        dispatch_async(dispatch_get_main_queue(), ^{ Execute(request, callback); });
    }
    return nullptr;
}

napi_value VideoCanPictureInPicture(napi_env env, napi_callback_info info) {
    napi_value value;
    __block BOOL supported;
    if (NSThread.isMainThread) supported = AVPictureInPictureController.isPictureInPictureSupported;
    else dispatch_sync(dispatch_get_main_queue(), ^{ supported = AVPictureInPictureController.isPictureInPictureSupported; });
    napi_get_boolean(env, supported, &value);
    return value;
}
