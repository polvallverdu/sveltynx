#import <AVFoundation/AVFoundation.h>

#include <algorithm>
#include <cmath>

#include "cache-file.h"
#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

BOOL HasUsageDescription() {
    id text = [NSBundle.mainBundle objectForInfoDictionaryKey:@"NSMicrophoneUsageDescription"];
    return [text isKindOfClass:NSString.class] && [text length];
}

NSDictionary* RecordingPermission() {
    AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
    BOOL granted = status == AVAuthorizationStatusAuthorized;
    BOOL ask = status == AVAuthorizationStatusNotDetermined && HasUsageDescription();
    NSString* name = granted ? @"granted"
        : status == AVAuthorizationStatusNotDetermined ? @"undetermined" : @"denied";
    return @{@"status": name, @"granted": @(granted), @"canAskAgain": @(granted || ask), @"expires": @"never"};
}

NSNumber* Number(NSDictionary* options, NSString* key) {
    id value = options[key];
    return [value isKindOfClass:NSNumber.class] && std::isfinite([value doubleValue]) ? value : nil;
}

NSDictionary* Settings(NSDictionary* options) {
    id format = options[@"outputFormat"];
    uint32_t codec = kAudioFormatMPEG4AAC;
    if ([format isKindOfClass:NSString.class]) {
        NSData* letters = [format dataUsingEncoding:NSUTF8StringEncoding];
        if (letters.length != 4) return nil;
        const uint8_t* bytes = static_cast<const uint8_t*>(letters.bytes);
        codec = uint32_t(bytes[0]) << 24 | uint32_t(bytes[1]) << 16 | uint32_t(bytes[2]) << 8 | bytes[3];
    } else if ([format isKindOfClass:NSNumber.class]) {
        double raw = [format doubleValue];
        if (!(raw > 0 && raw <= UINT32_MAX) || raw != std::trunc(raw)) return nil;
        codec = [format unsignedIntValue];
    }
    NSNumber* rate = Number(options, @"sampleRate") ?: @44100;
    NSNumber* channels = Number(options, @"numberOfChannels") ?: @2;
    NSNumber* bitRate = Number(options, @"bitRate") ?: @128000;
    NSNumber* quality = Number(options, @"audioQuality") ?: @(AVAudioQualityMax);
    if (rate.doubleValue <= 0 || channels.doubleValue != channels.integerValue ||
        channels.integerValue < 1 || bitRate.doubleValue <= 0 ||
        quality.integerValue < 0 || quality.integerValue > AVAudioQualityMax) return nil;
    NSMutableDictionary* settings = [@{
        AVFormatIDKey: @(codec), AVSampleRateKey: rate, AVNumberOfChannelsKey: channels,
        AVEncoderBitRateKey: bitRate, AVEncoderAudioQualityKey: quality,
    } mutableCopy];
    if (codec == kAudioFormatLinearPCM) {
        settings[AVLinearPCMBitDepthKey] = Number(options, @"linearPCMBitDepth") ?: @16;
        settings[AVLinearPCMIsBigEndianKey] = Number(options, @"linearPCMIsBigEndian") ?: @NO;
        settings[AVLinearPCMIsFloatKey] = Number(options, @"linearPCMIsFloat") ?: @NO;
    }
    return settings;
}

NSString* Extension(NSDictionary* options) {
    NSString* ext = sveltynx::desktop::StringOption(options, @"extension") ?: @".m4a";
    if (![ext hasPrefix:@"."] || ext.length < 2 || ext.length > 13) return nil;
    ext = [ext substringFromIndex:1];
    NSCharacterSet* allowed = [NSCharacterSet characterSetWithCharactersInString:
        @"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"];
    return [ext rangeOfCharacterFromSet:allowed.invertedSet].location == NSNotFound ? ext : nil;
}
}

@interface SveltynxAudioRecorder : NSObject <AVAudioRecorderDelegate>
@property(nonatomic, copy) NSString* key;
@property(nonatomic, strong) NSURL* cache;
@property(nonatomic, copy) NSDictionary* options;
- (NSDictionary*)prepare:(NSDictionary*)options;
- (NSDictionary*)record:(NSNumber*)seconds;
- (void)pause;
- (void)stop;
- (void)discard;
- (NSDictionary*)recordingSnapshot;
@end

@implementation SveltynxAudioRecorder {
    AVAudioRecorder* _recorder;
    NSTimer* _timer;
    double _duration;
    BOOL _started;
    NSURL* _finishedFile;
    NSDictionary* _completion;
}

