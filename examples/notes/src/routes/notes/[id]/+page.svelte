<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import { trash } from '#lib/icons.ts';
	import { when } from '#lib/dates.ts';
	import NoteForm from '#lib/NoteForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let asking = $state(false);
</script>

<View class="flex h-full flex-col">
	<Header
		title="Note"
		back="/"
		items={[{ label: 'Delete', icon: trash, systemImage: 'trash', destructive: true, onPress: () => (asking = true) }]}
	/>
	<ScrollView class="flex-1">
		<NoteForm note={data.note} {form} />
		<Text class="mx-auto w-full max-w-2xl px-4 text-sm text-muted-foreground">Last change: {when(data.note.changed)}</Text>
	</ScrollView>
</View>

<Dialog bind:open={asking} title="Delete this note?" description="It cannot be brought back.">
	{#snippet actions(close)}
		<Button variant="ghost" ontap={close}>Keep it</Button>
		<form method="POST" action="?/remove" use:enhance>
			<Button type="submit" variant="destructive">Delete</Button>
		</form>
	{/snippet}
</Dialog>
