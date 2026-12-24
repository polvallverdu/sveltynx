import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

interface Variable {
	public?: boolean;
	schema?: {
		"~standard": {
			validate(value: unknown): { value?: unknown; issues?: { message: string }[] };
		};
	};
}

/**
 * Runs `src/env.ts`. SvelteKit lets it ask `$app/env` whether the app is being built, as a value that
 * only the server has may be missing then. Nobody but SvelteKit knows that module, so this one stands
 * in for it.
 */
async function run(
	file: string,
	isDev: boolean,
): Promise<{ variables?: Record<string, Variable> }> {
	const code = `export const building = true, browser = false, dev = ${isDev}, version = "";`;
	const url = `data:text/javascript,${encodeURIComponent(code)}`;
	const hooks = module.registerHooks?.({
		resolve: (name, context, next) =>
			name === "$app/env" ? { url, shortCircuit: true } : next(name, context),
	});
	try {
		return await import(pathToFileURL(file).href);
	} finally {
		hooks?.deregister();
	}
}

/**
 * The code of `$app/env/public`: the public variables of SvelteKit's `src/env.ts`. An installed app
 * has no environment to read, so each gets the value it has while building.
 */
export async function writePublicEnv(source: string, isDev = false): Promise<string> {
	const file = ["env.ts", "env.js"].map((name) => path.join(source, name)).find(fs.existsSync);
	if (!file) return "export {};\n";
	const { variables = {} } = await run(file, isDev);
	let code = "";
	for (const [name, { public: isPublic, schema }] of Object.entries(variables)) {
		if (!isPublic) continue;
		const result = schema?.["~standard"].validate(process.env[name]) ?? {
			value: process.env[name],
		};
		if (result.issues) {
			throw new Error(
				`${name} in ${file}: ${result.issues.map(({ message }) => message).join(", ")}`,
			);
		}
		code += `export const ${name} = ${JSON.stringify(result.value)};\n`;
	}
	return code || "export {};\n";
}
