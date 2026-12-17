/** Only on iOS. */
export enum ApplicationReleaseType {
	UNKNOWN = 0,
	SIMULATOR = 1,
	ENTERPRISE = 2,
	DEVELOPMENT = 3,
	AD_HOC = 4,
	APP_STORE = 5,
}

/** Only on iOS. */
export type PushNotificationServiceEnvironment = "development" | "production" | null;

/** Only on iOS. */
export type AppleAppStoreEnvironment = "production" | "sandbox" | "xcode" | null;
