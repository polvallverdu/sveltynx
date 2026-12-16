export enum NetworkStateType {
	/** There is no connection. */
	NONE = "NONE",
	/** There may be one, of a kind that the phone does not tell. Browsers never do. */
	UNKNOWN = "UNKNOWN",
	CELLULAR = "CELLULAR",
	WIFI = "WIFI",
	/** Only on Android. */
	BLUETOOTH = "BLUETOOTH",
	ETHERNET = "ETHERNET",
	/** Only on Android, and no phone has it any more. */
	WIMAX = "WIMAX",
	/** Only on Android. */
	VPN = "VPN",
	/** Only on Android. */
	OTHER = "OTHER",
}

export type NetworkState = {
	type?: NetworkStateType;
	/** Whether there is a network. It may not lead to the internet. */
	isConnected?: boolean;
	/** Android checks it. iOS and browsers only repeat `isConnected`. */
	isInternetReachable?: boolean;
};

export type NetworkStateEvent = NetworkState;
