import type { SecureStoreOptions } from "./types.js";

export * from "./types.js";

/** A browser has nowhere to keep a secret. Use a cookie that only the server reads. */
const refuse = (): never => {
	throw new Error("A browser has no secure store. isAvailableAsync() tells if there is one");
};

export const getItemAsync = async (
	_key: string,
	_options?: SecureStoreOptions,
): Promise<string | null> => refuse();
export const setItemAsync = async (
	_key: string,
	_value: string,
	_options?: SecureStoreOptions,
): Promise<void> => refuse();
export const deleteItemAsync = async (_key: string, _options?: SecureStoreOptions): Promise<void> =>
	refuse();
export const getItem = (_key: string, _options?: SecureStoreOptions): string | null => refuse();
export const setItem = (_key: string, _value: string, _options?: SecureStoreOptions): void =>
	refuse();
export const isAvailableAsync = async (): Promise<boolean> => false;
export const canUseBiometricAuthentication = (): boolean => false;
