import { mount, unmount } from "svelte";
import { isHardToRead } from "./contrast.js";
import { answer, type Mode, question } from "./time.js";
import type {
	ActionSheetOptions,
	AlertButton,
	ConfirmOptions,
	MenuItem,
	PickerOptions,
	TimePickerOptions,
} from "./types.js";

export { fromLocalText, toLocalText } from "./time.js";
export type * from "./types.js";

/**
 * The alerts, the action sheet and the frame of the pickers are `<dialog>`s: the browser keeps the
 * focus inside, hides the page behind from screen readers and gives the focus back. The menu and the
 * calendar are made with bits-ui, for the keyboard and screen readers. They are loaded when one opens.
 */
const STYLE = `
.sveltynx-dialog {
	box-sizing: border-box;
	width: min(420px, calc(100% - 48px));
	max-height: calc(100% - 48px);
	margin: auto;
	padding: 24px;
	overflow: auto;
	border: 0;
	border-radius: 16px;
	--sveltynx-dialog-action: var(--primary);
	background: var(--popover, var(--card, Canvas));
	color: var(--foreground, CanvasText);
	font-size: 16px;
	line-height: 1.4;
	box-shadow: 0 16px 48px rgba(0, 0, 0, 0.3);
	opacity: 0;
	transform: scale(0.95);
	transition: opacity 140ms, transform 140ms cubic-bezier(0.2, 0.8, 0.2, 1), display 140ms allow-discrete, overlay 140ms allow-discrete;
}
.sveltynx-dialog::backdrop {
	background: rgba(0, 0, 0, 0.5);
	opacity: 0;
	transition: opacity 140ms, display 140ms allow-discrete, overlay 140ms allow-discrete;
}
.sveltynx-dialog-sheet { transform: translateY(100%); transition-duration: 240ms; }
.sveltynx-dialog[open] { opacity: 1; transform: none; }
.sveltynx-dialog[open]::backdrop { opacity: 1; }
@starting-style {
	.sveltynx-dialog[open] { opacity: 0; transform: scale(0.95); }
	.sveltynx-dialog-sheet[open] { transform: translateY(100%); }
	.sveltynx-dialog[open]::backdrop { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
	.sveltynx-dialog, .sveltynx-dialog::backdrop { transition: none; }
}
.sveltynx-dialog h2 { margin: 0; font-size: 18px; }
.sveltynx-dialog p { margin: 8px 0 0; color: var(--muted-foreground, inherit); white-space: pre-line; }
.sveltynx-dialog form { margin: 0; }
.sveltynx-dialog input {
	box-sizing: border-box;
	width: 100%;
	height: 48px;
	margin-top: 16px;
	padding: 0 12px;
	border: 1px solid var(--border, GrayText);
	border-radius: 8px;
	background: none;
	color: inherit;
	font: inherit;
}
.sveltynx-dialog button {
	padding: 10px 12px;
	border: 0;
	border-radius: 8px;
	background: none;
	color: var(--sveltynx-dialog-action, inherit);
	font: inherit;
	font-weight: 500;
	text-align: start;
	cursor: pointer;
	transition: background-color 150ms, filter 150ms;
}
.sveltynx-dialog button:hover, .sveltynx-dialog-list button:focus-visible { background: var(--secondary, rgba(128, 128, 128, 0.2)); }
.sveltynx-dialog button:focus-visible { outline: 2px solid var(--ring, currentColor); outline-offset: 2px; }
.sveltynx-dialog button[data-style=destructive] { color: var(--destructive, #dc2626); }
.sveltynx-dialog button:disabled { opacity: 0.4; background: none; cursor: default; }
.sveltynx-dialog-buttons { display: flex; flex-wrap: wrap; justify-content: end; gap: 8px; margin-top: 24px; }
.sveltynx-dialog-buttons button { min-width: 72px; padding: 10px 16px; text-align: center; }
.sveltynx-dialog .sveltynx-dialog-buttons button:last-child {
	background: var(--primary, CanvasText);
	color: var(--primary-foreground, Canvas);
}
.sveltynx-dialog .sveltynx-dialog-buttons button[data-style=destructive]:last-child {
	background: var(--destructive, #dc2626);
	color: var(--destructive-foreground, #ffffff);
}
.sveltynx-dialog .sveltynx-dialog-buttons button[data-style=cancel]:not(:only-child) {
	background: var(--secondary, rgba(128, 128, 128, 0.2));
	color: var(--secondary-foreground, inherit);
}
.sveltynx-dialog .sveltynx-dialog-buttons button:not(:disabled):hover { filter: brightness(0.92); }
.sveltynx-dialog-sheet { width: min(560px, 100%); margin-bottom: 0; padding: 16px 12px; border-radius: 16px 16px 0 0; }
.sveltynx-dialog-sheet h2, .sveltynx-dialog-sheet p { padding: 0 12px; }
.sveltynx-dialog-list { display: flex; flex-direction: column; }
.sveltynx-dialog-sheet .sveltynx-dialog-list { margin-top: 8px; }
.sveltynx-dialog-list button { display: flex; align-items: center; gap: 12px; min-height: 48px; color: inherit; font-weight: 400; }
`;

