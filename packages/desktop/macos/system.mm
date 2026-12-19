#import <Foundation/Foundation.h>
#import <IOKit/ps/IOPowerSources.h>
#import <IOKit/ps/IOPSKeys.h>
#import <SystemConfiguration/SystemConfiguration.h>

#include <algorithm>
#include <node_api.h>
#include <sys/resource.h>
#include <sys/sysctl.h>
#include <string>

namespace {
NSString* SysctlString(const char* name) {
    size_t length = 0;
    if (sysctlbyname(name, nullptr, &length, nullptr, 0) != 0 || length == 0) return nil;
    std::string buffer(length, '\0');
    if (sysctlbyname(name, buffer.data(), &length, nullptr, 0) != 0) return nil;
    return [NSString stringWithUTF8String:buffer.c_str()];
}

napi_value AsJSON(napi_env env, NSDictionary* value) {
    NSData* encoded = [NSJSONSerialization dataWithJSONObject:value options:0 error:nullptr];
    if (!encoded) {
        napi_throw_error(env, nullptr, "Could not serialize macOS system information");
        return nullptr;
    }
    napi_value result;
    napi_create_string_utf8(env, static_cast<const char*>(encoded.bytes), encoded.length, &result);
    return result;
}

NSDictionary* InternalBattery() {
    id sources = CFBridgingRelease(IOPSCopyPowerSourcesInfo());
    if (!sources) return nil;
    NSArray* list = CFBridgingRelease(IOPSCopyPowerSourcesList((__bridge CFTypeRef)sources));
    for (id source in list) {
        NSDictionary* description = (__bridge NSDictionary*)IOPSGetPowerSourceDescription(
            (__bridge CFTypeRef)sources, (__bridge CFTypeRef)source);
        if ([description[@kIOPSTypeKey] isEqualToString:@kIOPSInternalBatteryType] &&
            [description[@kIOPSIsPresentKey] boolValue]) {
            return description;
        }
    }
    return nil;
}
NSDictionary* CopyNetworkEntity(CFStringRef family, NSString* interface) {
    NSString* key = CFBridgingRelease(interface
        ? SCDynamicStoreKeyCreateNetworkInterfaceEntity(nullptr, kSCDynamicStoreDomainState,
            (__bridge CFStringRef)interface, family)
        : SCDynamicStoreKeyCreateNetworkGlobalEntity(nullptr, kSCDynamicStoreDomainState, family));
    return CFBridgingRelease(SCDynamicStoreCopyValue(nullptr, (__bridge CFStringRef)key));
}

NSString* NetworkInterfaceType(NSString* name) {
    if (!name) return @"NONE";
    if ([name hasPrefix:@"utun"] || [name hasPrefix:@"ipsec"]) return @"VPN";
    NSArray* interfaces = CFBridgingRelease(SCNetworkInterfaceCopyAll());
    for (id item in interfaces) {
        SCNetworkInterfaceRef interface = (__bridge SCNetworkInterfaceRef)item;
        NSString* bsdName = (__bridge NSString*)SCNetworkInterfaceGetBSDName(interface);
        if (![bsdName isEqualToString:name]) continue;
        CFStringRef type = SCNetworkInterfaceGetInterfaceType(interface);
        if (!type) break;
        if (CFEqual(type, kSCNetworkInterfaceTypeIEEE80211)) return @"WIFI";
        if (CFEqual(type, kSCNetworkInterfaceTypeEthernet)) return @"ETHERNET";
        if (CFEqual(type, kSCNetworkInterfaceTypeWWAN)) return @"CELLULAR";
        if (CFEqual(type, kSCNetworkInterfaceTypeBluetooth)) return @"BLUETOOTH";
        break;
    }
    return @"UNKNOWN";
}
}  // namespace

