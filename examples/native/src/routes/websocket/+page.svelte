<!-- Needs `bun websocket-server.ts` on the computer. -->
<script lang="ts">
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const host = `${device.platform === 'android' ? '10.0.2.2' : 'localhost'}:8787`;

	/** The next event of a kind. An error comes before the close that goes with it. */
	const next = <Type extends keyof WebSocketEventMap>(socket: WebSocket, type: Type) =>
		new Promise<WebSocketEventMap[Type]>((resolve, reject) => {
			const end = new AbortController();
			const timer = setTimeout(() => {
				end.abort();
				reject(new Error(`no ${type} in 20 seconds`));
			}, 20_000);
			const { signal } = end;
			socket.addEventListener(
				type,
				(event) => {
					clearTimeout(timer);
					end.abort();
					resolve(event);
				},
				{ signal }
			);
		});
	const open = async (path: string, protocols?: string | string[]) => {
		const socket = new WebSocket(`ws://${host}${path}`, protocols);
		socket.binaryType = 'arraybuffer';
		await next(socket, 'open');
		return socket;
	};
	const ended = async (socket: WebSocket) => {
		const { code, reason, wasClean } = await next(socket, 'close');
		return [code, reason, wasClean, socket.readyState];
	};

	const checks = {
		'opens, sends text and closes': async () => {
			const socket = new WebSocket(`ws://${host}/echo#hash`);
			equal([socket.url, socket.readyState], [`ws://${host}/echo`, WebSocket.CONNECTING]);
			await fails(() => socket.send('too early'), /InvalidStateError/);
			await next(socket, 'open');
			equal([socket.readyState, socket.protocol], [WebSocket.OPEN, '']);
			for (const text of ['hello', '', 'café 🔑 "quotes"\n', '\0a\0\0b', '{"a":[1,null]}']) {
				const answer = next(socket, 'message');
				socket.send(text);
				equal((await answer).data, text);
			}
			const end = ended(socket);
			socket.close(4000, 'done ✓');
			equal(socket.readyState, WebSocket.CLOSING);
			equal(await end, [4000, 'done ✓', true, WebSocket.CLOSED]);
		},
		'sends bytes': async () => {
			const socket = await open('/echo');
			const all = Uint8Array.from({ length: 256 }, (_, at) => at);
			const views = [all, all.buffer, new DataView(all.buffer, 10, 5), new Uint16Array([1, 65535]), new Uint8Array(0)];
			const wanted = [all, all, all.slice(10, 15), new Uint8Array([1, 0, 255, 255]), new Uint8Array(0)];
			for (const [at, view] of views.entries()) {
				const answer = next(socket, 'message');
				socket.send(view);
				const { data } = await answer;
				equal([data instanceof ArrayBuffer, new Uint8Array(data)], [true, wanted[at]]);
			}
			socket.close();
		},
		'sends 1 MB of text and of bytes': async () => {
			const socket = await open('/echo');
			const text = 'é234567'.repeat(131_072);
			const bytes = Uint8Array.from({ length: 1024 * 1024 }, (_, at) => (at * 7) & 255);
			for (const message of [text, bytes]) {
				const start = Date.now();
				const answer = next(socket, 'message');
				socket.send(message);
				const sent = Date.now();
				if (socket.bufferedAmount < 0) throw new Error('less than nothing waits');
				const { data } = await answer;
				const end = Date.now();
				if (typeof data === 'string') equal(data === text, true);
				else {
					const back = new Uint8Array(data);
					equal([back.length, back.every((byte, at) => byte === bytes[at])], [bytes.length, true]);
				}
				console.info(`CHECK NOTE 1 MB of ${typeof message === 'string' ? 'text' : 'bytes'}: ${sent - start} ms to send, ${end - sent} ms to come back`);
			}
			equal(socket.bufferedAmount, 0);
			socket.close();
		},
		'gets 1000 messages in order': async () => {
			const start = Date.now();
			const socket = await open('/many');
			// Added after the open event, and after each message, as code with promises does.
			const heard: string[] = [];
			while (heard.length < 1000) heard.push((await next(socket, 'message')).data);
			console.info(`CHECK NOTE 1000 messages took ${Date.now() - start} ms`);
			equal(heard.every((text, at) => text === String(at)), true);
			socket.close();
		},
		'sends 1000 messages in order': async () => {
			const socket = await open('/echo');
			const heard: string[] = [];
			const all = new Promise<void>((resolve) => {
				socket.onmessage = ({ data }) => {
					heard.push(data);
					if (heard.length === 1000) resolve();
				};
			});
			const start = Date.now();
			for (let at = 0; at < 1000; at++) socket.send(String(at));
			const sent = Date.now();
			await all;
			console.info(`CHECK NOTE 1000 messages: ${sent - start} ms to send, ${Date.now() - sent} ms more until all came back`);
			equal(heard.every((text, at) => text === String(at)), true);
			socket.close();
		},
		'hears why the server closes': async () => {
			const socket = await open('/echo');
			const end = ended(socket);
			socket.send('close 4321 enough');
			equal(await end, [4321, 'enough', true, WebSocket.CLOSED]);
			const last = new WebSocket(`ws://${host}/last-words`);
			const heard: unknown[] = [];
			last.onmessage = ({ data }) => heard.push(data);
			equal([await ended(last), heard], [[4001, 'bye', true, WebSocket.CLOSED], ['last words']]);
		},
		'fails with 1006': async () => {
			const refused = new WebSocket(`ws://${host.replace('8787', '8786')}/`);
			const events: string[] = [];
			refused.onerror = (event) => {
				events.push('error');
				console.info(`CHECK NOTE refused: ${(event as Event & { message: string }).message}`);
			};
			refused.addEventListener('close', () => events.push('close'));
			equal([await ended(refused), events], [[1006, '', false, 3], ['error', 'close']]);

			equal(await ended(new WebSocket(`ws://${host}/forbidden`)), [1006, '', false, 3]);
			const dropped = await open('/echo');
			const end = ended(dropped);
			dropped.send('drop');
			equal(await end, [1006, '', false, 3]);
			const early = new WebSocket(`ws://${host}/echo`);
			early.close();
			equal([early.readyState, await ended(early)], [WebSocket.CLOSING, [1006, '', false, 3]]);
		},
		'agrees on a protocol': async () => {
			const socket = await open('/protocol', ['one', 'two']);
			equal(socket.protocol, 'two');
			socket.close();
			equal(await ended(new WebSocket(`ws://${host}/protocol`, 'three')), [1006, '', false, 3]);
		},
		'shares its cookies with fetch, and sends headers': async () => {
			await fetch(`http://${host}/cookie`);
			const who = async () => {
				const Native = WebSocket as unknown as new (url: string, protocols: string[], options: object) => WebSocket;
				const socket = new Native(`ws://${host}/who`, [], { headers: { 'x-test': 'mine' } });
				const answer = JSON.parse((await next(socket, 'message')).data);
				socket.close();
				return answer;
			};
			equal((await who()).header, 'mine');
			const { cookie, origin } = await who();
			// Other pages leave cookies here too.
			const ours = cookie.split('; ').filter((one: string) => /^(login|seen)=/.test(one));
			equal([ours.sort(), origin], [['login=from-fetch', 'seen=by-socket'], `http://${host}`]);
		},
		'refuses what the standard does': async () => {
			await fails(() => new WebSocket('nope:x'), /SyntaxError/);
			await fails(() => new WebSocket(`ws://${host}`, ['a', 'a']), /SyntaxError/);
			const socket = await open('/echo');
			await fails(() => socket.close(1001), /InvalidAccessError/);
			await fails(() => socket.close(3000, 'x'.repeat(124)), /SyntaxError/);
			socket.close();
			socket.send('late');
			equal(socket.bufferedAmount >= 4, true);
		},
		'closes when more than 16 MB wait': async () => {
			const socket = await open('/echo');
			const end = ended(socket);
			socket.send('x'.repeat(17 * 1024 * 1024));
			equal(await end, [1006, '', false, 3]);
		}
	};
</script>

<Checks title="websocket" {checks} />
