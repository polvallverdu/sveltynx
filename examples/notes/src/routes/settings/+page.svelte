<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { theme } from 'sveltynx/device';
	import { Button, Header, ScrollView, Segments, View } from '@sveltynx/kit/components';
	import Card from '#lib/components/ui/Card.svelte';
	import { toast } from '#lib/components/ui/Toaster.svelte';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
</script>

<View class="flex h-full flex-col">
	<Header title="Settings" />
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
		</View>
	</ScrollView>
</View>
