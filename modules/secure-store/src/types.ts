export type KeychainAccessibilityConstant = number;

/** When iOS lets the app read a value. Those "this device only" do not move to a new phone. */
export const AFTER_FIRST_UNLOCK: KeychainAccessibilityConstant = 0;
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: KeychainAccessibilityConstant = 1;
/** @deprecated iOS has no such thing any more. It is the same as `AFTER_FIRST_UNLOCK`. */
export const ALWAYS: KeychainAccessibilityConstant = 2;
export const WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: KeychainAccessibilityConstant = 3;
/** @deprecated It is the same as `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. */
export const ALWAYS_THIS_DEVICE_ONLY: KeychainAccessibilityConstant = 4;
export const WHEN_UNLOCKED: KeychainAccessibilityConstant = 5;
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY: KeychainAccessibilityConstant = 6;

export interface SecureStoreOptions {
	/** A name for a group of values. A value is found only with the one it was stored with. */
	keychainService?: string;
	/** Asks for a fingerprint or a face. On Android it also asks when storing. */
	requireAuthentication?: boolean;
	/** What the question says. */
	authenticationPrompt?: string;
	/** Android: whether a face needs a tap too. It is `true` without this. */
	requireConfirmation?: boolean;
	/** iOS: when the app can read the value. It is `WHEN_UNLOCKED` without this. */
	keychainAccessible?: KeychainAccessibilityConstant;
	/** iOS: the group of apps that share the value. */
	accessGroup?: string;
}
