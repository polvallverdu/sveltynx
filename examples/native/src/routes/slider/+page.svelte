<script lang="ts">
	import { Button, Slider, Text } from '@sveltynx/kit/components';
	import { theme } from 'sveltynx/device';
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
	<Text class="text-foreground">Settled: {settled}</Text>
	<Text class="text-foreground">Volume {volume}</Text>
	<Slider bind:value={volume} aria-label="Volume" onchange={settle('volume')} />
	<Text class="text-foreground">Warmth {warmth}</Text>
	<Slider bind:value={warmth} min={0} max={1} step={0.1} aria-label="Warmth" onchange={settle('warmth')} />
	<Text class="text-foreground">Degrees {degrees}</Text>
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
	<Text class="text-foreground">Nothing set {unset}</Text>
	<Slider bind:value={unset} aria-label="Nothing set" />
	<Text class="text-foreground">Disabled</Text>
	<Slider value={70} disabled aria-label="Disabled" />
	<Button variant="outline" ontap={() => (volume = 80)}>Volume to 80</Button>
</Checks>
