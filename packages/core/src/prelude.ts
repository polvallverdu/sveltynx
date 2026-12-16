import { addBuiltins } from "./globals/builtins.js";
import { updateGlobalProps } from "./shell.js";

/**
 * Runs first on the main thread. The engine calls these globals, and throws when one is missing.
 */
addBuiltins();

const scope = globalThis as Record<string, unknown>;

scope.queueMicrotask ??= (callback: () => void) => {
	Promise.resolve().then(callback);
};
scope.processData ??= (data: unknown) => data;
scope.updatePage ??= () => {};
scope.updateGlobalProps ??= updateGlobalProps;

/** The engine hands back the listener `__AddEvent` was given, with the event in a list. */
scope.runWorklet = (listener: unknown, params: unknown[] = []) => {
	if (typeof listener === "function") return listener(...params);
	const value = (listener as { value?: unknown } | null)?.value;
	if (typeof value === "function") return value(...params);
};
