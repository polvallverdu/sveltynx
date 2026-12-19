#import <AVFoundation/AVFoundation.h>
#import <MediaPlayer/MediaPlayer.h>

@class SveltynxAudioPlayer;

#include <algorithm>
#include <cmath>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;

void UpdateNowPlaying(SveltynxAudioPlayer* player, NSDictionary* status);

double Seconds(CMTime time) {
    double seconds = CMTimeGetSeconds(time);
    return std::isfinite(seconds) ? std::max(0.0, seconds) : 0;
}

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}
}

@interface SveltynxAudioPlayer : NSObject
@property(nonatomic, copy) NSString* key;
@property(nonatomic, readonly) NSInteger index;
@property(nonatomic, readonly) AVPlayer* player;
@property(nonatomic) float rate;
@property(nonatomic, copy) NSString* loop;

- (void)replace:(NSArray*)sources;
- (void)add:(NSDictionary*)source at:(NSInteger)at;
- (void)remove:(NSInteger)at;
- (void)skip:(NSInteger)at;
- (void)next;
- (void)previous;
- (void)play;
- (void)pause;
- (void)seek:(double)seconds complete:(void (^)(void))complete;
- (void)dispose;
- (NSArray*)takeStatuses;
- (NSDictionary*)status:(BOOL)finished;
@end

@implementation SveltynxAudioPlayer {
    NSMutableArray<NSDictionary*>* _sources;
    NSMutableArray<NSDictionary*>* _events;
    id _ended;
    BOOL _atEnd;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _player = [AVPlayer new];
        _index = -1;
        _rate = 1;
        _loop = @"none";
        _sources = [NSMutableArray array];
        _events = [NSMutableArray array];
    }
    return self;
}

- (BOOL)valid:(NSInteger)index { return index >= 0 && static_cast<NSUInteger>(index) < _sources.count; }

- (NSDictionary*)status:(BOOL)finished {
    AVPlayerItem* item = _player.currentItem;
    return @{
        @"id": self.key, @"currentIndex": @(_index), @"trackCount": @(_sources.count),
        @"currentTime": @(Seconds(item.currentTime)), @"duration": @(Seconds(item.duration)),
        @"playing": @(_player.timeControlStatus == AVPlayerTimeControlStatusPlaying),
        @"isLoaded": @(item.status == AVPlayerItemStatusReadyToPlay),
        @"isBuffering": @(_player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate),
        @"playbackRate": @(_rate), @"muted": @(_player.muted), @"volume": @(_player.volume),
        @"loop": _loop, @"didJustFinish": @(finished),
        @"error": item.status == AVPlayerItemStatusFailed
            ? (item.error.localizedDescription ?: @"Could not play this audio") : NSNull.null,
    };
}

- (NSArray*)takeStatuses {
    NSDictionary* current = [self status:NO];
    UpdateNowPlaying(self, current);
    [_events addObject:current];
    NSArray* result = [_events copy];
    [_events removeAllObjects];
    return result;
}

- (void)load:(NSInteger)index play:(BOOL)play {
    if (_ended) {
        [NSNotificationCenter.defaultCenter removeObserver:_ended];
        _ended = nil;
    }
    [_player pause];
    _atEnd = NO;
    _index = [self valid:index] ? index : -1;
    if (_index < 0) {
        [_player replaceCurrentItemWithPlayerItem:nil];
        return;
    }
    NSDictionary* source = _sources[_index];
    id headerFields = source[@"headers"];
    NSDictionary* headers = [headerFields isKindOfClass:NSDictionary.class] ? headerFields : nil;
    NSURL* url = [NSURL URLWithString:source[@"uri"]];
    AVURLAsset* asset = [AVURLAsset URLAssetWithURL:url options:
        headers.count ? @{@"AVURLAssetHTTPHeaderFieldsKey": headers} : nil];
    AVPlayerItem* item = [AVPlayerItem playerItemWithAsset:asset];
    item.audioTimePitchAlgorithm = AVAudioTimePitchAlgorithmTimeDomain;
    [_player replaceCurrentItemWithPlayerItem:item];
    __weak SveltynxAudioPlayer* listening = self;
    _ended = [NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
        object:item queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification*) {
            SveltynxAudioPlayer* player = listening;
            if (player && player.player.currentItem == item) [player finished];
        }];
    if (play) [self play];
}

- (BOOL)playingOrBuffering { return _player.timeControlStatus != AVPlayerTimeControlStatusPaused; }

- (void)replace:(NSArray*)sources {
    [_sources setArray:sources];
    [self load:0 play:NO];
}

