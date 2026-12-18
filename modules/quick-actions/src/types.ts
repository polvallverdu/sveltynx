/** iOS's own pictures, which `icon` can name. */
export type AppleBuiltInIcons =
	| "compose"
	| "play"
	| "pause"
	| "add"
	| "location"
	| "search"
	| "share"
	| "prohibit"
	| "contact"
	| "home"
	| "markLocation"
	| "favorite"
	| "love"
	| "cloud"
	| "invitation"
	| "confirmation"
	| "mail"
	| "message"
	| "date"
	| "time"
	| "capturePhoto"
	| "captureVideo"
	| "task"
	| "taskCompleted"
	| "alarm"
	| "bookmark"
	| "shuffle"
	| "audio"
	| "update";

export type Action = {
	id: string;
	title: string;
	/**
	 * A picture of `quickActions.icons` in `sveltynx.config.js`, by its name, or one of the app's
	 * own: `asset:name` is the same. On iOS also one of its own pictures, as `"search"`, or an SF
	 * Symbol, as `"symbol:magnifyingglass"`.
	 */
	icon?: AppleBuiltInIcons | `symbol:${string}` | `asset:${string}` | (string & {}) | null;
	/** Only iOS shows it. */
	subtitle?: string | null;
	/** What the app gets with the action. With `href`, the app can open that page. */
	params?: Record<string, number | string | boolean | null | undefined> | null;
};
