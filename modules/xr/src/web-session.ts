import { Sessions } from "./session.js";

export type WebWhat = { video: unknown } | { image: string };

class WebSessions extends Sessions<WebWhat> {
	isSupported = false;
}

export const webSessions = new WebSessions({
	open: async () => {
		throw new Error("Not yet in the browser");
	},
	update: () => {},
	close: () => {},
});
