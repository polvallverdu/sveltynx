import { type AndroidHaptics, ImpactFeedbackStyle, NotificationFeedbackType } from "./types.js";

export { AndroidHaptics, ImpactFeedbackStyle, NotificationFeedbackType } from "./types.js";

declare const navigator: { vibrate?(pattern: number[]): boolean } | undefined;

/** Phones' browsers can only turn the motor on and off, and Safari cannot do that either. */
const PATTERNS: Record<string, number[]> = {
	light: [20],
	soft: [30],
	medium: [35],
	rigid: [15],
	heavy: [50],
	selection: [10],
	success: [25, 90, 35],
	warning: [35, 110, 30],
	error: [25, 60, 25, 60, 40],
};

const vibrate = (name: string) => {
	if (typeof navigator !== "undefined") navigator.vibrate?.(PATTERNS[name] ?? []);
};

export async function impactAsync(
	style: ImpactFeedbackStyle = ImpactFeedbackStyle.Medium,
): Promise<void> {
	vibrate(style);
}

export async function notificationAsync(
	type: NotificationFeedbackType = NotificationFeedbackType.Success,
): Promise<void> {
	vibrate(type);
}

export async function selectionAsync(): Promise<void> {
	vibrate("selection");
}

export async function performAndroidHapticsAsync(_type: AndroidHaptics): Promise<void> {}