/** What closes each thing that is open. */
const open = new Set<() => void>();
let dismissals = 0;
let messages = 0;

/** Gives what `load` loads, or null if `dismiss` was called in the meantime. */
async function loaded<Value>(load: () => Promise<Value>): Promise<Value | null> {
	if (typeof document === "undefined") {
		throw new Error("A dialog needs a browser, and this is the server");
	}
	const before = dismissals;
	const value = await load();
	return before === dismissals ? value : null;
}

function element<Name extends keyof HTMLElementTagNameMap>(
	name: Name,
	props: Partial<HTMLElementTagNameMap[Name]> = {},
	...children: (Node | string)[]
): HTMLElementTagNameMap[Name] {
	const made = Object.assign(document.createElement(name), props);
	made.append(...children);
	return made;
}

interface ShowOptions {
	title?: string | undefined;
	kind?: string;
	needsAnswer?: boolean;
	after?: () => void;
}

/**
 * Shows a `<dialog>` until something calls `close` with an answer. The escape key, a click next to it
 * and the browser's back button answer null, unless it `needsAnswer`.
 */
function show<Answer>(
	build: (close: (answer: Answer | null) => void, dialog: HTMLDialogElement) => Node[],
	{ title, kind, needsAnswer, after }: ShowOptions,
): Promise<Answer | null> {
	if (typeof document === "undefined") {
		return Promise.reject(new Error("A dialog needs a browser, and this is the server"));
	}
	return new Promise((resolve) => {
		if (!document.getElementById("sveltynx-dialogs")) {
			document.head.append(element("style", { id: "sveltynx-dialogs", textContent: STYLE }));
		}
		const dialog = element("dialog", { className: `sveltynx-dialog sveltynx-dialog-${kind}` });
		if (title) dialog.setAttribute("aria-label", title);
		let answer: Answer | null = null;
		dialog.append(
			...build((chosen) => {
				answer = chosen;
				dialog.close();
			}, dialog),
		);
		const leave = () => dialog.close();
		dialog.addEventListener("cancel", (event) => needsAnswer && event.preventDefault());
		dialog.addEventListener("pointerdown", (event) => {
			const { left, right, top, bottom } = dialog.getBoundingClientRect();
			const { clientX: x, clientY: y } = event;
			const isOutside = x < left || x > right || y < top || y > bottom;
			if (event.target === dialog && isOutside && !needsAnswer) leave();
		});
		dialog.addEventListener("close", () => {
			window.removeEventListener("popstate", leave);
			open.delete(leave);
			resolve(answer);
			// The page has the focus and the answer already, while this one goes.
			void Promise.allSettled(dialog.getAnimations().map(({ finished }) => finished)).then(() => {
				after?.();
				dialog.remove();
			});
		});
		window.addEventListener("popstate", leave);
		open.add(leave);
		document.body.append(dialog);
		const button = dialog.querySelector(
			".sveltynx-dialog-buttons button[data-style=default]:not(:last-child)",
		);
		if (
			button &&
			isHardToRead(getComputedStyle(button).color, getComputedStyle(dialog).backgroundColor)
		) {
			dialog.style.setProperty("--sveltynx-dialog-action", "var(--foreground)");
		}
		dialog.showModal();
		dialog.querySelector<HTMLElement>("[data-bits-day][data-selected]")?.focus();
	});
}

const textOf = ({ text, style }: AlertButton) => text ?? (style === "cancel" ? "Cancel" : "OK");

const choices = (buttons: readonly AlertButton[], close: (index: number | null) => void) =>
	buttons.map((button, index) => {
		const made = element("button", { type: "button", textContent: textOf(button) });
		made.dataset.style = button.style ?? "default";
		made.onclick = () => close(button.style === "cancel" ? null : index);
		return made;
	});

const texts = (title?: string, message?: string) => [
	...(title ? [element("h2", { textContent: title })] : []),
	...(message ? [element("p", { textContent: message })] : []),
];

