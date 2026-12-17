import type { Component, Snippet } from "svelte";
import type { TabItem } from "./components.js";

interface Box {
	class?: string;
	style?: string;
	"aria-label"?: string;
}

export interface HostProps extends Box {
	children?: Snippet;
	colorScheme?: "light" | "dark";
	matchContents?: boolean;
}

export interface ButtonProps extends Box {
	children?: Snippet;
	label?: string;
	systemImage?: string;
	role?: "cancel" | "destructive";
	variant?:
		| "automatic"
		| "bordered"
		| "borderedProminent"
		| "borderless"
		| "plain"
		| "glass"
		| "glassProminent";
	disabled?: boolean;
	tint?: string;
	foreground?: string;
	onPress?: () => void;
	height?: number;
}

export interface ToggleProps extends Box {
	children?: Snippet;
	label?: string;
	systemImage?: string;
	isOn?: boolean;
	onIsOnChange?: (isOn: boolean) => void;
	variant?: "automatic" | "switch" | "button";
	disabled?: boolean;
	tint?: string;
}

export interface ProgressViewProps extends Box {
	label?: string;
	/** Progress from zero to one. Omit for indeterminate progress. */
	value?: number;
	variant?: "automatic" | "linear" | "circular";
	tint?: string;
	size?: number;
}

export interface TextProps extends Box {
	children?: Snippet;
	text?: string;
	tint?: string;
}

export interface TabBarItem extends TabItem {
	systemImage?: string;
	iconPath?: string | readonly string[];
}

export interface TabBarProps extends Box {
	items: readonly TabBarItem[];
	active?: string;
	onSelect?: (href: string) => void;
	backgroundColor?: string;
	borderColor?: string;
	selectedColor?: string;
	unselectedColor?: string;
}

export declare const available: boolean;
export declare const Host: Component<HostProps>;
export declare const Button: Component<ButtonProps>;
export declare const Toggle: Component<ToggleProps, Record<string, never>, "isOn">;
export declare const ProgressView: Component<ProgressViewProps>;
export declare const Text: Component<TextProps>;
export declare const TabBar: Component<TabBarProps>;
