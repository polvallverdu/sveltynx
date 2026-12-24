<!-- The system's bar in each form, to see how one gives way to another. -->
<script lang="ts">
	import { Icon, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { ui } from '@sveltynx/kit/ui';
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

<View class="flex h-full flex-col">
	<ScrollView class="flex-1">
		{#if kind === 'transparent'}
			<ui.NavigationBar transparent onBack={() => history.back()} {items} />
			<View class="h-80 w-full items-center justify-center bg-primary">
				<Icon path={plus} class="h-32 w-32 text-primary-foreground" />
			</View>
		{:else if kind === 'none'}
			<View style="height: var(--safe-top)" />
		{:else}
			<ui.NavigationBar title="Bar: {kind}" large={kind === 'large'} tint={kind === 'tinted' ? '#d0312d' : undefined} onBack={() => history.back()} items={kind === 'small' ? drawn : items} />
		{/if}
		<View class="flex flex-col gap-3 p-4">
			<Text class="text-foreground">{pressed}</Text>
			{#each kinds as next (next)}
				<a href="/bars/{next}" class="h-12 justify-center rounded-lg bg-secondary px-4">
					<Text class="text-secondary-foreground">Open {next}</Text>
				</a>
			{/each}
			{#each rows as row (row)}<Text class="py-2 text-foreground">Row {row}</Text>{/each}
		</View>
	</ScrollView>
</View>
