import { type NativeModule, nativeModule } from "sveltynx/module";

/** The calls of `SQLiteModule.kt` and `SQLiteModule.swift`. `web.ts` has the same for browsers. */
export const native: Pick<NativeModule, "call" | "callAsync" | "on"> = nativeModule("SQLite");

export const isWeb: boolean = false;

/** Where databases are, unless `openDatabaseAsync` gets a folder. */
export const defaultDatabaseDirectory: string | null = nativeModule("SQLite").isAvailable
	? native.call<string>("directory")
	: null;

/** What `configureWeb` takes. */
export interface SQLiteWebOptions {
	/** The address of another build of SQLite in WebAssembly. */
	wasmURL?: string;
}

/** Says how SQLite runs in a browser. On a phone there is nothing to say. */
export function configureWeb(_options: SQLiteWebOptions): void {}
