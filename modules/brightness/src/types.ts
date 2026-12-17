export enum BrightnessMode {
	UNKNOWN = 0,
	AUTOMATIC = 1,
	MANUAL = 2,
}

export type BrightnessEvent = {
	/** From 0 to 1. */
	brightness: number;
};
