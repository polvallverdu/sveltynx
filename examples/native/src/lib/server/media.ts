/** A file with the ranges that players ask for. Without them, iOS takes it for a live stream. */
export function media(file: Uint8Array<ArrayBuffer>, type: string, request: Request): Response {
	const headers = { "content-type": type, "accept-ranges": "bytes" };
	const range = /bytes=(\d+)-(\d*)/.exec(request.headers.get("range") ?? "");
	if (!range) {
		return new Response(file, { headers: { ...headers, "content-length": String(file.length) } });
	}
	const start = Number(range[1]);
	const end = range[2] ? Math.min(Number(range[2]), file.length - 1) : file.length - 1;
	return new Response(file.subarray(start, end + 1), {
		status: 206,
		headers: {
			...headers,
			"content-range": `bytes ${start}-${end}/${file.length}`,
			"content-length": String(end - start + 1),
		},
	});
}
