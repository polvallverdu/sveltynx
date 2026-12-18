#pragma once

#import <AVFoundation/AVFoundation.h>

namespace sveltynx::desktop {
// Accessed on the AppKit queue.
extern NSNotificationName const VideoPlayerChanged;
AVPlayer* VideoPlayerForKey(NSNumber* key);
NSString* VideoCaptionForKey(NSNumber* key);
NSArray<NSDictionary*>* VideoExternalSubtitles(NSNumber* key);
NSString* VideoSelectedExternalSubtitle(NSNumber* key);
void VideoSelectExternalSubtitle(NSNumber* key, NSString* track);
}
