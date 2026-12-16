<script lang="ts">
	import { enhance } from '$app/forms';
	import { Icon } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import { trash } from '#lib/icons.ts';
	import { when } from '#lib/dates.ts';
	import NoteForm from '#lib/NoteForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let asking = $state(false);
</script>

<view class="flex h-full flex-col">
	<Header title="Note" back="/">
		{#snippet actions()}
			<Button size="icon" variant="ghost" aria-label="Delete" ontap={() => (asking = true)}>
				{#snippet icon()}<Icon path={trash} class="text-destructive" />{/snippet}
			</Button>
		{/snippet}
	</Header>
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<NoteForm note={data.note} {form} />
		<text class="px-4 text-sm text-muted-foreground">Last change: {when(data.note.changed)}</text>
	</scroll-view>
</view>

<Dialog bind:open={asking} title="Delete this note?" description="It cannot be brought back.">
	{#snippet actions(close)}
		<Button variant="ghost" ontap={close}>Keep it</Button>
		<form method="POST" action="?/remove" use:enhance>
			<Button type="submit" variant="destructive">Delete</Button>
		</form>
	{/snippet}
</Dialog>
