/**
 * The standard globals the main thread's engine lacks, and the file each is in. The build adds a
 * file only when the app, or a package it uses, mentions the name.
 */
export const GLOBALS: Readonly<Record<string, string>> = {
	URL: "url",
	URLSearchParams: "url",
	fetch: "fetch",
	Headers: "fetch",
	Request: "fetch",
	Response: "fetch",
	AbortController: "abort",
	AbortSignal: "abort",
	FormData: "form-data",
	TextEncoder: "text",
	TextDecoder: "text",
	atob: "base64",
	btoa: "base64",
	structuredClone: "structured-clone",
	localStorage: "local-storage",
};
