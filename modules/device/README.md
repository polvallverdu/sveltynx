# @sveltynx/device

Expo's [`expo-device`](https://docs.expo.dev/versions/latest/sdk/device/) for Sveltynx: the information about the hardware, such as its brand, model, memory, processor and system, with the same functions and names, so Expo's docs apply. The app's platform, safe area, keyboard and theme are not here: they are in the core's `sveltynx/device`.

```ts
import * as Device from "@sveltynx/device";

Device.modelName; // "Pixel 8"
await Device.getDeviceTypeAsync(); // Device.DeviceType.PHONE
```
