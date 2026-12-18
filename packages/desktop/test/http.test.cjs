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
	await assert.rejects(request({ url: "file:///fixture", method: "GET" }), /HTTP or HTTPS URL/);
});

test("desktop fetch does not transfer app cookies or authorization across a redirect", async (t) => {
	async function listen(handler) {
		const server = createServer(handler);
		server.listen(0, "127.0.0.1");
		t.after(() => server.close());
		await once(server, "listening");
		return `http://127.0.0.1:${server.address().port}`;
	}
	const provider = await listen(async (request, response) => {
		const chunks = [];
		for await (const chunk of request) chunks.push(chunk);
		response.setHeader("set-cookie", "external=fixture; Path=/");
		response.end(
			JSON.stringify({
				authorization: request.headers.authorization ?? null,
				cookie: request.headers.cookie ?? null,
				method: request.method,
				body: Buffer.concat(chunks).toString("base64"),
			}),
		);
	});
	const origin = await listen((request, response) => {
		if (request.url === "/redirect") {
			response.writeHead(307, { location: provider }).end();
			return;
		}
		response.setHeader("set-cookie", "app=fixture; Path=/");
		response.end(JSON.stringify({ cookie: request.headers.cookie ?? null }));
	});
	const send = createFetch(origin);
	const body = (reply) => JSON.parse(Buffer.from(reply.body.base64, "base64").toString());
	await send({ url: origin, method: "GET" });
	const headers = { authorization: "Fixture sample" };
	const response = await send({
		url: `${origin}/redirect`,
		method: "POST",
		headers,
		body: { base64: "AP8=" },
	});
	assert.equal(response.url, `${provider}/`);
	assert.deepEqual(body(response), {
		authorization: null,
		cookie: null,
		method: "POST",
		body: "AP8=",
	});
	assert.deepEqual(body(await send({ url: provider, method: "GET", headers })), {
		authorization: "Fixture sample",
		cookie: null,
		method: "GET",
		body: "",
	});
	assert.deepEqual(body(await send({ url: origin, method: "GET" })), { cookie: "app=fixture" });
});