- (void)add:(NSDictionary*)source at:(NSInteger)at {
    const NSInteger location = std::clamp(at, static_cast<NSInteger>(0), static_cast<NSInteger>(_sources.count));
    [_sources insertObject:source atIndex:location];
    if (_index < 0) [self load:0 play:NO];
    else if (location <= _index) _index++;
}

- (void)remove:(NSInteger)at {
    if (![self valid:at]) return;
    const BOOL playing = self.playingOrBuffering;
    [_sources removeObjectAtIndex:at];
    if (at == _index) [self load:std::min(_index, static_cast<NSInteger>(_sources.count) - 1) play:playing];
    else if (at < _index) _index--;
}

- (void)skip:(NSInteger)at {
    if ([self valid:at]) [self load:at play:self.playingOrBuffering];
}

- (NSInteger)nextIndex {
    return [_loop isEqualToString:@"all"] && _sources.count
        ? (_index + 1) % static_cast<NSInteger>(_sources.count) : _index + 1;
}

- (void)next { [self skip:self.nextIndex]; }

- (void)previous {
    if (_index <= 0 || Seconds(_player.currentTime) > 3) [_player seekToTime:kCMTimeZero];
    else [self skip:_index - 1];
}

- (void)finished {
    [_events addObject:[self status:YES]];
    _atEnd = YES;
    if ([_loop isEqualToString:@"single"]) [self play];
    else if ([self valid:self.nextIndex]) [self load:self.nextIndex play:YES];
}

- (void)play {
    if (!_player.currentItem) return;
    if (_atEnd) {
        _atEnd = NO;
        [_player seekToTime:kCMTimeZero toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero];
    }
    [_player playImmediatelyAtRate:_rate];
}

- (void)pause { [_player pause]; }

- (void)seek:(double)seconds complete:(void (^)(void))complete {
    _atEnd = NO;
    if (!_player.currentItem) {
        complete();
        return;
    }
    [_player seekToTime:CMTimeMakeWithSeconds(seconds, 1000)
        toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL) {
            dispatch_async(dispatch_get_main_queue(), complete);
        }];
}

- (void)setRate:(float)rate {
    _rate = rate;
    if (self.playingOrBuffering) [_player playImmediatelyAtRate:_rate];
}

- (void)dispose {
    [_sources removeAllObjects];
    [self load:-1 play:NO];
}
@end

namespace {
// The AppKit queue owns the player tables.
NSMutableDictionary<NSString*, NSMutableDictionary<NSString*, SveltynxAudioPlayer*>*>* services;
NSMutableSet<NSString*>* mutedServices;

// The system exposes one Now Playing session per app.
SveltynxAudioPlayer* nowPlaying;
NSString* nowPlayingService;
NSDictionary* nowPlayingMetadata;
MPMediaItemArtwork* nowPlayingArtwork;
NSURLSessionDataTask* artworkTask;
NSUInteger artworkRequest;
NSMutableArray<NSArray*>* remoteTargets;

void UpdateNowPlaying(SveltynxAudioPlayer* player, NSDictionary* status) {
    if (nowPlaying != player) return;
    NSMutableDictionary* info = [@{
        MPMediaItemPropertyPlaybackDuration: status[@"duration"],
        MPNowPlayingInfoPropertyElapsedPlaybackTime: status[@"currentTime"],
        MPNowPlayingInfoPropertyPlaybackRate: [status[@"playing"] boolValue] ? status[@"playbackRate"] : @0,
    } mutableCopy];
    NSDictionary* fields = @{
        @"title": MPMediaItemPropertyTitle,
        @"artist": MPMediaItemPropertyArtist,
        @"albumTitle": MPMediaItemPropertyAlbumTitle,
    };
    for (NSString* key in fields) {
        id value = nowPlayingMetadata[key];
        if ([value isKindOfClass:NSString.class]) info[fields[key]] = value;
    }
    if (nowPlayingArtwork) info[MPMediaItemPropertyArtwork] = nowPlayingArtwork;
    MPNowPlayingInfoCenter* center = MPNowPlayingInfoCenter.defaultCenter;
    if (![center.nowPlayingInfo isEqualToDictionary:info]) center.nowPlayingInfo = info;
    MPNowPlayingPlaybackState playback = [status[@"playing"] boolValue]
        ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
    if (center.playbackState != playback) center.playbackState = playback;
}

void ClearNowPlaying() {
    for (NSArray* target in remoteTargets) {
        MPRemoteCommand* command = target[0];
        [command removeTarget:target[1]];
        command.enabled = [target[2] boolValue];
    }
    [remoteTargets removeAllObjects];
    [artworkTask cancel];
    artworkTask = nil;
    artworkRequest++;
    nowPlaying = nil;
    nowPlayingService = nil;
    nowPlayingMetadata = nil;
    nowPlayingArtwork = nil;
    MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = nil;
    MPNowPlayingInfoCenter.defaultCenter.playbackState = MPNowPlayingPlaybackStateStopped;
}

void SetMetadata(NSDictionary* fields) {
    nowPlayingMetadata = [fields copy];
    nowPlayingArtwork = nil;
    [artworkTask cancel];
    artworkTask = nil;
    const NSUInteger request = ++artworkRequest;
    NSString* address = sveltynx::desktop::StringOption(fields, @"artworkUrl");
    NSURL* url = address.length ? [NSURL URLWithString:address] : nil;
    if (url) {
        void (^apply)(NSData*) = ^(NSData* data) {
            if (!data) return;
            dispatch_async(dispatch_get_main_queue(), ^{
                if (request != artworkRequest || !nowPlaying) return;
                NSImage* image = [[NSImage alloc] initWithData:data];
                if (image) {
                    nowPlayingArtwork = [[MPMediaItemArtwork alloc] initWithBoundsSize:image.size
                        requestHandler:^NSImage*(CGSize) { return image; }];
                    UpdateNowPlaying(nowPlaying, [nowPlaying status:NO]);
                }
            });
        };
        if (url.isFileURL) {
            dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
                apply([NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:nullptr]);
            });
        } else {
            artworkTask = [NSURLSession.sharedSession dataTaskWithURL:url completionHandler:
                ^(NSData* data, NSURLResponse*, NSError* error) { if (!error) apply(data); }];
            [artworkTask resume];
        }
    }
    UpdateNowPlaying(nowPlaying, [nowPlaying status:NO]);
}

