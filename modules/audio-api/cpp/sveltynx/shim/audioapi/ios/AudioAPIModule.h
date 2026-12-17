// Sveltynx's stand-in for upstream's React Native module, which SystemNotificationManager names. It
// holds what plays; sveltynx/ios/Engine.mm makes the one there is.
#pragma once
#import <Foundation/Foundation.h>

#include <audioapi/events/AudioEvent.h>
#include <audioapi/events/AudioEventPayload.h>

@class AudioEngine;
@class AudioSessionManager;

@interface AudioAPIModule : NSObject

@property (nonatomic, strong) AudioSessionManager *audioSessionManager;
@property (nonatomic, strong) AudioEngine *audioEngine;

/// For events that are not Web Audio's: nothing hears them.
- (void)invokeHandlerWithEventName:(audioapi::AudioEvent)event payload:(audioapi::AudioEventPayload)payload;

@end
