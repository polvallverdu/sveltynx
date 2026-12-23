<!-- The system's bar in each form, to see how one gives way to another. -->
<script lang="ts">
	import { Icon } from '@sveltynx/kit/components';
	import { NavigationBar } from '@sveltynx/kit/ui';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const kinds = ['large', 'small', 'transparent', 'tinted', 'none'];
	const kind = $derived(params.kind);
	const rows = Array.from({ length: 30 }, (_, index) => index + 1);
	let pressed = $state('Nothing pressed');
	const plus = 'M12 5v14M5 12h14';
	// Without an SF Symbol, iOS draws the path.
	const drawn = [
		{ label: 'Add', icon: plus, onPress: () => (pressed = 'Add') },
		{ label: 'More', icon: ['M4 6h16', 'M4 12h16', 'M4 18h16'], menu: [{ label: 'Copy', icon: plus, onPress: () => (pressed = 'Copy') }] }
	];
	const items = [
		{ label: 'Add', systemImage: 'plus', icon: plus, onPress: () => (pressed = 'Add') },
		{ label: 'More', systemImage: 'ellipsis', icon: plus, menu: [{ label: 'Copy', onPress: () => (pressed = 'Copy') }, { label: 'Delete', systemImage: 'trash', destructive: true, onPress: () => (pressed = 'Delete') }] }
	];
</script>

<view class="flex h-full flex-col">
	<scroll-view scroll-orientation="vertical" class="flex-1">
		{#if kind === 'transparent'}
			<NavigationBar transparent onBack={() => history.back()} {items} />
			<view class="h-80 w-full items-center justify-center bg-primary">
				<Icon path={plus} class="h-32 w-32 text-primary-foreground" />
			</view>
		{:else if kind === 'none'}
			<view style="height: var(--safe-top)"></view>
		{:else}
			<NavigationBar title="Bar: {kind}" large={kind === 'large'} tint={kind === 'tinted' ? '#d0312d' : undefined} onBack={() => history.back()} items={kind === 'small' ? drawn : items} />
		{/if}
		<view class="flex flex-col gap-3 p-4">
			<text class="text-foreground">{pressed}</text>
			{#each kinds as next (next)}
				<a href="/bars/{next}" class="h-12 justify-center rounded-lg bg-secondary px-4">
					<text class="text-secondary-foreground">Open {next}</text>
				</a>
			{/each}
			{#each rows as row (row)}<text class="py-2 text-foreground">Row {row}</text>{/each}
		</view>
	</scroll-view>
</view>
