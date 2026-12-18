const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { test } = require("node:test");
const { createFetch } = require("../http.cjs");

test("desktop fetch follows same-origin redirects with cookies scoped to that session", async (t) => {
	const server = createServer((request, response) => {
		if (request.url === "/start") {
			response
				.writeHead(303, {
					location: "/finish",
					"set-cookie": "sample=fixture; Path=/; HttpOnly",
				})
				.end();
			return;
		}
		response.end(
			JSON.stringify({
				method: request.method,
				recorded: request.headers.cookie === "sample=fixture",
			}),
		);
	});
	server.listen(0, "127.0.0.1");
	t.after(() => server.close());
	await once(server, "listening");
	const origin = `http://127.0.0.1:${server.address().port}`;
	const request = createFetch(origin);
	const reply = await request({ url: `${origin}/start`, method: "POST", body: "sample" });
	assert.equal(reply.url, `${origin}/finish`);
	assert.deepEqual(JSON.parse(Buffer.from(reply.body.base64, "base64").toString()), {
		method: "GET",
		recorded: true,
	});
	assert.equal(
		reply.headers.some(([name]) => name === "set-cookie"),
		false,
	);
	const isolated = await createFetch(origin)({ url: `${origin}/finish`, method: "GET" });
	assert.equal(JSON.parse(Buffer.from(isolated.body.base64, "base64").toString()).recorded, false);
	await assert.rejects(
		request({ url: "https://example.invalid/", method: "GET" }),
		/configured HTTP server/,
	);
});
