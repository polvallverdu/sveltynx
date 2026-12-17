/** How a notice feels. */
export enum NotificationFeedbackType {
	Success = "success",
	Warning = "warning",
	Error = "error",
}

/** How heavy the things that bump into each other are. */
export enum ImpactFeedbackStyle {
	Light = "light",
	Medium = "medium",
	Heavy = "heavy",
	Soft = "soft",
	Rigid = "rigid",
}

/** The touches that Android has of its own. Older versions do not have all of them. */
export enum AndroidHaptics {
	Confirm = "confirm",
	Reject = "reject",
	Gesture_Start = "gesture-start",
	Gesture_End = "gesture-end",
	Toggle_On = "toggle-on",
	Toggle_Off = "toggle-off",
	Clock_Tick = "clock-tick",
	Context_Click = "context-click",
	Drag_Start = "drag-start",
	Keyboard_Tap = "keyboard-tap",
	Keyboard_Press = "keyboard-press",
	Keyboard_Release = "keyboard-release",
	Long_Press = "long-press",
	Virtual_Key = "virtual-key",
	Virtual_Key_Release = "virtual-key-release",
	No_Haptics = "no-haptics",
	Segment_Tick = "segment-tick",
	Segment_Frequent_Tick = "segment-frequent-tick",
	Text_Handle_Move = "text-handle-move",
}
