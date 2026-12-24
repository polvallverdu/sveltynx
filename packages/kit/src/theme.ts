/**
 * The colors that the platform's own controls get. In an app this is its `src/theme.json`: both
 * builds put that file in the place of this one. An app without the file gets these, the CLI's `zinc`.
 */
const theme: Record<"light" | "dark", Record<string, string>> = {
	light: {
		background: "#ffffff",
		foreground: "#09090b",
		card: "#ffffff",
		primary: "#18181b",
		"primary-foreground": "#fafafa",
		secondary: "#f4f4f5",
		"secondary-foreground": "#18181b",
		"muted-foreground": "#71717a",
		destructive: "#dc2626",
		"destructive-foreground": "#fafafa",
		border: "#e4e4e7",
		input: "#e4e4e7",
		ring: "#18181b",
	},
	dark: {
		background: "#09090b",
		foreground: "#fafafa",
		card: "#18181b",
		primary: "#fafafa",
		"primary-foreground": "#18181b",
		secondary: "#27272a",
		"secondary-foreground": "#fafafa",
		"muted-foreground": "#a1a1aa",
		destructive: "#f87171",
		"destructive-foreground": "#18181b",
		border: "#343438",
		input: "#3f3f46",
		ring: "#d4d4d8",
	},
};

export default theme;
