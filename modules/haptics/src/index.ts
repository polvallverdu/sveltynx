import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";
import { type AndroidHaptics, ImpactFeedbackStyle, NotificationFeedbackType } from "./types.js";

export { AndroidHaptics, ImpactFeedbackStyle, NotificationFeedbackType } from "./types.js";

const haptics = nativeModule("Haptics");

async function vibrate(style: string): Promise<void> {
	if (device.platform === "desktop") await haptics.callAsync("vibrate", style);
	else haptics.call("vibrate", style);
}

/** For a button that was pressed, or something that snapped into its place. */
export async function impactAsync(
	style: ImpactFeedbackStyle = ImpactFeedbackStyle.Medium,
): Promise<void> {
	await vibrate(style);
}

/** For something that worked, needs attention, or failed. */
export async function notificationAsync(
	type: NotificationFeedbackType = NotificationFeedbackType.Success,
): Promise<void> {
	await vibrate(type);
}

/** For a choice that changed, such as each step of a picker. */
export async function selectionAsync(): Promise<void> {
	await vibrate("selection");
}

/** One of Android's own touches. It does nothing on iOS. */
export async function performAndroidHapticsAsync(type: AndroidHaptics): Promise<void> {
	if (device.platform === "android") haptics.call("touch", type);
}
