import { fromBase64, type NativeValue } from "sveltynx/module";

/** What a parameter can be. A boolean is stored as 1 or 0. */
export type SQLiteBindValue = string | number | null | boolean | Uint8Array | ArrayBuffer;
/** The values of `?`, in order, or of `$name`, `:name` and `@name`, by the name with its sign. */
export type SQLiteBindParams = Record<string, SQLiteBindValue> | SQLiteBindValue[];
export type SQLiteVariadicBindParams = SQLiteBindValue[];

export interface SQLiteRunResult {
	/** The id of the last row that the database added. */
	lastInsertRowId: number;
	/** How many rows the last change touched. */
	changes: number;
}

/** What a statement gives. It comes as one JSON text, as the bridge is slow with many small values. */
export interface Rows extends SQLiteRunResult {
	rows: unknown[];
	names: string[];
}

/** The row and the column of each value that is in base64. */
type Places = (number | string)[];

export function readRows(text: string): Rows {
	const result = JSON.parse(text) as Rows & { blobs: Places; texts?: Places };
	const rows = result.rows as Record<number | string, unknown>[];
	const change = (places: Places, read: (bytes: Uint8Array) => unknown) => {
		for (let at = 0; at < places.length; at += 2) {
			const row = rows[places[at] as number] as Record<number | string, unknown>;
			const column = places[at + 1] as number | string;
			row[column] = read(fromBase64(row[column] as string));
		}
	};
	change(result.blobs, (bytes) => bytes);
	// The phone's `JSON.parse` ends a text at a zero, so those come as bytes.
	if (result.texts)
		change(result.texts, (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes));
	return result;
}

/** One list, one object, or the values themselves. */
export function bindParams(params: unknown[]): NativeValue {
	const first = params[0];
	const isObject = typeof first === "object" && first !== null;
	const isBytes = first instanceof ArrayBuffer || ArrayBuffer.isView(first);
	return (params.length === 1 && isObject && !isBytes ? first : params) as NativeValue;
}