- (void)discard {
    [_timer invalidate];
    _timer = nil;
    if (!_recorder) return;
    _recorder.delegate = nil;
    [_recorder stop];
    [NSFileManager.defaultManager removeItemAtURL:_recorder.url error:nullptr];
    _recorder = nil;
}

- (NSDictionary*)prepare:(NSDictionary*)options {
    if (_recorder.isRecording) return Failure(@"ERR_RECORDER_BUSY", @"The recorder is recording");
    if ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] != AVAuthorizationStatusAuthorized) {
        return Failure(@"ERR_NO_MICROPHONE", @"Request microphone permission before recording");
    }
    NSDictionary* chosen = options ?: self.options;
    NSDictionary* settings = Settings(chosen);
    NSString* extension = Extension(chosen);
    if (!settings || !extension) return Failure(@"ERR_INVALID_ARGUMENT", @"Invalid audio recording options");
    [self discard];
    NSURL* url = sveltynx::desktop::NewCacheFile(self.cache, @"Audio", extension);
    if (!url) return Failure(@"ERR_RECORDER_PREPARE", @"Could not create the audio cache directory");
    NSError* error;
    AVAudioRecorder* recorder = [[AVAudioRecorder alloc] initWithURL:url settings:settings error:&error];
    recorder.meteringEnabled = [Number(chosen, @"isMeteringEnabled") boolValue];
    if (!recorder || ![recorder prepareToRecord]) {
        [NSFileManager.defaultManager removeItemAtURL:url error:nullptr];
        return Failure(@"ERR_RECORDER_PREPARE", error.localizedDescription ?: @"The microphone could not start");
    }
    recorder.delegate = self;
    self.options = chosen;
    _recorder = recorder;
    _duration = 0;
    _started = NO;
    _finishedFile = nil;
    return nil;
}

- (NSDictionary*)record:(NSNumber*)seconds {
    if (!_recorder) {
        NSDictionary* error = [self prepare:nil];
        if (error) return error;
    }
    if (!_recorder.isRecording && ![_recorder record]) {
        return Failure(@"ERR_RECORDING", @"The microphone could not start");
    }
    _started = YES;
    [_timer invalidate];
    _timer = nil;
    if (seconds) {
        __weak SveltynxAudioRecorder* active = self;
        _timer = [NSTimer timerWithTimeInterval:seconds.doubleValue repeats:NO
             block:^(NSTimer*) { [active stop]; }];
        [NSRunLoop.mainRunLoop addTimer:_timer forMode:NSRunLoopCommonModes];
    }
    return nil;
}

- (void)pause {
    [_timer invalidate];
    _timer = nil;
    if (_recorder) _duration = std::max(_duration, _recorder.currentTime);
    [_recorder pause];
}

- (void)finish:(BOOL)success error:(NSString*)error {
    if (!_recorder) return;
    [_timer invalidate];
    _timer = nil;
    _duration = std::max(_duration, _recorder.currentTime);
    AVAudioRecorder* recorder = _recorder;
    _recorder = nil;
    recorder.delegate = nil;
    [recorder stop];
    NSNumber* size = nil;
    [recorder.url getResourceValue:&size forKey:NSURLFileSizeKey error:nullptr];
    if (success && _started && size.longLongValue <= 0) {
        success = NO;
        error = @"The microphone produced no audio file";
    }
    if (success && _started) _finishedFile = recorder.url;
    else [NSFileManager.defaultManager removeItemAtURL:recorder.url error:nullptr];
    _completion = @{@"id": self.key, @"isFinished": @YES, @"hasError": @(!success),
        @"error": error ?: NSNull.null, @"url": _finishedFile.absoluteString ?: NSNull.null};
}

- (void)stop { [self finish:YES error:nil]; }

- (void)audioRecorderDidFinishRecording:(AVAudioRecorder*)recorder successfully:(BOOL)success {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (recorder == self->_recorder) {
            [self finish:success error:success ? nil : @"The microphone stopped"];
        }
    });
}

- (void)audioRecorderEncodeErrorDidOccur:(AVAudioRecorder*)recorder error:(NSError*)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (recorder == self->_recorder) {
            [self finish:NO error:error.localizedDescription ?: @"Could not write the recording"];
        }
    });
}

- (NSDictionary*)recordingSnapshot {
    if (_recorder) _duration = std::max(_duration, _recorder.currentTime);
    NSMutableDictionary* status = [@{
        @"canRecord": @(_recorder != nil), @"isRecording": @(_recorder.isRecording),
        @"durationMillis": @(std::round(_duration * 1000)),
        @"url": _finishedFile.absoluteString ?: NSNull.null,
    } mutableCopy];
    if ([Number(self.options, @"isMeteringEnabled") boolValue]) {
        [_recorder updateMeters];
        status[@"metering"] = @(_recorder.isRecording ? std::clamp([_recorder averagePowerForChannel:0], -160.f, 0.f) : -160);
    }
    NSDictionary* result = @{@"id": self.key, @"status": status, @"finished": _completion ?: NSNull.null};
    _completion = nil;
    return result;
}
@end