export async function alert(
	title: string,
	message?: string,
	buttons: readonly AlertButton[] = [{}],
): Promise<number | null> {
	if (!buttons.length || buttons.length > 3)
		throw new RangeError("An alert has one to three buttons. Use showActionSheet for more");
	const needsAnswer = buttons.length > 1 && !buttons.some(({ style }) => style === "cancel");
	return show<number>(
		(close, dialog) => {
			dialog.setAttribute("role", "alertdialog");
			const line = element("div", { className: "sveltynx-dialog-buttons" });
			line.append(...choices(buttons, close));
			const lines = texts(title, message);
			// A screen reader says it when the alert opens.
			if (lines[1]) {
				lines[1].id = `sveltynx-message-${++messages}`;
				dialog.setAttribute("aria-describedby", lines[1].id);
			}
			return [...lines, line];
		},
		{ title, needsAnswer },
	);
}

export async function confirm(
	title: string,
	message?: string,
	{ ok, cancel, destructive }: ConfirmOptions = {},
): Promise<boolean> {
	const style = destructive ? "destructive" : "default";
	const buttons: AlertButton[] = [
		{ ...(cancel && { text: cancel }), style: "cancel" },
		{ ...(ok && { text: ok }), style },
	];
	return (await alert(title, message, buttons)) === 1;
}

export async function showActionSheet(
	buttons: readonly AlertButton[],
	{ title, message }: ActionSheetOptions = {},
): Promise<number | null> {
	return show<number>(
		(close) => {
			const list = element("div", { className: "sveltynx-dialog-list" });
			list.append(...choices(buttons, close));
			return [...texts(title, message), list];
		},
		{ title, kind: "sheet" },
	);
}

export async function showMenu(
	at: Event | Element,
	items: readonly MenuItem[],
): Promise<number | null> {
	// An event only knows its element while it is handled, so this is read now.
	const anchor = at instanceof Event ? at.currentTarget : at;
	if (!(anchor instanceof HTMLElement)) {
		throw new TypeError("Call showMenu while the tap is handled, or give it an element");
	}
	const menu = await loaded(() => import("./web/Menu.svelte"));
	if (!menu) return null;
	return new Promise((resolve) => {
		const choose = (index: number | null) => {
			if (!open.delete(leave)) return;
			window.removeEventListener("popstate", leave);
			void unmount(made);
			resolve(index);
		};
		const leave = () => choose(null);
		const made = mount(menu.default, {
			target: document.body,
			props: { anchor, items, choose },
		});
		window.addEventListener("popstate", leave);
		open.add(leave);
	});
}

const TITLES = { date: "Choose a day", time: "Choose a time", datetime: "Choose a day and a time" };

/** The day has a calendar, and the time the browser's own field, which is a phone's own clock. */
async function pick(mode: Mode, options: PickerOptions): Promise<Date | null> {
	const asked = question(mode, options);
	const title = options.title ?? TITLES[mode];
	const calendar = await loaded(async () => ({
		component: mode === "time" ? null : (await import("./web/Calendar.svelte")).default,
	}));
	if (!calendar) return null;
	const { component } = calendar;
	let made: object | undefined;
	let [day = "", time = ""] = mode === "time" ? ["", asked.value] : asked.value.split("T");
	const text = await show<string>(
		(close) => {
			const buttons = element("div", { className: "sveltynx-dialog-buttons" });
			buttons.append(
				...choices([{ style: "cancel" }], () => close(null)),
				element("button", { type: "submit", textContent: "OK" }),
			);
			const form = element("form", {}, ...texts(title));
			if (component) {
				const [minimum, maximum] = [asked.minimum, asked.maximum].map(
					(text) => text?.split("T")[0],
				);
				const choose = (chosen: string) => {
					day = chosen;
				};
				made = mount(component, { target: form, props: { title, day, minimum, maximum, choose } });
			}
			if (mode !== "date") {
				const field = element("input", { type: "time", required: true, value: time });
				field.setAttribute("aria-label", title);
				if (mode === "time" && asked.minimum) field.min = asked.minimum;
				if (mode === "time" && asked.maximum) field.max = asked.maximum;
				field.oninput = () => {
					time = field.value;
				};
				form.append(field);
			}
			form.append(buttons);
			form.onsubmit = (event) => {
				event.preventDefault();
				close([day, time].filter(Boolean).join("T"));
			};
			return [form];
		},
		{ title, after: () => made && void unmount(made) },
	);
	return text === null ? null : answer(asked, text, options.value);
}

export const pickDate = (options: PickerOptions = {}) => pick("date", options);
export const pickTime = (options: TimePickerOptions = {}) => pick("time", options);
export const pickDateTime = (options: TimePickerOptions = {}) => pick("datetime", options);

export function dismiss(): void {
	dismissals++;
	for (const close of [...open]) close();
}
