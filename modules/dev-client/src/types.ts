/** An item of the developer menu, as in `expo-dev-menu`. */
export interface ExpoDevMenuItem {
	/** Its label. */
	name: string;
	/** Called when it is tapped. */
	callback: () => void;
	/** Whether the menu closes after it. Otherwise it opens again. */
	shouldCollapse?: boolean;
}
