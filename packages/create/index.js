#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import path from "node:path";
import { parseArgs } from "node:util";
import { idOf, isFree, isId, makeApp, nameOf } from "./make.js";
import { MANAGERS, PIECES, TEMPLATES } from "./pieces.js";

const pieces = Object.keys(PIECES);
const added = pieces.filter((piece) => piece !== "tailwind");
const managers = Object.keys(MANAGERS);
const line = (flag, text) => `  ${flag.padEnd(22)}${text}`;

const HELP = `bun create sveltynx [folder] [options]

It asks for what the options do not say. With --yes, or without a terminal, it asks nothing.

${line("--name <name>", "What the app is called. The folder's name, unless you say otherwise")}
${line("--id <id>", "Its id in the stores, such as com.example.app. It cannot change after a release")}
${line("--template <template>", "How it starts: tabs, unless you say otherwise, or minimal")}
${Object.entries(TEMPLATES)
	.map(([name, { hint }]) => line("", `${name}: ${hint}`))
	.join("\n")}

Pieces to add:

${added.map((piece) => line(`--${piece}`, `${PIECES[piece].label}: ${PIECES[piece].hint}`)).join("\n")}
${line("--no-tailwind", "Plain CSS and <style>. Tailwind is there unless you say so")}

${line("--install <manager>", `Installs the packages too, with ${managers.join(", ")}`)}
${line("--no-install", "Does not, and does not ask")}
${line("-y, --yes", "Asks nothing: the starter with Tailwind, and what the options say")}
${line("-h, --help", "Prints this")}
`;

function fail(message) {
	console.error(`\n${message}\n`);
	process.exit(1);
}

function readArguments() {
	const flag = { type: "boolean" };
	try {
		return parseArgs({
			allowPositionals: true,
			options: {
				name: { type: "string" },
				id: { type: "string" },
				template: { type: "string" },
				...Object.fromEntries(pieces.map((piece) => [piece, flag])),
				"no-tailwind": flag,
				install: { type: "string" },
				"no-install": flag,
				yes: { type: "boolean", short: "y" },
				help: { type: "boolean", short: "h" },
			},
		});
	} catch (error) {
		// Node's own words, without its advice about "--".
		const [message] = error.message.split(/\. (?=To specify|Did you)/);
		return fail(`${message}\nSee what there is with: bun create sveltynx --help`);
	}
}

const { values, positionals } = readArguments();
if (values.help) {
	console.log(HELP);
	process.exit();
}

// What cannot be right is said before anything is asked.
if (positionals.length > 1)
	fail(`Name one folder, not ${positionals.length}: ${positionals.join(" ")}`);
if (values.template !== undefined && !Object.hasOwn(TEMPLATES, values.template))
	fail(
		`There is no template "${values.template}". There are: ${Object.keys(TEMPLATES).join(", ")}`,
	);
if (values.install !== undefined && !managers.includes(values.install))
	fail(`"${values.install}" cannot install the packages. Choose one: ${managers.join(", ")}`);
if (values.tailwind && values["no-tailwind"]) fail("Choose --tailwind or --no-tailwind, not both");
if (values.install && values["no-install"]) fail("Choose --install or --no-install, not both");
const notAnId = (id) => `"${id}" is not an app id. Use one like com.example.app`;
if (values.id !== undefined && !isId(values.id)) fail(notAnId(values.id));
const notFree = (folder) => `${path.resolve(folder)} has files in it already`;
if (positionals[0] && !isFree(path.resolve(positionals[0]))) fail(notFree(positionals[0]));

const asks = !values.yes && !process.env.CI && process.stdin.isTTY && process.stdout.isTTY;
if (!asks && !positionals[0]) {
	console.error(HELP);
	fail("Name a folder, such as: bun create sveltynx my-app --yes");
}

/** Who ran this: `bun create`, `npm create` and so on. */
const runner = /^(bun|pnpm|yarn|npm)\//.exec(process.env.npm_config_user_agent ?? "")?.[1] ?? "bun";
const chosenPieces = pieces.filter((piece) => values[piece]);
const hasPieces = chosenPieces.length > 0 || values["no-tailwind"];
const withTailwind = (list) =>
	values["no-tailwind"] ? list : ["tailwind", ...list.filter((piece) => piece !== "tailwind")];

