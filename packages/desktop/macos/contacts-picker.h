#pragma once

#import <AppKit/AppKit.h>

#include <node_api.h>

void ShowContactPicker(NSView* view, NSURL* cache, napi_threadsafe_function callback);
