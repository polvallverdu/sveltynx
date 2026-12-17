export type PowerState = {
	batteryLevel: number;
	batteryState: BatteryState;
	lowPowerMode: boolean;
};

export enum BatteryState {
	UNKNOWN = 0,
	UNPLUGGED = 1,
	CHARGING = 2,
	FULL = 3,
	/** Only on Android. Plugged in, but not charging, for example to protect the battery. */
	NOT_CHARGING = 4,
}

export type BatteryLevelEvent = {
	/** From 0 to 1. */
	batteryLevel: number;
};

export type BatteryStateEvent = {
	batteryState: BatteryState;
};

export type PowerModeEvent = {
	lowPowerMode: boolean;
};
