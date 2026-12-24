/** What `create-sveltynx` can put in an app. The folders with the same names have the files. */

/** Every piece that can be added, in the order in which it asks and in which their files are written. */
export const PIECES = {
	tailwind: { label: "Tailwind", hint: "without it: plain CSS and <style>" },
	"sign-in": { label: "Sign-in", hint: "names, passwords and sessions, on your own server" },
	sqlite: { label: "Database on the phone", hint: "SQLite, with a page of notes" },
	map: { label: "Map", hint: "MapLibre on Android and the web, Apple's on iPhone. No key" },
	notifications: { label: "Notifications", hint: "from the app, and a tap opens a page" },
	pwa: { label: "Offline website (PWA)", hint: "installs from the browser, opens offline" },
	github: { label: "GitHub Actions", hint: "checks each change, builds the website and Android" },
};

export const TEMPLATES = {
	tabs: { label: "Starter", hint: "two tabs, a few screens and data from the server" },
	minimal: { label: "Minimal", hint: "one screen" },
};

/** How each package manager says what the texts say with Bun. */
export const MANAGERS = {
	bun: { exec: "bunx", add: "bun add", clean: "bun install --frozen-lockfile" },
	npm: { exec: "npx", add: "npm install", clean: "npm ci" },
	pnpm: { exec: "pnpm exec", add: "pnpm add", clean: "pnpm install --frozen-lockfile" },
	yarn: { exec: "yarn", add: "yarn add", clean: "yarn install --frozen-lockfile" },
};
