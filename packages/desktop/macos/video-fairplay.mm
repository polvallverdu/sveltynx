#include "video-fairplay.h"

@interface SveltynxFairPlayNoRedirect : NSObject <NSURLSessionTaskDelegate>
@end

@implementation SveltynxFairPlayNoRedirect
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task
    willPerformHTTPRedirection:(NSHTTPURLResponse*)response newRequest:(NSURLRequest*)request
             completionHandler:(void (^)(NSURLRequest*))completion {
    completion(nil);
}
@end

@implementation SveltynxFairPlay {
    AVContentKeySession* _keys;
    AVURLAsset* _asset;
    dispatch_queue_t _queue;
    NSURLSession* _network;
    NSDictionary* _options;
    NSData* _certificate;
    NSMutableArray<AVContentKeyRequest*>* _waiting;
    void (^_failed)(NSString*);
    BOOL _disposed;
}

- (instancetype)initWithAsset:(AVURLAsset*)asset options:(NSDictionary*)options
                       failed:(void (^)(NSString*))failed {
    self = [super init];
    if (self) {
        _asset = asset;
        _options = [options copy];
        _failed = [failed copy];
        _queue = dispatch_queue_create("dev.sveltynx.fairplay", DISPATCH_QUEUE_SERIAL);
        NSURLSessionConfiguration* config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
        config.timeoutIntervalForRequest = 15;
        config.timeoutIntervalForResource = 30;
        config.HTTPShouldSetCookies = NO;
        config.URLCredentialStorage = nil;
        _network = [NSURLSession sessionWithConfiguration:config
            delegate:[SveltynxFairPlayNoRedirect new] delegateQueue:nil];
        _keys = [AVContentKeySession contentKeySessionWithKeySystem:AVContentKeySystemFairPlayStreaming];
        [_keys setDelegate:self queue:_queue];
        [_keys addContentKeyRecipient:asset];
    }
    return self;
}

- (NSMutableURLRequest*)request:(NSURL*)url {
    NSMutableURLRequest* request = [NSMutableURLRequest requestWithURL:url];
    NSDictionary* headers = _options[@"headers"];
    for (NSString* field in headers) [request setValue:headers[field] forHTTPHeaderField:field];
    return request;
}

- (void)load:(NSMutableURLRequest*)request kind:(NSString*)kind
    complete:(void (^)(NSData*, NSString*))complete {
    [[_network dataTaskWithRequest:request completionHandler:^(NSData* data, NSURLResponse* response, NSError* error) {
        dispatch_async(self->_queue, ^{
            if (self->_disposed) return;
            const NSInteger status = ((NSHTTPURLResponse*)response).statusCode;
            if (error) complete(nil, [NSString stringWithFormat:@"Could not reach the FairPlay %@", kind]);
            else if (status < 200 || status >= 300)
                complete(nil, [NSString stringWithFormat:@"The FairPlay %@ answered HTTP %ld", kind, status]);
            else if (!data.length || data.length > 2 * 1024 * 1024)
                complete(nil, [NSString stringWithFormat:@"The FairPlay %@ returned invalid data", kind]);
            else complete(data, nil);
        });
    }] resume];
}

- (void)fail:(AVContentKeyRequest*)request message:(NSString*)message {
    NSError* error = [NSError errorWithDomain:@"dev.sveltynx.fairplay" code:1
        userInfo:@{NSLocalizedDescriptionKey: message}];
    [request processContentKeyResponseError:error];
    dispatch_async(dispatch_get_main_queue(), ^{ self->_failed(message); });
}

- (void)sendLicense:(NSData*)spc forKey:(AVContentKeyRequest*)request {
    NSURL* url = [NSURL URLWithString:_options[@"licenseServer"]];
    NSMutableURLRequest* post = [self request:url];
    post.HTTPMethod = @"POST";
    post.HTTPBody = spc;
    if (![post valueForHTTPHeaderField:@"Content-Type"])
        [post setValue:@"application/octet-stream" forHTTPHeaderField:@"Content-Type"];
    [self load:post kind:@"license server" complete:^(NSData* data, NSString* failure) {
        if (failure) [self fail:request message:failure];
        else [request processContentKeyResponse:[AVContentKeyResponse contentKeyResponseWithFairPlayStreamingKeyResponseData:data]];
    }];
}

- (void)answer:(AVContentKeyRequest*)request withCertificate:(NSData*)certificate {
    NSString* content = _options[@"contentId"];
    if (![content isKindOfClass:NSString.class]) {
        content = nil;
        id identifier = request.identifier;
        if ([identifier isKindOfClass:NSURL.class]) identifier = [identifier absoluteString];
        if ([identifier isKindOfClass:NSString.class]) {
            content = [identifier hasPrefix:@"skd://"] ? [identifier substringFromIndex:6] : identifier;
        }
    }
    if (!content.length) {
        [self fail:request message:@"The FairPlay stream did not supply a content identifier"];
        return;
    }
    [request makeStreamingContentKeyRequestDataForApp:certificate
        contentIdentifier:[content dataUsingEncoding:NSUTF8StringEncoding] options:nil
        completionHandler:^(NSData* spc, NSError* error) {
            dispatch_async(self->_queue, ^{
                if (self->_disposed) return;
                if (error || !spc.length) [self fail:request message:@"Could not prepare a FairPlay license request"];
                else [self sendLicense:spc forKey:request];
            });
        }];
}

- (void)provide:(AVContentKeyRequest*)request {
    if (_disposed) return;
    if (_certificate) {
        [self answer:request withCertificate:_certificate];
        return;
    }
    if (_waiting) {
        [_waiting addObject:request];
        return;
    }
    _waiting = [NSMutableArray arrayWithObject:request];
    NSURL* url = [NSURL URLWithString:_options[@"certificateUrl"]];
    void (^ready)(NSData*, NSString*) = ^(NSData* data, NSString* error) {
        NSArray* waiting = self->_waiting;
        self->_waiting = nil;
        self->_certificate = data;
        for (AVContentKeyRequest* pending in waiting) {
            if (error) [self fail:pending message:error];
            else [self answer:pending withCertificate:data];
        }
    };
    if (url.isFileURL) {
        NSData* data = [NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:nullptr];
        if (!data.length || data.length > 2 * 1024 * 1024) ready(nil, @"Could not read the FairPlay certificate");
        else ready(data, nil);
    } else [self load:[self request:url] kind:@"certificate server" complete:ready];
}

- (void)contentKeySession:(AVContentKeySession*)session didProvideContentKeyRequest:(AVContentKeyRequest*)request {
    [self provide:request];
}

- (void)contentKeySession:(AVContentKeySession*)session didProvideRenewingContentKeyRequest:(AVContentKeyRequest*)request {
    [self provide:request];
}

- (void)dispose {
    dispatch_async(_queue, ^{
        self->_disposed = YES;
        [self->_network invalidateAndCancel];
        [self->_keys removeContentKeyRecipient:self->_asset];
        [self->_keys expire];
        self->_waiting = nil;
    });
}
@end