void InstallCommand(MPRemoteCommand* command, SveltynxAudioPlayer* player,
                    void (^action)(SveltynxAudioPlayer*, MPRemoteCommandEvent*)) {
    const BOOL wasEnabled = command.enabled;
    command.enabled = YES;
    __weak SveltynxAudioPlayer* watching = player;
    id target = [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent* event) {
        dispatch_async(dispatch_get_main_queue(), ^{
            SveltynxAudioPlayer* current = watching;
            if (current && current == nowPlaying) {
                action(current, event);
                UpdateNowPlaying(current, [current status:NO]);
            }
        });
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [remoteTargets addObject:@[command, target, @(wasEnabled)]];
}

void ShowNowPlaying(SveltynxAudioPlayer* player, NSString* service, NSDictionary* metadata, NSDictionary* options) {
    if (nowPlaying) ClearNowPlaying();
    nowPlaying = player;
    nowPlayingService = service;
    if (!remoteTargets) remoteTargets = [NSMutableArray array];
    auto* commands = MPRemoteCommandCenter.sharedCommandCenter;
    InstallCommand(commands.playCommand, player, ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent*) {
        if (![mutedServices containsObject:service]) [audio play];
    });
    InstallCommand(commands.pauseCommand, player, ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent*) {
        [audio pause];
    });
    InstallCommand(commands.togglePlayPauseCommand, player, ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent*) {
        if (audio.player.timeControlStatus != AVPlayerTimeControlStatusPaused) [audio pause];
        else if (![mutedServices containsObject:service]) [audio play];
    });
    InstallCommand(commands.nextTrackCommand, player, ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent*) {
        [audio next];
    });
    InstallCommand(commands.previousTrackCommand, player, ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent*) {
        [audio previous];
    });
    InstallCommand(commands.changePlaybackPositionCommand, player,
        ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent* event) {
            if (![event isKindOfClass:MPChangePlaybackPositionCommandEvent.class]) return;
            const double time = [(MPChangePlaybackPositionCommandEvent*)event positionTime];
            if (std::isfinite(time)) [audio seek:std::max(0.0, time) complete:^{}];
        });
    if ([options[@"showSeekForward"] boolValue]) {
        commands.skipForwardCommand.preferredIntervals = @[@10];
        InstallCommand(commands.skipForwardCommand, player, ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent*) {
            [audio seek:Seconds(audio.player.currentTime) + 10 complete:^{}];
        });
    }
    if ([options[@"showSeekBackward"] boolValue]) {
        commands.skipBackwardCommand.preferredIntervals = @[@10];
        InstallCommand(commands.skipBackwardCommand, player, ^(SveltynxAudioPlayer* audio, MPRemoteCommandEvent*) {
            [audio seek:std::max(0.0, Seconds(audio.player.currentTime) - 10) complete:^{}];
        });
    }
    SetMetadata(metadata);
}

