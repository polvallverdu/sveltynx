#import <AVFoundation/AVFoundation.h>

#include "window-request.h"

#include <cmath>

using sveltynx::desktop::Result;

@interface SveltynxSpeech : NSObject <AVSpeechSynthesizerDelegate>
@property(nonatomic) AVSpeechSynthesizer* engine;
@property(nonatomic) NSMapTable<AVSpeechUtterance*, NSString*>* ids;
@property(nonatomic) NSMutableArray<AVSpeechUtterance*>* queue;
@property(nonatomic) napi_threadsafe_function events;
- (void)stop;
@end

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

SveltynxSpeech* speech;

void Emit(napi_threadsafe_function events, NSDictionary* value) {
    if (!events) return;
    NSData* json = [NSJSONSerialization dataWithJSONObject:value options:0 error:nil];
    NSString* text = json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : nil;
    if (!text) return;
    auto result = std::make_unique<Result>();
    result->error = false;
    result->value = text.UTF8String ?: "";
    if (napi_call_threadsafe_function(events, result.get(), napi_tsfn_nonblocking) == napi_ok) result.release();
}

void Reply(napi_threadsafe_function callback, id value = nil) {
    FinishJSON(callback, @{@"value": value ?: NSNull.null});
}

void Fail(napi_threadsafe_function callback, NSString* code, NSString* message) {
    FinishJSON(callback, @{@"error": @{@"code": code, @"message": message}});
}

double Number(NSDictionary* options, NSString* name, double fallback) {
    id value = options[name];
    if (![value isKindOfClass:NSNumber.class]) return fallback;
    double number = [value doubleValue];
    return std::isfinite(number) ? number : fallback;
}

NSArray* Voices() {
    NSMutableArray* list = [NSMutableArray array];
    for (AVSpeechSynthesisVoice* voice in AVSpeechSynthesisVoice.speechVoices) {
        [list addObject:@{@"identifier": voice.identifier, @"name": voice.name, @"language": voice.language,
            @"quality": voice.quality != AVSpeechSynthesisVoiceQualityDefault ? @"Enhanced" : @"Default"}];
    }
    return list;
}

void Speak(NSArray* args, napi_threadsafe_function callback) {
    if (args.count < 2 || ![args[0] isKindOfClass:NSString.class] || ![args[1] isKindOfClass:NSString.class]) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Speech needs an utterance ID and text");
        return;
    }
    if (!speech) {
        Fail(callback, @"ERR_SPEECH_UNAVAILABLE", @"The speech session is closed");
        return;
    }
    NSString* identifier = args[0];
    NSString* text = args[1];
    NSDictionary* options = args.count > 2 && [args[2] isKindOfClass:NSDictionary.class] ? args[2] : @{};
    NSString* voiceId = StringOption(options, @"voice");
    AVSpeechSynthesisVoice* voice;
    if (voiceId) {
        voice = [AVSpeechSynthesisVoice voiceWithIdentifier:voiceId];
        if (!voice) {
            Fail(callback, @"ERR_INVALID_VOICE", @"The requested voice is unavailable");
            return;
        }
    } else if (NSString* language = StringOption(options, @"language")) {
        voice = [AVSpeechSynthesisVoice voiceWithLanguage:language];
    }
    if (!text.length) {
        Emit(speech.events, @{@"type": @"done", @"id": identifier});
        Reply(callback);
        return;
    }
    AVSpeechUtterance* utterance = [AVSpeechUtterance speechUtteranceWithString:text];
    if (voice) utterance.voice = voice;
    utterance.pitchMultiplier = (float)std::fmax(0.5, std::fmin(2, Number(options, @"pitch", 1)));
    double rate = Number(options, @"rate", 1) * AVSpeechUtteranceDefaultSpeechRate;
    utterance.rate = (float)std::fmax(AVSpeechUtteranceMinimumSpeechRate, std::fmin(AVSpeechUtteranceMaximumSpeechRate, rate));
    utterance.volume = (float)std::fmax(0, std::fmin(1, Number(options, @"volume", 1)));
    if (!speech.engine) {
        speech.engine = [AVSpeechSynthesizer new];
        speech.engine.delegate = speech;
    }
    [speech.ids setObject:identifier forKey:utterance];
    [speech.queue addObject:utterance];
    [speech.engine speakUtterance:utterance];
    Reply(callback);
}
}  // namespace

