import { device } from "sveltynx/device";

// Only Android has them so far.
export const controls = $state({ native: true, available: device.platform === "android" });