void Execute(NSDictionary* request, napi_threadsafe_function callback) {
    NSString* service = sveltynx::desktop::StringOption(request, @"service");
    NSString* method = sveltynx::desktop::StringOption(request, @"method");
    NSString* key = sveltynx::desktop::StringOption(request, @"id");
    NSArray* args = request[@"args"];
    if (!service.length || !method.length || ![args isKindOfClass:NSArray.class]) {
        FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected an audio command"));
        return;
    }

    if (!services) services = [NSMutableDictionary dictionary];
    if (!mutedServices) mutedServices = [NSMutableSet set];
    NSMutableDictionary* players = services[service];
    if ([method isEqualToString:@"close"]) {
        if ([nowPlayingService isEqualToString:service]) ClearNowPlaying();
        for (SveltynxAudioPlayer* player in players.allValues) [player dispose];
        [services removeObjectForKey:service];
        [mutedServices removeObject:service];
        FinishJSON(callback, @{@"value": NSNull.null});
        return;
    }
    if ([method isEqualToString:@"setActive"]) {
        if ([args.firstObject boolValue]) [mutedServices removeObject:service];
        else {
            [mutedServices addObject:service];
            for (SveltynxAudioPlayer* player in players.allValues) [player pause];
        }
        FinishJSON(callback, @{@"value": NSNull.null});
        return;
    }
    if ([method isEqualToString:@"poll"]) {
        NSMutableArray* states = [NSMutableArray array];
        for (NSString* idToRead in args) [states addObjectsFromArray:[players[idToRead] takeStatuses] ?: @[]];
        FinishJSON(callback, @{@"value": states});
        return;
    }
    if (!key.length) {
        FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected an audio player ID"));
        return;
    }
    SveltynxAudioPlayer* player = players[key];
    if ([method isEqualToString:@"create"] && !player) {
        if (!players) services[service] = players = [NSMutableDictionary dictionary];
        player = [SveltynxAudioPlayer new];
        player.key = key;
        NSDictionary* options = args[1];
        player.loop = options[@"loop"];
        players[key] = player;
        [player replace:args[0]];
    } else if (!player) {
        FinishJSON(callback, Failure(@"ERR_AUDIO_PLAYER", @"The audio player has been removed"));
        return;
    } else if ([method isEqualToString:@"remove"]) {
        if (nowPlaying == player) ClearNowPlaying();
        [player dispose];
        [players removeObjectForKey:key];
    } else if ([method isEqualToString:@"play"]) {
        if (![mutedServices containsObject:service]) [player play];
    } else if ([method isEqualToString:@"pause"]) {
        [player pause];
    } else if ([method isEqualToString:@"seekTo"]) {
        const double seconds = [args.firstObject doubleValue];
        if (!std::isfinite(seconds) || seconds < 0) {
            FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected a playback position in seconds"));
            return;
        }
        [player seek:seconds complete:^{ FinishJSON(callback, @{@"value": [player takeStatuses]}); }];
        return;
    } else if ([method isEqualToString:@"set"]) {
        NSDictionary* values = args.firstObject;
        if (values[@"volume"]) player.player.volume = [values[@"volume"] floatValue];
        if (values[@"muted"]) player.player.muted = [values[@"muted"] boolValue];
        if (values[@"rate"]) player.rate = [values[@"rate"] floatValue];
        if (values[@"loop"]) player.loop = values[@"loop"];
    } else if ([method isEqualToString:@"replace"]) [player replace:args.firstObject];
    else if ([method isEqualToString:@"add"]) [player add:args[0] at:[args[1] integerValue]];
    else if ([method isEqualToString:@"removeAt"]) [player remove:[args.firstObject integerValue]];
    else if ([method isEqualToString:@"skipTo"]) [player skip:[args.firstObject integerValue]];
    else if ([method isEqualToString:@"next"]) [player next];
    else if ([method isEqualToString:@"previous"]) [player previous];
    else if ([method isEqualToString:@"lockScreen"]) {
        if ([args[0] boolValue]) ShowNowPlaying(player, service, args[1], args[2]);
        else if (nowPlaying == player) ClearNowPlaying();
    } else if ([method isEqualToString:@"lockScreenMetadata"] && nowPlaying == player) SetMetadata(args[0]);
    FinishJSON(callback, @{@"value": [player takeStatuses]});
}
}

napi_value AudioRequest(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2];
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 2) {
        napi_throw_type_error(env, nullptr, "Expected audio settings and a callback");
        return nullptr;
    }
    NSDictionary* request = sveltynx::desktop::ReadOptions(env, args[0]);
    napi_threadsafe_function callback;
    if (request && sveltynx::desktop::ReadReply(env, args[1], "Sveltynx Audio", callback)) {
        dispatch_async(dispatch_get_main_queue(), ^{ Execute(request, callback); });
    }
    return nullptr;
}
