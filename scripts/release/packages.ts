import path from "node:path";
import { Glob } from "bun";

export const ROOT = path.resolve(import.meta.dir, "../..");

export interface Manifest {
	name: string;
	version: string;
	private?: boolean;
	license?: string;
	repository?: unknown;
	homepage?: string;
}

/** Every package that goes to npm, `sveltynx` first, since the others depend on it. */
export async function publishablePackages(): Promise<{ folder: string; manifest: Manifest }[]> {
	const packages: { folder: string; manifest: Manifest }[] = [];
	for await (const file of new Glob("{packages,modules}/*/package.json").scan(ROOT)) {
		const manifest: Manifest = await Bun.file(path.join(ROOT, file)).json();
		if (!manifest.private) packages.push({ folder: path.join(ROOT, path.dirname(file)), manifest });
	}
	return packages.sort(
		(a, b) =>
			a.manifest.name.length - b.manifest.name.length ||
			a.manifest.name.localeCompare(b.manifest.name),
	);
}
