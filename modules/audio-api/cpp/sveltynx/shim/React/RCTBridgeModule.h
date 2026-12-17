// Sveltynx's stand-in for React Native's header, which upstream's AudioSessionManager names for two
// types of block only.
#pragma once
#import <Foundation/Foundation.h>

typedef void (^RCTPromiseResolveBlock)(id result);
typedef void (^RCTPromiseRejectBlock)(NSString *code, NSString *message, NSError *error);
