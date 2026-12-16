import fs from "node:fs";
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
 * The code of `$app/env/public`: the public variables of SvelteKit's `src/env.ts`. An installed app
 * has no environment to read, so each gets the value it has while building.
 */
export async function writePublicEnv(source: string): Promise<string> {
	const file = ["env.ts", "env.js"].map((name) => path.join(source, name)).find(fs.existsSync);
	if (!file) return "export {};\n";
	const { variables = {} } = (await import(pathToFileURL(file).href)) as {
		variables?: Record<string, Variable>;
	};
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