/** What the options say, and for the rest what is usual. */
let folder = positionals[0];
let name = values.name?.trim() || undefined;
let { id, template, install } = values;
let chosen = hasPieces ? withTailwind(chosenPieces) : undefined;

let prompts;
if (asks) {
	// Only here, so that a script starts without it.
	prompts = await import("@clack/prompts");
	const { intro, text, select, multiselect, isCancel, cancel } = prompts;
	const answer = async (question) => {
		const value = await question;
		if (!isCancel(value)) return value;
		cancel("Nothing was made.");
		process.exit(1);
	};
	const options = (all) => Object.entries(all).map(([value, about]) => ({ value, ...about }));

	intro("Sveltynx: one app for Android, iOS and the web");
	folder ??= await answer(
		text({
			message: "Where should the app go?",
			placeholder: "my-app",
			defaultValue: "my-app",
			validate: (value) =>
				isFree(path.resolve(value || "my-app")) ? undefined : notFree(value || "my-app"),
		}),
	);
	name ??= (
		await answer(
			text({ message: "What is it called?", initialValue: nameOf(path.resolve(folder)) }),
		)
	).trim();
	id ??= await answer(
		text({
			message: "What is its id in the stores? It cannot change after a release",
			initialValue: idOf(path.resolve(folder)),
			validate: (value = "") => (isId(value) ? undefined : notAnId(value)),
		}),
	);
	template ??= await answer(
		select({ message: "How do you want to start?", options: options(TEMPLATES) }),
	);
	chosen ??= await answer(
		multiselect({
			message: "What do you want to add? (arrow keys and the space bar)",
			options: options(PIECES),
			initialValues: ["tailwind"],
			required: false,
		}),
	);
	if (!install && !values["no-install"]) {
		const which = await answer(
			select({
				message: "Install the packages now?",
				options: [
					...[runner, ...managers.filter((one) => one !== runner)].map((value) => ({
						value,
						label: `With ${value}`,
					})),
					{ value: "", label: "No" },
				],
			}),
		);
		install = which || undefined;
	}
}

const target = path.resolve(folder);
name ||= nameOf(target) || "App";
id ??= idOf(target);
template ??= "tabs";
chosen ??= ["tailwind"];
const manager = install ?? runner;
makeApp(target, { name, id, template, pieces: chosen, manager });

/** A word of a command, as a shell takes it. */
const shell = (word) => (/^[\w./:@-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`);
const again = [
	`${manager} create sveltynx`,
	shell(folder),
	// npm keeps options for itself, unless told where its own end.
	...(manager === "npm" ? ["--"] : []),
	...(name === nameOf(target) ? [] : [`--name ${shell(name)}`]),
	...(id === idOf(target) ? [] : [`--id ${id}`]),
	`--template ${template}`,
	...(chosen.includes("tailwind") ? [] : ["--no-tailwind"]),
	...pieces
		.filter((piece) => piece !== "tailwind" && chosen.includes(piece))
		.map((piece) => `--${piece}`),
	...(install ? [`--install ${install}`] : []),
	"--yes",
].join(" ");

let isInstalled = false;
if (install) {
	if (prompts) prompts.log.step(`Installing with ${install}`);
	const { status } = spawnSync(install, ["install"], {
		cwd: target,
		stdio: "inherit",
		// Windows has these as .cmd files.
		shell: process.platform === "win32",
	});
	isInstalled = status === 0;
}

const steps = [
	`cd ${shell(path.relative(process.cwd(), target) || ".")}`,
	...(isInstalled ? [] : [`${manager} install`]),
	`${manager} run dev        the website, and the phone's bundle`,
	`${manager} run android    the app, on your phone or emulator`,
	`${manager} run ios        the app, in the iOS Simulator. It needs a Mac`,
];
if (prompts) {
	prompts.log.success(`${name} is ready`);
	prompts.log.message(`The same again, without questions:\n${again}`);
	prompts.note(steps.join("\n"), "Next");
	prompts.outro("Docs: https://sveltynx.polv.dev");
} else {
	console.log(`\n${name} is ready. Next:\n\n  ${steps.join("\n  ")}\n`);
}
if (install && !isInstalled) fail(`"${install} install" failed. The app is there: run it again`);
