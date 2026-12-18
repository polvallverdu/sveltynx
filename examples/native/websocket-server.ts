/**
 * What the pages /fetch, /websocket and /reload talk to: `bun websocket-server.ts`. They call it
 * localhost, which an Android phone or emulator only reaches after `adb reverse tcp:8787 tcp:8787`.
 */
interface Data {
	path: string;
	cookie: string | null;
	origin: string | null;
	header: string | null;
}
/** How each socket ended, for `/closed`. */
const closed: string[] = [];

const server = Bun.serve<Data>({
	port: 8787,
	hostname: "0.0.0.0",
	fetch(request, server) {
		const { pathname: path, search } = new URL(request.url);
		if (path === "/cookie") {
			return new Response("ok", { headers: { "set-cookie": "login=from-fetch; Path=/" } });
		}
		if (path === "/headers") return Response.json(Object.fromEntries(request.headers));
		if (path === "/closed") return Response.json(closed);
		if (path === "/forbidden") return new Response("no", { status: 403 });
		const headers = new Headers();
		if (path === "/protocol") headers.set("sec-websocket-protocol", "two");
		if (path === "/who") headers.append("set-cookie", "seen=by-socket; Path=/");
		const data: Data = {
			path: path + search,
			cookie: request.headers.get("cookie"),
			origin: request.headers.get("origin"),
			header: request.headers.get("x-test"),
		};
		if (server.upgrade(request, { headers, data })) return undefined;
		return new Response("This is for a WebSocket", { status: 426 });
	},
	websocket: {
		maxPayloadLength: 32 * 1024 * 1024,
		open(socket) {
			const { path, ...data } = socket.data;
			if (path === "/who") socket.send(JSON.stringify(data));
			if (path === "/many") for (let at = 0; at < 1000; at++) socket.send(String(at));
			if (path === "/last-words") {
				socket.send("last words");
				socket.close(4001, "bye");
			}
		},
		message(socket, message) {
			if (typeof message === "string" && message.startsWith("close ")) {
				const [, code, reason] = message.split(" ");
				socket.close(Number(code), reason);
			} else if (message === "drop") socket.terminate();
			else socket.send(message);
		},
		close(socket, code, reason) {
			closed.push(`${socket.data.path} ${code} ${reason}`.trim());
		},
	},
});
console.log(`Listening on ${server.url}`);