namespace {
NSMutableDictionary<NSString*, NSMutableDictionary<NSString*, SveltynxAudioRecorder*>*>* recorders;

void Execute(NSDictionary* command, napi_threadsafe_function callback) {
    NSString* service = sveltynx::desktop::StringOption(command, @"service");
    NSString* method = sveltynx::desktop::StringOption(command, @"method");
    NSString* key = sveltynx::desktop::StringOption(command, @"id");
    NSArray* args = command[@"args"];
    if (!service.length || !method.length || ![args isKindOfClass:NSArray.class]) {
        FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected a recording command"));
        return;
    }

    if ([method isEqualToString:@"recorderPermission"]) {
        if ([args.firstObject boolValue] &&
            [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] == AVAuthorizationStatusNotDetermined) {
            if (!HasUsageDescription()) {
                FinishJSON(callback, Failure(@"ERR_NO_MICROPHONE", @"The app has no microphone usage description"));
                return;
            }
            [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL) {
                FinishJSON(callback, @{@"value": RecordingPermission()});
            }];
        } else FinishJSON(callback, @{@"value": RecordingPermission()});
        return;
    }
    if (!recorders) {
        recorders = [NSMutableDictionary dictionary];
        [NSNotificationCenter.defaultCenter addObserverForName:NSApplicationWillTerminateNotification
            object:nil queue:nil usingBlock:^(NSNotification*) {
                for (NSDictionary* group in recorders.allValues) {
                    for (SveltynxAudioRecorder* recorder in group.allValues) [recorder discard];
                }
                [recorders removeAllObjects];
            }];
    }
    NSMutableDictionary* group = recorders[service];
    if ([method isEqualToString:@"recorderClose"]) {
        for (SveltynxAudioRecorder* recorder in group.allValues) [recorder discard];
        [recorders removeObjectForKey:service];
        FinishJSON(callback, @{@"value": NSNull.null});
        return;
    }
    if ([method isEqualToString:@"recorderPoll"]) {
        NSMutableArray* states = [NSMutableArray array];
        for (NSString* idToRead in args) {
            NSDictionary* state = [group[idToRead] recordingSnapshot];
            if (state) [states addObject:state];
        }
        FinishJSON(callback, @{@"value": states});
        return;
    }
    if (!key.length) {
        FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected a recorder ID"));
        return;
    }
    SveltynxAudioRecorder* recorder = group[key];
    NSDictionary* error = nil;
    if ([method isEqualToString:@"recorderCreate"] && !recorder) {
        if (!group) recorders[service] = group = [NSMutableDictionary dictionary];
        recorder = [SveltynxAudioRecorder new];
        recorder.key = key;
        recorder.cache = [NSURL URLWithString:args[0]];
        recorder.options = args[1];
        group[key] = recorder;
    } else if (!recorder) {
        FinishJSON(callback, Failure(@"ERR_RECORDING", @"The recorder was released"));
        return;
    } else if ([method isEqualToString:@"recorderPrepare"]) {
        error = [recorder prepare:args.firstObject == NSNull.null ? nil : args.firstObject];
    } else if ([method isEqualToString:@"recorderRecord"]) {
        error = [recorder record:args.firstObject == NSNull.null ? nil : args.firstObject];
    } else if ([method isEqualToString:@"recorderPause"]) [recorder pause];
    else if ([method isEqualToString:@"recorderStop"]) [recorder stop];
    else if ([method isEqualToString:@"recorderRelease"]) {
        [recorder discard];
        [group removeObjectForKey:key];
    }
    FinishJSON(callback, error ?: @{@"value": [recorder recordingSnapshot]});
}
}

napi_value AudioRecorderRequest(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2];
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 2) {
        napi_throw_type_error(env, nullptr, "Expected a recording command and a callback");
        return nullptr;
    }
    NSDictionary* command = sveltynx::desktop::ReadOptions(env, args[0]);
    napi_threadsafe_function callback;
    if (command && sveltynx::desktop::ReadReply(env, args[1], "Sveltynx Audio Recorder", callback)) {
        dispatch_async(dispatch_get_main_queue(), ^{ Execute(command, callback); });
    }
    return nullptr;
}
