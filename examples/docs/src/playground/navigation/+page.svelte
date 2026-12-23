<script lang="ts">
	import Header from '#lib/components/ui/Header.svelte';

	const places = ['Lisbon', 'Oslo', 'Kyoto', 'Quito', 'Hobart', 'Dakar', 'Tromsø', 'Cusco', 'Riga'];
	let visits = $state(0);
</script>

<!-- Two files in one text. The line above each says where it is in an app. -->
<view class="flex h-full flex-col">
	<Header title="Places" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<text class="px-4 pb-3 text-sm text-muted-foreground">
			Opened {visits} times. This screen stays, with its scroll.
		</text>
		{#each places as place (place)}
			<a
				href="/places/{encodeURIComponent(place)}"
				class="border-b border-border px-4 py-4 active:bg-accent"
				ontap={() => visits++}
			>
				<text class="text-base font-medium text-foreground">{place}</text>
			</a>
		{/each}
	</scroll-view>
</view>
