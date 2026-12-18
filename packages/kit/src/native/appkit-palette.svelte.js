import { theme } from "sveltynx/device";

/** The macOS system colors the page draws with beside AppKit's views. */
export function macColors() {
	const dark = theme.current === "dark";
	return {
		window: dark ? "#2b2b2d" : "#ececec",
		sheet: dark ? "#323234" : "#f5f5f5",
		group: dark ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.035)",
		groupBorder: dark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.08)",
		separator: dark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)",
		label: dark ? "#ffffffd9" : "#000000d9",
		secondary: dark ? "#ffffff8c" : "#00000080",
		shadow: dark ? "rgba(0, 0, 0, 0.5)" : "rgba(0, 0, 0, 0.25)",
	};
}
