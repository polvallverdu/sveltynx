<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let count = $state(0);
</script>

<view class="flex h-full flex-col">
	<Header title="Home" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-4 p-4">
			<Card title={data.greeting} description="Change src/routes/+page.svelte and save.">
				<Button class="mt-4" ontap={() => count++}>Tapped {count} times</Button>
			</Card>
			<Button variant="outline" href="/about">Open a screen</Button>
		</view>
	</scroll-view>
</view>