@implementation SveltynxSpeech
- (instancetype)init {
    if (self = [super init]) {
        self.ids = [NSMapTable strongToStrongObjectsMapTable];
        self.queue = [NSMutableArray array];
    }
    return self;
}

- (void)stop {
    NSArray* pending = [self.queue copy];
    for (AVSpeechUtterance* utterance in pending) {
        NSString* identifier = [self.ids objectForKey:utterance];
        Emit(self.events, @{@"type": @"stopped", @"id": identifier});
    }
    [self.queue removeAllObjects];
    [self.ids removeAllObjects];
    if (pending.count) [self.engine stopSpeakingAtBoundary:AVSpeechBoundaryImmediate];
}

- (void)result:(NSString*)type forUtterance:(AVSpeechUtterance*)utterance range:(NSRange)range {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* identifier = [self.ids objectForKey:utterance];
        if (!identifier) return;
        NSMutableDictionary* event = [@{@"id": identifier, @"type": type} mutableCopy];
        if (range.location != NSNotFound) {
            event[@"charIndex"] = @(range.location);
            event[@"charLength"] = @(range.length);
        }
        if ([type isEqual:@"done"] || [type isEqual:@"stopped"]) {
            [self.ids removeObjectForKey:utterance];
            [self.queue removeObjectIdenticalTo:utterance];
        }
        Emit(self.events, event);
    });
}

- (void)speechSynthesizer:(AVSpeechSynthesizer*)engine didStartSpeechUtterance:(AVSpeechUtterance*)utterance {
    [self result:@"started" forUtterance:utterance range:NSMakeRange(NSNotFound, 0)];
}
- (void)speechSynthesizer:(AVSpeechSynthesizer*)engine willSpeakRangeOfSpeechString:(NSRange)range
               utterance:(AVSpeechUtterance*)utterance {
    [self result:@"boundary" forUtterance:utterance range:range];
}
- (void)speechSynthesizer:(AVSpeechSynthesizer*)engine didFinishSpeechUtterance:(AVSpeechUtterance*)utterance {
    [self result:@"done" forUtterance:utterance range:NSMakeRange(NSNotFound, 0)];
}
- (void)speechSynthesizer:(AVSpeechSynthesizer*)engine didCancelSpeechUtterance:(AVSpeechUtterance*)utterance {
    [self result:@"stopped" forUtterance:utterance range:NSMakeRange(NSNotFound, 0)];
}
@end

napi_value SpeechRequest(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!ReadWindowRequest(env, info, "Sveltynx Speech", view, options, callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* method = StringOption(options, @"method");
        NSArray* args = [options[@"args"] isKindOfClass:NSArray.class] ? options[@"args"] : @[];
        if ([method isEqual:@"speak"]) Speak(args, callback);
        else if ([method isEqual:@"getVoices"]) Reply(callback, Voices());
        else if ([method isEqual:@"isSpeaking"]) Reply(callback, @(speech.engine.speaking));
        else if ([method isEqual:@"pause"]) {
            [speech.engine pauseSpeakingAtBoundary:AVSpeechBoundaryImmediate];
            Reply(callback);
        } else if ([method isEqual:@"resume"]) {
            [speech.engine continueSpeaking];
            Reply(callback);
        } else if ([method isEqual:@"stop"]) {
            [speech stop];
            Reply(callback);
        } else Fail(callback, @"ERR_METHOD_MISSING", @"Unknown macOS Speech method");
    });
    return nullptr;
}

napi_value SpeechEvents(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    size_t count = 1;
    napi_value args[1];
    napi_valuetype type;
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_typeof(env, args[0], &type) != napi_ok || (type != napi_null && type != napi_function)) {
        napi_throw_type_error(env, nullptr, "Expected a Speech event callback or null");
        return nullptr;
    }
    napi_threadsafe_function events = nullptr;
    if (type == napi_function && !ReadReply(env, args[0], "Sveltynx Speech events", events)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        if (speech) {
            napi_threadsafe_function old = speech.events;
            speech.events = nullptr;
            [speech stop];
            if (old) napi_release_threadsafe_function(old, napi_tsfn_abort);
            speech = nil;
        }
        if (events) {
            speech = [SveltynxSpeech new];
            speech.events = events;
        }
    });
    return nullptr;
}
