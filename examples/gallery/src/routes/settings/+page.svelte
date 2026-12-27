<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { device, theme } from 'sveltynx/device';
	import { Button, getDrawer, Header, ScrollView, Segments, Text, View } from '@sveltynx/kit/components';
	import Card from '#lib/components/ui/Card.svelte';
	import { menu } from '#lib/icons.ts';

	const drawer = device.platform === 'desktop' ? undefined : getDrawer();
	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
	// Fixed while the app runs: `device.isTV` and `device.isHeadset`, false on iOS and the web.
	const kind = device.isTV ? 'a TV' : device.isHeadset ? 'a headset' : 'a phone, a tablet or a computer';
</script>

<View class="flex h-full flex-col">
	<Header
		title="Settings"
		leadingItems={drawer ? [{ label: 'Menu', icon: menu, systemImage: 'line.3.horizontal', onPress: () => (drawer.open = true) }] : []}
	/>
	<ScrollView class="flex-1">
		<View class="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:grid md:grid-cols-2 md:p-8">
			<Card title="Appearance">
				<Segments
					class="mt-3"
					items={looks}
					value={theme.choice}
					onchange={(choice) => (theme.choice = choice)}
				/>
			</Card>
			<Card title="Device" description="The app runs on {kind}.">
				<!-- The variants tv: and headset: apply only there. -->
				<Text class="mt-3 text-sm text-muted-foreground tv:text-xl tv:text-foreground headset:text-base">
					This text is larger on a TV.
				</Text>
			</Card>
			{#if page.data.name}
				<Card title="Your name" description="The form saved {page.data.name}">
					<form method="POST" action="/form?/forget" class="mt-3" use:enhance>
						<Button type="submit" variant="outline">Forget it</Button>
					</form>
				</Card>
			{/if}
		</View>
	</ScrollView>
</View>
