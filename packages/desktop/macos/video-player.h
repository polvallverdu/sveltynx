#pragma once

#import <AVFoundation/AVFoundation.h>

namespace sveltynx::desktop {
// Accessed on the AppKit queue.
extern NSNotificationName const VideoPlayerChanged;
AVPlayer* VideoPlayerForKey(NSNumber* key);
}
