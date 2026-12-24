<!-- What the size of the window decides. Resize the window, or turn the phone, and press the button. -->
<script lang="ts">
	import { Button, Text, View } from '@sveltynx/kit/components';
	import { device, theme } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, later } from '#lib/checks.ts';

	type Box = { invoke(method: string): Promise<{ width: number; height: number }> };
	const boxes: Record<string, Box> = {};
	const box = (name: string) => (node: unknown) => {
		boxes[name] = node as Box;
	};
	const width = async (name: string) => Math.round((await boxes[name].invoke('boundingClientRect')).width);

	let on = $state(false);
	let round = $state(0);

	/** A rule in `@media` makes its box 40 wide. Without it the box is 20. */
	const rules: Record<string, () => boolean> = {
		'a class of Tailwind, sm:': () => device.window.width >= 640,
		'a class of Tailwind, lg:': () => device.window.width >= 1024,
		'a class of Tailwind, max-md:': () => device.window.width < 768,
		'min-width in a <style>': () => device.window.width >= 600,
		'max-width in a <style>': () => device.window.width <= 599,
		'both in one rule': () => device.window.width >= 600 && device.window.width <= 899,
		'a range, width >= 600px': () => device.window.width >= 600,
		'a size in rem': () => device.window.width >= 640,
		'prefers-color-scheme': () => theme.current === 'dark',
		'a class of another element in @media': () => on && device.window.width >= 1
	};
	const names = Object.keys(rules);

	const checks = {
		'knows the size of the window': () => {
			const { width, height } = device.window;
			console.info(`CHECK NOTE window ${width} x ${height}`);
			equal(width > 100 && height > 100, true);
		},
		'the page is as wide as the window says': async () => equal(await width('page'), Math.round(device.window.width)),
		...Object.fromEntries(
			names.map((name) => [
				name,
				async () => {
					if (name.startsWith('a class of another')) {
						equal(await width(name), 20);
						on = true;
						await later(100);
					}
					equal(await width(name), rules[name]() ? 40 : 20);
				}
			])
		),
		'display: none and back': async () => {
			equal(await width('hidden'), device.window.width >= 640 ? 40 : 0);
		}
	};
</script>

{#key round}
	<Checks title="large-screens" {checks}>
		<View class="absolute left-0 top-0 h-px" style="width: 100vw" {@attach box('page')} />
		<Text class="text-foreground">{Math.round(device.window.width)} x {Math.round(device.window.height)}</Text>
		<Button
			ontap={() => {
				on = false;
				round++;
			}}
		>
			Check again
		</Button>
		<View class="flex flex-row gap-1 {on ? 'on' : ''}">
			<View class="h-5 w-[20px] bg-primary sm:w-[40px]" {@attach box(names[0])} />
			<View class="h-5 w-[20px] bg-primary lg:w-[40px]" {@attach box(names[1])} />
			<View class="h-5 w-[20px] bg-primary max-md:w-[40px]" {@attach box(names[2])} />
			<View class="box min" {@attach box(names[3])} />
			<View class="box max" {@attach box(names[4])} />
			<View class="box both" {@attach box(names[5])} />
			<View class="box range" {@attach box(names[6])} />
			<View class="box rem" {@attach box(names[7])} />
			<View class="box dark-only" {@attach box(names[8])} />
			<View class="box child" {@attach box(names[9])} />
			<View class="hidden h-5 w-[40px] bg-primary sm:flex" {@attach box('hidden')} />
		</View>
	</Checks>
{/key}

<style>
	.box {
		width: 20px;
		height: 20px;
		background-color: var(--primary);
	}
	@media (min-width: 600px) {
		.min {
			width: 40px;
		}
	}
	@media (max-width: 599px) {
		.max {
			width: 40px;
		}
	}
	@media screen and (min-width: 600px) and (max-width: 899px) {
		.both {
			width: 40px;
		}
	}
	@media (width >= 600px) {
		.range {
			width: 40px;
		}
	}
	@media (min-width: 40rem) {
		.rem {
			width: 40px;
		}
	}
	@media (prefers-color-scheme: dark) {
		.dark-only {
			width: 40px;
		}
	}
	@media (min-width: 1px) {
		.on .child {
			width: 40px;
		}
	}
</style>
