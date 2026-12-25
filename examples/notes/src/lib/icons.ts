/** Lines on a 24 by 24 grid, for `<Icon path={...} />`. Most are of Lucide, https://lucide.dev. */
export const search = ["M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14", "M21 21l-5-5"];
export const settings = ["M4 8h10", "M18 8h2", "M16 6v4", "M4 16h2", "M10 16h10", "M8 14v4"];
export const pin = ["M12 17v5", "M8 3h8", "M9 3v7l-3 4v3h12v-3l-3-4v-7"];
export const trash = ["M4 7h16", "M9 7v-3h6v3", "M6 7l1 14h10l1-14", "M10 11v6", "M14 11v6"];
export const share = ["M12 15V3", "M8 7l4-4l4 4", "M5 12v8h14v-8"];
/** Rings so small that they are full. */
const dot = (x: number) => `M${x} 11.5a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1`;
export const more = [dot(5), dot(12), dot(19)];
export const back = ["M4 9h11a5 5 0 0 1 0 10h-4", "M8 5L4 9l4 4"];
export const notes = ["M6 3h12v18H6z", "M10 8h4", "M10 12h4"];
export const archive = ["M3 4h18v5H3z", "M5 9v11h14V9", "M10 13h4"];
export const unarchive = ["M3 14v6h18v-6", "M12 16V4", "M8 8l4-4l4 4"];
export const tag = ["M3 3h9l9 9l-9 9l-9-9z", "M8 7.5a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1"];
export const check = ["M4 4h16v16H4z", "M8 12l3 3l5-6"];
export const photo = [
	"M3 5h18v14H3z",
	"M3 16l5-5l5 5l3-3l5 5",
	"M15.5 8.5a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1",
];
