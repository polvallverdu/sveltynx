<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { theme } from 'sveltynx/device';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import Segments from '#lib/components/ui/Segments.svelte';
	import { toast } from '#lib/components/ui/Toaster.svelte';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
</script>

<view class="flex h-full flex-col">
	<Header title="Settings" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-4 p-4">
			<Card title="Appearance">
				<Segments
					class="mt-3"
					items={looks}
					value={theme.choice}
					onchange={(choice) => (theme.choice = choice)}
				/>
			</Card>
			<Card title="Components" description="The parts that `sveltynx add` copies, on one page.">
				<Button href="/components" variant="outline" class="mt-3">Look at them</Button>
			</Card>
			<Card title="Try a long list" description="Adds 1,000 notes to your account.">
				<form
					method="POST"
					action="?/samples"
					class="mt-3"
					use:enhance={() =>
						async ({ result, update }) => {
							await update();
							if (result.type === 'success') toast(`Added ${result.data?.added} notes`);
						}}
				>
					<Button type="submit" variant="secondary">Add them</Button>
				</form>
			</Card>
			<Card title="Account" description="Signed in as {page.data.user?.name}">
				<form method="POST" action="?/signOut" class="mt-3" use:enhance>
					<Button type="submit" variant="outline">Sign out</Button>
				</form>
			</Card>
		</view>
	</scroll-view>
</view>
