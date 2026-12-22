<script lang="ts">
	import { NativeError, nativeModule } from 'sveltynx/module';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const echo = nativeModule('Echo');
	const kept = $state([{ id: 'a', tags: ['x', 'y'] }, { id: 'b', tags: [] as string[] }]);
	const values = {
		text: 'café 🔑 "quotes"\n',
		empty: '',
		'zero characters': '\0a\0\0b',
		'a byte order mark': '\ufeffa\0\ufeff',
		whole: 42,
		negative: -7,
		large: Number.MAX_SAFE_INTEGER,
		part: 0.1,
		yes: true,
		no: false,
		nothing: null,
		list: [1, 'two', [3, null], { four: 4 }],
		bytes: new Uint8Array([0, 1, 127, 128, 255]),
		'no bytes': new Uint8Array(0)
	};
	const codeOf = async (body: () => unknown) => {
		try {
			await body();
		} catch (error) {
			return error instanceof NativeError ? error.code : String(error);
		}
	};

	const checks = {
		'is there': () => equal([echo.isAvailable, nativeModule('Nope').isAvailable], [true, false]),
		'keeps every value': () => {
			for (const [name, value] of Object.entries(values)) {
				try {
					equal(echo.call('echo', value), value);
				} catch (error) {
					throw new Error(`${name}: ${error}`);
				}
			}
			equal(
				(echo.call('echo', values) as typeof values).bytes,
				values.bytes
			);
		},
		'keeps every value in a promise': async () => {
			for (const value of Object.values(values)) equal(await echo.callAsync('echo', value), value);
		},
		'keeps what comes from $state': async () => {
			const plain = [{ id: 'a', tags: ['x', 'y'] }, { id: 'b', tags: [] }];
			equal(echo.call('echo', kept), plain);
			equal(await echo.callAsync('echo', { kept }), { kept: plain });
			equal(echo.call('echo', kept.map(({ id }) => id)), ['a', 'b']);
			equal(echo.call('echo', { ids: kept.filter(({ id }) => id === 'b').map(({ id }) => id) }), { ids: ['b'] });
		},
		'gives undefined as null': () => equal(echo.call('echo', undefined), null),
		'keeps bytes of every length': () => {
			for (const length of [1, 2, 3, 4, 3071, 3072, 3073, 10_000]) {
				const bytes = Uint8Array.from({ length }, (_, at) => (at * 7) & 255);
				const back = echo.call<Uint8Array>('echo', bytes);
				equal([back.length, back.every((byte, at) => byte === bytes[at])], [length, true]);
			}
		},
		'throws with a code': async () => {
			equal(await codeOf(() => echo.call('fail')), 'ERR_ECHO');
			equal(await codeOf(() => echo.callAsync('fail')), 'ERR_ECHO');
			equal(await codeOf(() => echo.call('crash')), 'ERR_NATIVE');
			equal(await codeOf(() => echo.call('string', 5)), 'ERR_INVALID_ARGUMENT');
			equal(await codeOf(() => echo.call('string')), 'ERR_INVALID_ARGUMENT');
			await fails(() => echo.call('fail'), /It failed/);
		},
		'says what is missing': async () => {
			equal(await codeOf(() => echo.call('nope')), 'ERR_METHOD_MISSING');
			equal(await codeOf(() => echo.callAsync('nope')), 'ERR_METHOD_MISSING');
			equal(await codeOf(() => nativeModule('Nope').call('nope')), 'ERR_MODULE_MISSING');
			equal(await codeOf(() => nativeModule('Nope').callAsync('nope')), 'ERR_MODULE_MISSING');
		},
		'runs several at once': async () => {
			const ended: number[] = [];
			const wait = async (time: number) => ended.push(await echo.callAsync('wait', time));
			await wait(1);
			await Promise.all([900, 600, 300].map(wait));
			equal(ended, [1, 300, 600, 900]);
		},
		'tells events in order': async () => {
			const heard: unknown[] = [];
			const { promise, resolve } = Promise.withResolvers<void>();
			const subscription = echo.on<{ at: number; bytes: Uint8Array }>('tick', ({ at, bytes }) => {
				heard.push([at, bytes[0]]);
				if (heard.length === 20) resolve();
			});
			echo.call('tick', 10);
			await echo.callAsync('wait', 30);
			echo.call('tick', 10);
			await promise;
			equal(heard, [...Array(20).keys()].map((at) => [at % 10, at % 10]));
			subscription.remove();
			echo.call('tick', 5);
			await echo.callAsync('wait', 100);
			equal(heard.length, 20);
		},
		speed: () => {
			const start = Date.now();
			for (let at = 0; at < 2000; at++) echo.call('echo', at);
			console.info(`CHECK NOTE a call takes ${(Date.now() - start) / 2} µs`);
		}
	};
</script>

<Checks title="bridge" {checks} />
