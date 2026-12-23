<script lang="ts">
	import { theme } from 'sveltynx/device';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import Segments from '#lib/components/ui/Segments.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';

	const palettes = [
		{ value: 'ember', label: 'Ember' },
		{ value: 'sea', label: 'Sea' },
		{ value: 'forest', label: 'Forest' }
	];
	const schemes = [
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' },
		{ value: 'system', label: 'System' }
	] as const;

	let palette = $state('sea');
	let on = $state(true);
</script>

<!--
	A color such as `bg-primary` is a variable, so a class can change it for all that is inside. An app
	usually has its colors in src/theme.json, which also colors the phone's own controls.
-->
<view class="flex h-full flex-col bg-background {palette} {theme.current}-colors">
	<Header title="Theming" />
	<view class="flex flex-col gap-4 p-4">
		<Segments items={palettes} bind:value={palette} />
		<Segments items={schemes} bind:value={theme.choice} />
		<view class="rounded-2xl bg-primary p-6">
			<text class="text-2xl font-bold text-primary-foreground">bg-primary</text>
			<text class="mt-1 text-base text-primary-foreground">and text-primary-foreground</text>
		</view>
		<Card title="A card" description="The same components, in other colors.">
			<view class="mt-3 flex flex-col gap-3">
				<!-- Drawn ones follow the class. The phone's own take their colors from src/theme.json. -->
				<Switch label="A switch" bind:checked={on} native={false} />
				<Button native={false}>A button</Button>
			</view>
		</Card>
	</view>
</view>

<style>
	.sea.light-colors {
		--primary: #0e7490;
		--primary-foreground: #ffffff;
	}
	.sea.dark-colors {
		--primary: #22d3ee;
		--primary-foreground: #082f49;
	}
	.forest.light-colors {
		--primary: #15803d;
		--primary-foreground: #ffffff;
	}
	.forest.dark-colors {
		--primary: #4ade80;
		--primary-foreground: #052e16;
	}
</style>
