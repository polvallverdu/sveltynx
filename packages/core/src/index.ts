import type { Component } from "svelte";
import { mount } from "svelte";
import renderer, { setPage } from "./renderer.js";
import { onShellProps, type ShellProps, startProps } from "./shell.js";

/** The system's accent color and what goes with it, for the desktop controls' stylesheet. */
function accentStyle(accent: string | undefined, os: string, scheme: string): string {
	const dark = scheme === "dark";
	const fallback = os === "windows" ? (dark ? "#60cdff" : "#005fb8") : dark ? "#0a84ff" : "#007aff";
	const hex = /^#([0-9a-f]{6})$/i.exec(accent ?? "")?.[1] ?? fallback.slice(1);
	const [r, g, b] = [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [
		number,
		number,
		number,
	];
	// Hex: `rgb(r, g, b)` in an inline style did not reach the page on desktop.
	const hexOf = (channels: number[]) =>
		`#${channels
			.map((channel) =>
				Math.round(Math.min(255, Math.max(0, channel)))
					.toString(16)
					.padStart(2, "0"),
			)
			.join("")}`;
	const shade = (by: number) => hexOf([r * by, g * by, b * by]);
	// Text on the accent color is whichever of black and white stands out more.
	const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
	return [
		`--sx-accent: #${hex}`,
		`--sx-accent-hover: ${shade(light ? 0.94 : 1.08)}`,
		`--sx-accent-down: ${shade(light ? 0.86 : 0.88)}`,
		`--sx-accent-ring: #${hex}73`,
		`--sx-on-accent: ${light ? "#000000" : "#ffffff"}`,
	].join("; ");
}

/** Makes `App` the page. Call it once, in the app's entry file. */
export function createApp<Props extends Record<string, unknown>>(
	App: Component<Props>,
	props?: Props,
	/** `transformError` is Svelte's: it changes an error before a `<svelte:boundary>` gets it. */
	options: { transformError?: (error: unknown) => unknown } = {},
): void {
	(globalThis as Record<string, unknown>).renderPage = () => {
		const page = __CreatePage("0", 0);
		__SetCSSId([page], 0);

		/** `.dark`, `.desktop`, `.macos` and `var(--safe-top)` work in every stylesheet below the page. */
		const style = (shell: Partial<ShellProps>) => {
			const { colorScheme = "light", safeArea, platform, desktopOs } = shell;
			const os = desktopOs ?? "macos";
			__SetClasses(
				page,
				platform === "desktop" ? `${colorScheme} desktop ${os} ${os}-${colorScheme}` : colorScheme,
			);
			const { top = 0, right = 0, bottom = 0, left = 0 } = safeArea ?? {};
			__SetInlineStyles(
				page,
				`--safe-top: ${top}px; --safe-right: ${right}px; --safe-bottom: ${bottom}px; --safe-left: ${left}px${
					platform === "desktop" ? `; ${accentStyle(shell.accentColor, os, colorScheme)}` : ""
				}`,
			);
		};
		const current = startProps();
		style(current);
		onShellProps((fresh) => {
			style(Object.assign(current, fresh));
			__FlushElementTree();
		});

		mount(App, { ...options, target: setPage(page), renderer, props: props ?? ({} as Props) });
		__FlushElementTree(page);
	};
}