napi_value ReadDevice(napi_env env, napi_callback_info info) {
    NSProcessInfo* process = NSProcessInfo.processInfo;
    NSOperatingSystemVersion version = process.operatingSystemVersion;
    NSString* build = SysctlString("kern.osversion");
    NSString* model = SysctlString("hw.model");
    int arm64 = 0;
    size_t size = sizeof(arm64);
    sysctlbyname("hw.optional.arm64", &arm64, &size, nullptr, 0);
    NSString* computer = CFBridgingRelease(SCDynamicStoreCopyComputerName(nullptr, nullptr));

    return AsJSON(env, @{
        @"isDevice": @(![model hasPrefix:@"VirtualMac"] && ![model hasPrefix:@"VMware"]),
        @"brand": @"Apple",
        @"manufacturer": @"Apple",
        @"modelId": model ?: NSNull.null,
        @"deviceType": @3,
        @"totalMemory": @(process.physicalMemory),
        @"supportedCpuArchitectures": arm64 ? @[@"arm64"] : @[@"x86_64"],
        @"osName": @"macOS",
        @"osVersion": [NSString stringWithFormat:@"%ld.%ld.%ld",
            version.majorVersion, version.minorVersion, version.patchVersion],
        @"osBuildId": build ?: NSNull.null,
        @"osInternalBuildId": build ?: NSNull.null,
        @"deviceName": computer ?: NSNull.null,
    });
}

napi_value ReadUptime(napi_env env, napi_callback_info info) {
    napi_value result;
    napi_create_double(env, NSProcessInfo.processInfo.systemUptime * 1000, &result);
    return result;
}

napi_value ReadMemoryLimit(napi_env env, napi_callback_info info) {
    struct rlimit limit;
    const double bytes = getrlimit(RLIMIT_AS, &limit) == 0 && limit.rlim_cur != RLIM_INFINITY
        ? static_cast<double>(limit.rlim_cur) : -1;
    napi_value result;
    napi_create_double(env, bytes, &result);
    return result;
}

napi_value ReadBattery(napi_env env, napi_callback_info info) {
    NSDictionary* battery = InternalBattery();
    NSNumber* capacity = battery[@kIOPSCurrentCapacityKey];
    NSNumber* maximum = battery[@kIOPSMaxCapacityKey];
    const double level = capacity && maximum.doubleValue > 0
        ? std::min(1.0, std::max(0.0, capacity.doubleValue / maximum.doubleValue)) : -1;
    NSString* source = battery[@kIOPSPowerSourceStateKey];
    int state = 0;
    if ([battery[@kIOPSIsChargingKey] boolValue]) state = 2;
    else if ([source isEqualToString:@kIOPSBatteryPowerValue]) state = 1;
    else if ([source isEqualToString:@kIOPSACPowerValue]) state = level >= 1 ? 3 : 4;
    BOOL lowPowerMode = NO;
    if (@available(macOS 12.0, *)) lowPowerMode = NSProcessInfo.processInfo.lowPowerModeEnabled;
    return AsJSON(env, @{
        @"batteryLevel": @(level),
        @"batteryState": @(state),
        @"lowPowerMode": @(lowPowerMode),
    });
}

napi_value ReadNetwork(napi_env env, napi_callback_info info) {
    NSDictionary* ipv4 = CopyNetworkEntity(kSCEntNetIPv4, nil);
    NSDictionary* ipv6 = CopyNetworkEntity(kSCEntNetIPv6, nil);
    NSString* primary = ipv4[(__bridge NSString*)kSCDynamicStorePropNetPrimaryInterface]
        ?: ipv6[(__bridge NSString*)kSCDynamicStorePropNetPrimaryInterface];
    NSDictionary* addresses = primary ? CopyNetworkEntity(kSCEntNetIPv4, primary) : nil;
    NSArray* localAddresses = addresses[(__bridge NSString*)kSCPropNetIPv4Addresses];
    return AsJSON(env, @{
        @"type": NetworkInterfaceType(primary),
        @"connected": @(primary != nil),
        @"ip": localAddresses.firstObject ?: @"0.0.0.0",
    });
}
