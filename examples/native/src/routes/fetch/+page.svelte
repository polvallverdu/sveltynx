<!-- Needs `bun websocket-server.ts` on the computer. -->
<script lang="ts">
	import { page } from '$app/state';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal } from '#lib/checks.ts';

	const encode = (text: string) => new TextEncoder().encode(text);
	const back = (body: Uint8Array<ArrayBuffer> | string) => fetch('/api/bytes', { method: 'POST', body });
	const bodies = {
		'every byte': Uint8Array.from({ length: 256 }, (_, at) => at),
		'a text': encode('café 🔑'),
		'a text with a mark': encode('﻿café'),
		'a text with zeros': encode('a\0b\0'),
		'half of a letter': new Uint8Array([0xf0, 0x9f, 0x98]),
		'a letter written long': new Uint8Array([0xc0, 0x80]),
		'half of a pair': new Uint8Array([0xed, 0xa0, 0x80]),
		nothing: new Uint8Array(0)
	};

	const checks = {
		'keeps the bytes both ways': async () => {
			for (const [name, body] of Object.entries(bodies)) {
				const bytes = await (await back(body)).bytes();
				if (String(bytes) !== String(body)) throw new Error(`${name}: ${body} became ${bytes}`);
			}
		},
		'keeps texts': async () => {
			for (const text of ['café 🔑', ' "\n', '']) equal(await (await back(text)).text(), text);
			equal(await (await back('a\0b')).bytes(), encode('a\0b'));
		},
		'sends bytes as bytes': async () => {
			const sent = await fetch('/api/upload', { method: 'POST', body: new Uint8Array([255, 0]) });
			const { type, size } = await sent.json();
			equal([type, size], ['application/octet-stream', 2]);
		},
		'gets a large file': async () => {
			const start = performance.now();
			const answer = await fetch('/api/download?size=1000000');
			const arrived = performance.now();
			const bytes = await answer.bytes();
			const read = performance.now();
			console.info(`CHECK NOTE 1 MB: ${Math.round(arrived - start)} ms to come, ${Math.round(read - arrived)} ms to read`);
			equal(bytes.length, 1_000_000);
			for (let at = 0; at < bytes.length; at += 997) equal(bytes[at], (at * 7 + (at >> 8)) & 255);
		},
		'keeps a token from another host': async () => {
			const { origin } = new URL(page.url.href);
			const other = `http://${device.platform === 'android' ? '10.0.2.2' : 'localhost'}:8787`;
			const get = async (to: string) => {
				const url = `/api/redirect?to=${encodeURIComponent(to)}`;
				const answer = await fetch(url, { headers: { authorization: 'Bearer secret', 'x-kept': 'yes' } });
				const headers = await answer.json();
				return [answer.url, answer.redirected, headers.authorization ?? null, headers['x-kept']];
			};
			equal(await get(`${origin}/api/headers`), [`${origin}/api/headers`, true, 'Bearer secret', 'yes']);
			equal(await get(`${other}/headers`), [`${other}/headers`, true, null, 'yes']);
		}
	};
</script>

<Checks title="fetch" {checks} />
