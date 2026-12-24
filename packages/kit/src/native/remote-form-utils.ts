/** SvelteKit's functions for the data of remote forms, with the phone's way of sending files. */

import { FormData, isFile } from "sveltynx/globals/form-data";
import { convert_formdata as convert, serialize_binary_form as serialize } from "#kit/form-utils";

export * from "#kit/form-utils";

type Data = Record<string, unknown>;
interface Meta {
	remote_refreshes?: string[];
	validate_only?: boolean;
}

/** The fields that the data of a form came from. */
const sources = new WeakMap<Data, { id: string; fields: FormData }>();

export function convert_formdata(id: string, fields: FormData): Data {
	const data = convert(id, fields);
	sources.set(data, { id, fields });
	return data;
}

/**
 * SvelteKit sends a form as bytes, with its files after them. A file stays on the phone's disk until
 * native code sends it, so a form with one goes the way a browser sends it without JavaScript, which
 * the server takes as well.
 */
export function serialize_binary_form(data: Data, meta: Meta): { blob: unknown } {
	const source = sources.get(data);
	if (!source || ![...source.fields.values()].some(isFile)) return serialize(data, meta);
	// Only the names, types and sizes go along, which is what a schema looks at.
	if (meta.validate_only) return serialize(described(data) as Data, meta);
	if (meta.remote_refreshes?.length) {
		throw new Error(
			"A form with files cannot ask for .updates(...) on the phone. Call refresh() on the queries after submit(), or in the form's function on the server",
		);
	}
	const fields = new FormData();
	for (const [name, value] of source.fields) fields.append(name, value);
	// The key of `form.for(key)`, which SvelteKit puts in the data.
	const { id } = data;
	const isKeyed = ![...fields.keys()].some((name) => /^(?:[nbi]:)?id\//.test(name));
	if (isKeyed && id !== undefined) {
		const type = { number: "n:", boolean: "b:" }[typeof id as string] ?? "";
		fields.append(`${type}id/${source.id}`, typeof id === "boolean" ? (id ? "on" : "off") : id);
	}
	return { blob: fields };
}

interface FileFacts {
	name?: string;
	type?: string;
	size?: number;
	fileSize?: number;
	lastModified?: number;
}

/** The data with files that have no bytes. */
function described(value: unknown): unknown {
	if (isFile(value)) {
		const { name, type, size, fileSize, lastModified } = value as FileFacts;
		const facts = { name: name ?? "", type: type ?? "", lastModified: lastModified ?? 0 };
		return { uri: value.uri, ...facts, size: size ?? fileSize ?? 0, length: 0 };
	}
	if (Array.isArray(value)) return value.map(described);
	if (value === null || typeof value !== "object") return value;
	return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, described(item)]));
}
