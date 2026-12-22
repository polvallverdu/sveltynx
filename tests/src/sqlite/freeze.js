import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Chrome without Playwright, which keeps every tab in front: only one behind another freezes. It
 * gives `openTab`, and a tab has `evaluate`, `show`, `goTo` and `setState`, with `frozen` or `active`.
 */
export async function openPlainChrome() {
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-profile-"));
	const chrome = spawn(
		process.env.CHROME_PATH ?? "google-chrome-stable",
		["--headless=new", "--remote-debugging-port=0", "--no-first-run", `--user-data-dir=${profile}`],
		{ stdio: ["ignore", "ignore", "pipe"] },
	);
	const url = await new Promise((resolve, reject) => {
		let text = "";
		chrome.stderr.on("data", (part) => {
			text += part;
			const [found] = text.match(/ws:\/\/\S+/) ?? [];
			if (found) resolve(found);
		});
		chrome.once("exit", () => reject(new Error(`Chrome did not start: ${text}`)));
		chrome.once("error", reject);
	});
	const socket = new WebSocket(url);
	await new Promise((resolve) => {
		socket.onopen = resolve;
	});
	const waiting = new Map();
	let nextId = 1;
	socket.onmessage = ({ data }) => {
		const { id, result, error } = JSON.parse(data);
		if (error) waiting.get(id)?.reject(new Error(error.message));
		else waiting.get(id)?.resolve(result);
	};
	const send = (method, params, sessionId) =>
		new Promise((resolve, reject) => {
			waiting.set(nextId, { resolve, reject });
			socket.send(JSON.stringify({ id: nextId++, method, params, sessionId }));
		});
	return {
		async openTab(address) {
			const { targetId } = await send("Target.createTarget", { url: address });
			const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
			const load = async () => {
				while (!(await tab.evaluate(() => window.isLoaded === true).catch(() => false))) {
					await new Promise((resolve) => setTimeout(resolve, 20));
				}
			};
			const tab = {
				async evaluate(body, value) {
					const { result, exceptionDetails } = await send(
						"Runtime.evaluate",
						{
							expression: `(${body})(${JSON.stringify(value) ?? ""})`,
							awaitPromise: true,
							returnByValue: true,
						},
						sessionId,
					);
					if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
					return result.value;
				},
				show: () => send("Target.activateTarget", { targetId }),
				/** To an address, or back with `null`. */
				async goTo(to) {
					await tab.evaluate((to) => {
						if (to) location.href = to;
						else history.back();
					}, to);
					await new Promise((resolve) => setTimeout(resolve, 500));
					await load();
				},
				setState: (state) => send("Page.setWebLifecycleState", { state }, sessionId),
			};
			await load();
			return tab;
		},
		async close() {
			const exited = new Promise((resolve) => chrome.once("exit", resolve));
			chrome.kill();
			await exited;
			fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
		},
	};
}
