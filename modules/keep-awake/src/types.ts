export type KeepAwakeEvent = {
	state: KeepAwakeEventState;
};

export enum KeepAwakeEventState {
	RELEASE = "release",
}

/** Only on the web. */
export type KeepAwakeListener = (event: KeepAwakeEvent) => void;

export type KeepAwakeOptions = {
	/** Not used here, as the functions that take it are React's. */
	suppressDeactivateWarnings?: boolean;
	/** Only on the web. */
	listener?: KeepAwakeListener;
};
