/**
 * Sends `longpress` when a finger or a mouse stays on what listens to it, which `to-web.ts` and
 * `webProps` mark. As in Lynx, no tap follows then, and without a listener the tap comes as ever.
 * The server never runs this, as with `keyboard.ts`.
 */
const TIME = 500;
/** How far a finger may move and still be at rest. */
const REST = 10;

/** What went down, for as long as it can become a long press. */
let press: PointerEvent | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Whether what went down last had its long press, so that letting go is no tap. */
let isHeld = false;
let isTouch = false;

function cancel() {
	clearTimeout(timer);
	press = undefined;
}

function send() {
	const from = press;
	cancel();
	if (!from) return;
	isHeld = true;
	// It has the place of the finger, for a menu that opens there, and bubbles as the other one does.
	from.target?.dispatchEvent(new PointerEvent("longpress", from));
}

document.addEventListener(
	"pointerdown",
	(event) => {
		cancel();
		// With a second finger it is something else, such as a pinch.
		if (!event.isPrimary) return;
		isHeld = false;
		isTouch = event.pointerType !== "mouse";
		if (event.button !== 0 || !(event.target as Element).closest("[data-sveltynx-hold]")) return;
		press = event;
		timer = setTimeout(send, TIME);
	},
	true,
);
document.addEventListener(
	"pointermove",
	({ clientX, clientY }) => {
		if (press && Math.hypot(clientX - press.clientX, clientY - press.clientY) > REST) cancel();
	},
	true,
);
document.addEventListener("pointerup", cancel, true);
document.addEventListener("pointercancel", cancel, true);
document.addEventListener(
	"scroll",
	({ target }) => {
		if (press && (target as Node).contains(press.target as Node)) cancel();
	},
	true,
);
document.addEventListener(
	"contextmenu",
	(event) => {
		// A mouse has a button for the menu, or a key that goes with the first one on a Mac.
		if (!isTouch) return cancel();
		// A finger opens it by staying, which is the long press. A field keeps it, to paste.
		send();
		if (isHeld && !(event.target as Element).matches("input, textarea")) event.preventDefault();
	},
	true,
);
document.addEventListener(
	"dragstart",
	(event) => {
		// A finger that stays on a link or a picture would take it along.
		if (isTouch && (press || isHeld)) event.preventDefault();
	},
	true,
);
window.addEventListener(
	"click",
	(event) => {
		// A click of a key, or of `click()`, has a `detail` of 0.
		if (!isHeld || event.detail === 0) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	},
	true,
);
