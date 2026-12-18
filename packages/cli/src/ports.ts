import fs from "node:fs";
import net from "node:net";
import os from "node:os";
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

// A port is taken seconds before its server listens on it. Meanwhile a claim here, with the pid of
// the `sveltynx dev` that took it, keeps other projects off it.
const claims = path.join(os.tmpdir(), "sveltynx-ports");

const isAlive = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

function claim(port: number): boolean {
	const file = path.join(claims, String(port));
	try {
		fs.writeFileSync(file, String(process.pid), { flag: "wx" });
		return true;
	} catch {
		// Taken. It can be taken over only by one project at a time, or two would both see a dead
		// pid, both remove the file and both write their own.
		return locked(() => {
			try {
				const pid = Number(fs.readFileSync(file, "utf8"));
				if (pid === process.pid) return true;
				// Empty: another one is writing it right now, unless that was long ago.
				const fresh = Date.now() - fs.statSync(file).mtimeMs < 5000;
				if (pid ? isAlive(pid) : fresh) return false;
			} catch {
				// Gone in the meantime.
			}
			fs.writeFileSync(file, String(process.pid));
			return true;
		});
	}
}

/** Runs `take` while this process alone holds the claims' lock. */
function locked(take: () => boolean): boolean {
	const lock = path.join(claims, ".lock");
	const until = Date.now() + 10_000;
	for (;;) {
		try {
			fs.mkdirSync(lock);
			break;
		} catch {
			// A lock older than 5 s belongs to a process that died holding it.
			try {
				if (Date.now() - fs.statSync(lock).mtimeMs > 5000)
					fs.rmSync(lock, { recursive: true, force: true });
			} catch {}
			if (Date.now() > until) return false;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
		}
	}
	try {
		return take();
	} finally {
		fs.rmSync(lock, { recursive: true, force: true });
	}
}

async function freePort(port: number): Promise<number> {
	fs.mkdirSync(claims, { recursive: true });
	while (!((await isFree(port)) && claim(port))) port++;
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
