<!-- Glass over pictures and text. On Android it bends what is behind its edge, and lights up under a finger. -->
<script lang="ts">
	import { Blur, Image, ScrollView, Text, View, controls } from '@sveltynx/kit/components';
	import { ui } from '@sveltynx/kit/ui';
	import { goto } from '$app/navigation';
	import { onDestroy } from 'svelte';

	const before = controls.style;
	controls.style = 'glass';
	onDestroy(() => (controls.style = before));

	// From the example Trails, which says who took them.
	const photos = ['coast-calella', 'beech-trunks', 'ratera-encantats', 'montserrat-cross'];
	const line = 'M4 6h16M4 12h16M4 18h16';
	const tabs = ['Listen', 'Browse', 'Library'].map((label) => ({ href: label, label, iconPath: line }));
	let active = $state('Listen');
	const menu = ['Share', 'Rename', 'Delete'].map((label) => ({ label, destructive: label === 'Delete' }));
</script>

<View class="h-full bg-background">
	<ScrollView class="h-full">
		<ui.NavigationBar title="Glass" onBack={() => goto('/')} items={[{ label: 'More', icon: line, menu }]} />
		{#each photos as photo (photo)}
			<Image src="/photos/{photo}.webp" alt="" class="h-80 w-full" />
			<Text class="p-4 text-lg">Glass bends what is behind its edge, and leaves the middle as it is. Scroll to see it move, and hold a button to see it light up.</Text>
		{/each}
		<View class="h-40" />
	</ScrollView>
	<View class="absolute left-6 top-60 flex flex-col gap-5">
		<Blur radius={2} lens={24} class="flex h-40 w-80 items-center justify-center rounded-[40px] bg-black/10"><Text class="text-xl text-white">Clear</Text></Blur>
		<View class="flex flex-row gap-3">
			<ui.Button label="Outlined" variant="outlined" />
			<ui.Button label="Filled" />
		</View>
	</View>
	<ui.TabBar items={tabs} {active} onSelect={(href) => (active = href)} />
</View>
