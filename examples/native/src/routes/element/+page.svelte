<!-- An element that a module of the app brings: `modules/echo`. -->
<script lang="ts">
	import { elementId, NativeError, nativeModule } from 'sveltynx/module';
	import Checks from '#lib/Checks.svelte';
	import { equal } from '#lib/checks.ts';

	const echo = nativeModule('Echo');
	let box = $state.raw<unknown>();
	let fill = $state('#ff3e00');
	let isThere = $state(true);
	const painted: string[] = [];

	const look = () => echo.callAsync('look', elementId(box));
	const paint = (color: string) => echo.callAsync('paint', elementId(box), color);
	const drawn = () => echo.callAsync('wait', 100);
	const codeOf = async (body: () => Promise<unknown>) => {
		try {
			await body();
		} catch (error) {
			return error instanceof NativeError ? error.code : String(error);
		}
	};

	const checks = {
		'takes a prop': async () => {
			await drawn();
			equal(await look(), '#ff3e00');
			fill = '#2244cc';
			await drawn();
			equal(await look(), '#2244cc');
		},
		'has a method, and sends an event': async () => {
			await paint('#119944');
			await drawn();
			equal([await look(), painted], ['#119944', ['#119944']]);
		},
		'fails with a code': async () => {
			equal(await codeOf(() => paint('nonsense')), 'ERR_COLOR');
			equal(painted.length, 1);
		},
		'is gone with its place on the page': async () => {
			const id = elementId(box);
			isThere = false;
			await drawn();
			equal(await codeOf(() => echo.callAsync('look', id)), 'ERR_ELEMENT_MISSING');
			isThere = true;
			await drawn();
			equal(await look(), '#2244cc');
		}
	};
</script>

<Checks title="element" {checks}>
	{#if isThere}
		<echo-box
			bind:this={box}
			{fill}
			class="h-24 w-full rounded-xl overflow-hidden"
			onpainted={(event: { detail: { color: string } }) => painted.push(event.detail.color)}
		></echo-box>
	{/if}
</Checks>
