<script lang="ts">
	import { Slider } from '@sveltynx/kit/components';
	import { theme } from 'sveltynx/device';
	import Button from '#lib/components/ui/Button.svelte';
	import Checks from '#lib/Checks.svelte';
	import { equal } from '#lib/checks.ts';

	let volume = $state(30);
	let warmth = $state(0.5);
	let degrees = $state(-5);
	let unset = $state<number>();
	let settled = $state('nothing');

	const settle = (name: string) => (value: number) => {
		settled = `${name} ${value}`;
		console.info(`CHECK NOTE settled ${settled}`);
	};
	const checks = {
		'keeps the value it got': () => equal([volume, warmth, degrees, unset ?? null], [30, 0.5, -5, null])
	};
</script>

<Checks title="slider" {checks}>
	<Button variant="secondary" ontap={() => (theme.choice = theme.current === 'dark' ? 'light' : 'dark')}>
		{theme.current === 'dark' ? 'Light' : 'Dark'}
	</Button>
	<text class="text-foreground">Settled: {settled}</text>
	<text class="text-foreground">Volume {volume}</text>
	<Slider bind:value={volume} aria-label="Volume" onchange={settle('volume')} />
	<text class="text-foreground">Warmth {warmth}</text>
	<Slider bind:value={warmth} min={0} max={1} step={0.1} aria-label="Warmth" onchange={settle('warmth')} />
	<text class="text-foreground">Degrees {degrees}</text>
	<Slider
		bind:value={degrees}
		min={-20}
		max={40}
		step={5}
		aria-label="Temperature"
		aria-valuetext="{degrees} degrees"
		style="--slider-color: #2563eb; --slider-track-color: #93c5fd;"
		onchange={settle('degrees')}
	/>
	<text class="text-foreground">Nothing set {unset}</text>
	<Slider bind:value={unset} aria-label="Nothing set" />
	<text class="text-foreground">Disabled</text>
	<Slider value={70} disabled aria-label="Disabled" />
	<Button variant="outline" ontap={() => (volume = 80)}>Volume to 80</Button>
</Checks>
