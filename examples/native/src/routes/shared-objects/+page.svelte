<!-- Checks native objects that JavaScript holds, with the Counter class of the Echo module. -->
<script lang="ts">
	import { reloadAsync } from '@sveltynx/updates';
	import { device } from 'sveltynx/device';
	import { NativeError, SharedObject, nativeModule, sharedObjectCount } from 'sveltynx/module';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	interface Members {
		count: number;
		readonly name: string;
		add(by: number): number;
		addLater(by: number, wait: number): Promise<number>;
		addFrom(other: Counter): number;
		self(): Counter;
		copy(): Counter;
		tick(times: number): void;
		watched(): string[];
	}
	const echo = nativeModule('Echo');
	const Counter = echo.class<Members, [start?: number]>('Counter');
	type Counter = InstanceType<typeof Counter>;

	const isPhone = device.platform !== 'web';
	const LEFT = 'shared-objects-left';
	const released = () => echo.call<number>('released');
	const codeOf = async (body: () => unknown) => {
		try {
			await body();
		} catch (error) {
			return error instanceof NativeError ? error.code : String(error);
		}
	};
	const later = () => echo.callAsync('wait', 50);

	// The first run leaves objects and starts the page again, and the second sees that they are gone.
	// The count is from an earlier start of the app when it is above this one's, as the app was closed since.
	const stored = isPhone ? localStorage.getItem(LEFT) : null;
	const left = stored !== null && released() >= Number(stored) ? stored : null;
	if (stored !== null && left === null) localStorage.removeItem(LEFT);

	const onPhone = {
		'left none after the last page': () => {
			if (left === null) return console.info('CHECK NOTE the first run, which starts the page again at its end');
			localStorage.removeItem(LEFT);
			equal([sharedObjectCount(), released() - Number(left)], [0, 3]);
		},
		'the engine': () => {
			const weak = typeof WeakRef === 'function' && typeof FinalizationRegistry === 'function';
			console.info(`CHECK NOTE WeakRef and FinalizationRegistry: ${weak}`);
		},
		'makes one': () => {
			const counter = new Counter(5);
			equal([counter.count, counter.name, counter instanceof SharedObject, counter instanceof Counter], [5, 'counter', true, true]);
			equal(sharedObjectCount(), 1);
			const empty = new Counter();
			equal(empty.count, 0);
			counter.release();
			empty.release();
		},
		'calls functions and async functions': async () => {
			const counter = new Counter(5);
			equal(counter.add(2), 7);
			equal(await counter.addLater(3, 20), 10);
			equal(await Promise.all([counter.addLater(1, 60), counter.addLater(2, 10)]), [8, 9]);
			counter.release();
		},
		'gets and sets properties': async () => {
			const counter = new Counter(1);
			counter.count = 40;
			equal(counter.count, 40);
			equal(await codeOf(() => ((counter as { name: string }).name = 'x')), 'ERR_READ_ONLY');
			counter.release();
		},
		'takes objects as arguments': () => {
			const [a, b] = [new Counter(1), new Counter(10)];
			equal(a.addFrom(b), 11);
			equal(echo.call('countOf', a), 11);
			equal(echo.call<{ inside: Counter[] }>('echo', { inside: [a] }).inside[0] === a, true);
			a.release();
			b.release();
		},
		'gives objects back': () => {
			const counter = new Counter(3);
			equal(counter.self() === counter, true);
			const copy = counter.copy();
			equal([copy === counter, copy instanceof Counter, copy.count, copy.add(1), counter.count], [false, true, 3, 4, 3]);
			const made = echo.call<Counter[]>('counters', 3);
			equal(made.map((one) => [one instanceof Counter, one.count]), [[true, 0], [true, 1], [true, 2]]);
			equal(sharedObjectCount(), 5);
			for (const one of [counter, copy, ...made]) one.release();
		},
		'tells events of one object': async () => {
			const [a, b] = [new Counter(0), new Counter(100)];
			const heard: unknown[] = [];
			const first = a.addListener<number>('change', (count) => heard.push(['a', count]));
			const second = b.addListener<number>('change', (count) => heard.push(['b', count]));
			equal([a.watched(), b.watched()], [['change'], ['change']]);
			a.add(1);
			b.add(1);
			a.add(1);
			await later();
			equal(heard, [['a', 1], ['b', 101], ['a', 2]]);
			first.remove();
			equal([a.watched(), b.watched()], [[], ['change']]);
			a.add(1);
			await later();
			equal(heard.length, 3);
			const ticks: number[] = [];
			const tick = b.addListener<number>('tick', (at) => ticks.push(at));
			b.tick(20);
			await later();
			equal(ticks, [...Array(20).keys()]);
			second.remove();
			tick.remove();
			a.release();
			b.release();
		},
		'releases': async () => {
			const before = released();
			const counter = new Counter(1);
			const other = new Counter(2);
			counter.addListener('change', () => {});
			counter.release();
			counter.release();
			equal(released(), before + 1);
			equal(await codeOf(() => counter.count), 'ERR_OBJECT_RELEASED');
			equal(await codeOf(() => counter.add(1)), 'ERR_OBJECT_RELEASED');
			equal(await codeOf(() => counter.addLater(1, 1)), 'ERR_OBJECT_RELEASED');
			equal(await codeOf(() => other.addFrom(counter)), 'ERR_OBJECT_RELEASED');
			equal(await codeOf(() => counter.addListener('change', () => {})), 'ERR_OBJECT_RELEASED');
			other.release();
			equal(sharedObjectCount(), 0);
		},
		'forgets one that nobody holds': async () => {
			if (typeof FinalizationRegistry !== 'function') return;
			const make = () => void new Counter(1);
			for (let at = 0; at < 20; at++) make();
			const start = Date.now();
			// An engine that does not count references frees them later, when it collects garbage.
			let garbage: unknown[] = [];
			while (sharedObjectCount() > 0 && Date.now() - start < 3000) {
				garbage = Array.from({ length: 10_000 }, (_, at) => ({ at }));
				await later();
			}
			console.info(`CHECK NOTE forgotten in ${Date.now() - start} ms, after ${garbage.length ? 'making garbage' : 'nothing'}`);
			equal(sharedObjectCount(), 0);
		},
		'says what is missing': async () => {
			equal(await codeOf(() => new (echo.class('Nope'))()), 'ERR_CLASS_MISSING');
			equal(await codeOf(() => new (nativeModule('Nope').class('Nope'))()), 'ERR_MODULE_MISSING');
			await fails(() => new (SharedObject as unknown as new () => SharedObject)(), /nativeModule/);
		},
		speed: () => {
			const counter = new Counter(0);
			let start = Date.now();
			for (let at = 0; at < 2000; at++) counter.add(1);
			const call = (Date.now() - start) / 2;
			start = Date.now();
			for (let at = 0; at < 500; at++) new Counter(at).release();
			console.info(`CHECK NOTE a method takes ${call} µs, making and releasing one ${(Date.now() - start) * 2} µs`);
			counter.release();
		},
		'leaves three for the next page': async () => {
			if (left !== null) return;
			// Held where a minifier cannot drop it.
			Object.assign(globalThis, { kept: [0, 1, 2].map((at) => new Counter(at)) });
			equal(sharedObjectCount(), 3);
			localStorage.setItem(LEFT, String(released()));
			await reloadAsync();
			// The page is gone before this ends.
			await new Promise(() => {});
		}
	};
	const onWeb = {
		'makes no object without the phone': async () => {
			equal(await codeOf(() => new Counter(1)), 'ERR_MODULE_MISSING');
			equal(sharedObjectCount(), 0);
		}
	};
	const checks = isPhone ? onPhone : onWeb;
</script>

<Checks title="shared objects" {checks} />
