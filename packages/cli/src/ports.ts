import fs from "node:fs";
import net from "node:net";
import path from "node:path";

/**
 * Where the app on the phone looks for the website and for its bundle. `adb reverse` leads these to
 * whatever ports are free on the computer, so several projects can run at once.
 */
export const PHONE_PORTS = { web: 5173, native: 8090 };
export type Ports = typeof PHONE_PORTS;

const isFree = (port: number) =>
	new Promise<boolean>((resolve) => {
		const socket = net.connect(port, "localhost");
		socket.on("connect", () => {
			socket.destroy();
			resolve(false);
		});
		socket.on("error", () => resolve(true));
	});

async function freePort(port: number): Promise<number> {
	while (!(await isFree(port))) port++;
	return port;
}

const fileOf = (root: string) => path.join(root, ".sveltynx", "dev.json");

/** The ports of this project's `sveltynx dev`, if it is running. */
export function runningPorts(root: string): Ports | undefined {
	try {
		const { pid, ports } = JSON.parse(fs.readFileSync(fileOf(root), "utf8"));
		process.kill(pid, 0);
		return ports;
	} catch {
		return undefined;
	}
}

export async function takePorts(root: string): Promise<Ports> {
	const ports = {
		web: await freePort(PHONE_PORTS.web),
		native: await freePort(PHONE_PORTS.native),
	};
	fs.mkdirSync(path.dirname(fileOf(root)), { recursive: true });
	fs.writeFileSync(fileOf(root), JSON.stringify({ pid: process.pid, ports }));
	return ports;
}
