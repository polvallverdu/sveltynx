import { ResponseError, type ResponseErrorConfig, TokenError } from "./errors.js";

/** Asks the login server, which answers with JSON. Errors never say what was sent, as that is secret. */
export async function ask<Answer>(url: string, init: RequestInit): Promise<Answer> {
	const response = await fetch(url, {
		...init,
		headers: { accept: "application/json", ...(init.headers as Record<string, string>) },
	});
	const text = await response.text();
	let answer: unknown;
	try {
		answer = text ? JSON.parse(text) : undefined;
	} catch {
		// A page that says what is wrong, or the empty answer to `revokeAsync`.
	}
	const isError = typeof (answer as ResponseErrorConfig | undefined)?.error === "string";
	if (isError && init.method === "POST") throw new TokenError(answer as ResponseErrorConfig);
	if (isError) throw new ResponseError(answer as ResponseErrorConfig);
	if (!response.ok) {
		throw new ResponseError({
			error: `http_${response.status}`,
			error_description: `${new URL(url).origin} answered with the status ${response.status}`,
		});
	}
	return answer as Answer;
}
