/** A button of an alert, or a line of an action sheet. */
export interface AlertButton {
	/** Without one it is "OK" or "Cancel", on the phone in the user's language. */
	text?: string;
	/**
	 * `destructive` is red, for what cannot be undone. `cancel` is the way out: choosing it gives
	 * `null`, as going back does.
	 */
	style?: "default" | "cancel" | "destructive";
}

export interface ConfirmOptions {
	/** The text of the button that does it. */
	ok?: string;
	cancel?: string;
	/** Makes that button red. */
	destructive?: boolean;
}

export interface ActionSheetOptions {
	title?: string;
	message?: string;
	/** An iPad shows the sheet next to this: the event of a tap, or an element from `bind:this`. */
	at?: Event | Element;
}

export interface MenuItem {
	text: string;
	/** A line icon on a 24 by 24 grid: the `path` that `Icon` takes. */
	icon?: string | string[];
	/** With `true` or `false` the item can be on or off, and shows which. */
	checked?: boolean;
	disabled?: boolean;
	/** `destructive` is red, for what cannot be undone. */
	style?: "default" | "destructive";
}

export interface PickerOptions {
	/** What is chosen when the picker opens. Now, without it. */
	value?: Date | null;
	/** The first moment that can be chosen. `pickDate` only looks at its day, and `pickTime` at its time. */
	minimumDate?: Date | null;
	/** The last moment that can be chosen. `pickDate` only looks at its day, and `pickTime` at its time. */
	maximumDate?: Date | null;
	title?: string;
}

export interface TimePickerOptions extends PickerOptions {
	/** The user's own setting, without it. Browsers always follow that. */
	is24Hour?: boolean;
}
