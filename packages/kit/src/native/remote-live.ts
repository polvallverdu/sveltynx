/**
 * `query.live` reads an answer while the server still writes it. The phone's `fetch` gets an answer
 * when it is whole, so such a query would wait for ever.
 */
export function query_live(id: string): () => never {
	const name = id.slice(id.indexOf("/") + 1);
	return () => {
		throw new Error(
			`${name} is a query.live, which does not work on the phone: its fetch gets an answer when it is whole. Use a query and refresh() it, or a WebSocket`,
		);
	};
}
