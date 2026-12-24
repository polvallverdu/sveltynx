<!-- Texts that change many times a second. None may be blank in any frame. -->
<script lang="ts">
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { device } from 'sveltynx/device';
	import { Header, Slider, Text, View } from '@sveltynx/kit/components';

	let count = $state(0);
	let meters = $state(0);
	let feet = $state(0);

	$effect(() => {
		const timer = setInterval(() => count++, 16);
		return () => clearInterval(timer);
	});
</script>

<View class="flex h-full flex-col">
	<Header title="Changing text" />
	<View class="flex flex-col gap-6 p-4">
		<Text class="w-full text-base text-foreground">Same width {1000 + (count % 1000)}</Text>
		<View class="flex flex-row justify-between">
			<Text class="text-base text-foreground">Other width</Text>
			<Text class="text-base text-foreground">{count % 1000} m{'.'.repeat(count % 7)}</Text>
		</View>
		<Text maxLines={1} class="text-base text-foreground">Cut {count % 1000} when it is longer than the line that it has on this page</Text>
		<View class="flex flex-row justify-between">
			<Text class="text-base text-foreground">Slider</Text>
			<Text class="text-base text-foreground">{(meters / 7).toFixed(1)} ft at {(meters / 1000).toFixed(1)} mi</Text>
		</View>
		<Slider bind:value={meters} max={9000} step={45} aria-label="Distance" />
		<View class="flex flex-row justify-between">
			<Text class="text-base text-foreground">SwiftUI's</Text>
			<Text class="text-base text-foreground">{(feet / 7).toFixed(1)} ft at {(feet / 1000).toFixed(1)} mi</Text>
		</View>
		{#if device.platform === 'ios'}
			<swiftUI.Host style="height: 48px"><swiftUI.Slider bind:value={feet} max={9000} /></swiftUI.Host>
		{/if}
	</View>
</View>
