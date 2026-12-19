#pragma once

#include "window-request.h"

void TrimMovie(NSView* owner, NSURL* file, NSDictionary* options, napi_threadsafe_function callback);
