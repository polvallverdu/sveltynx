/**
 * The accounts, and who is signed in. They are in one JSON file, which is enough for one server and
 * some hundred people. For more, put a database behind these functions: nothing else reads the file.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { redirect } from "@sveltejs/kit";

export interface User {
	name: string;
}

interface Account extends User {
	salt: string;
	/** Of the password, which is not kept. */
	hash: string;
}

interface Session {
	/** Of the text in the cookie, so that the file alone lets nobody in. */
	hash: string;
	user: string;
	ends: number;
}

const FILE = path.resolve(".data/accounts.json");
/** How long a phone or a browser stays signed in, in seconds. */
export const SESSION_AGE = 60 * 60 * 24 * 90;

const data: { accounts: Account[]; sessions: Session[] } = fs.existsSync(FILE)
	? JSON.parse(fs.readFileSync(FILE, "utf8"))
	: { accounts: [], sessions: [] };

function save() {
	fs.mkdirSync(path.dirname(FILE), { recursive: true });
	fs.writeFileSync(`${FILE}.new`, JSON.stringify(data), { mode: 0o600 });
	fs.renameSync(`${FILE}.new`, FILE);
}

const slowHash = promisify<string, string, number, Buffer>(scrypt);
const quickHash = (text: string) => createHash("sha256").update(text).digest("hex");

const find = (name: string) =>
	data.accounts.find((account) => account.name.toLowerCase() === name.toLowerCase());

/** Makes an account. False if somebody has that name. */
export async function createAccount(name: string, password: string): Promise<boolean> {
	const salt = randomBytes(16).toString("hex");
	const hash = (await slowHash(password, salt, 32)).toString("hex");
	if (find(name)) return false;
	data.accounts.push({ name, salt, hash });
	save();
	return true;
}

/** The user with this name and password, if both are right. */
export async function checkPassword(name: string, password: string): Promise<User | null> {
	const account = find(name);
	// A name that nobody has takes as long as a wrong password, so that the time tells nothing.
	const given = await slowHash(password, account?.salt ?? "", 32);
	if (!account || !timingSafeEqual(given, Buffer.from(account.hash, "hex"))) return null;
	return { name: account.name };
}

/** Signs a user in. The answer is what goes in the cookie. */
export function startSession(user: User): string {
	const token = randomBytes(32).toString("hex");
	const now = Date.now();
	data.sessions = data.sessions.filter(({ ends }) => ends > now);
	data.sessions.push({ hash: quickHash(token), user: user.name, ends: now + SESSION_AGE * 1000 });
	save();
	return token;
}

export function endSession(token: string) {
	const hash = quickHash(token);
	data.sessions = data.sessions.filter((session) => session.hash !== hash);
	save();
}

export function userOf(token: string | undefined): User | null {
	if (!token) return null;
	const hash = quickHash(token);
	const session = data.sessions.find((session) => session.hash === hash);
	return session && session.ends > Date.now() ? { name: session.user } : null;
}

/** Who is signed in. Anyone else goes to the login. Every page that needs a user asks this first. */
export function userIn(locals: App.Locals): User {
	if (!locals.user) redirect(303, "/login");
	return locals.user;
}
