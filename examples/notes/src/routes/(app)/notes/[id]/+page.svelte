<script lang="ts">
	import { Button, Header, Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import { onDestroy, untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { getApp, reasonOf } from '#lib/app.svelte.ts';
	import Editor from '#lib/components/Editor.svelte';
	import { blank, type Outbox } from '#lib/outbox.ts';
	import { getNote } from '#lib/notes.remote.ts';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const { outbox } = getApp();

	// If another device wrote in the note too, the editor goes on with its twin, and the address follows.
	let last: ReturnType<Outbox['open']> | undefined;
	const opened = $derived.by(() => {
		const { id } = params;
		if (untrack(() => last?.id) !== id) {
			last?.close();
			last = outbox?.open(id);
		}
		return last;
	});
	const id = $derived(opened?.id ?? params.id);
	$effect(() => {
		if (id !== untrack(() => params.id)) void goto(`/notes/${id}`, { replace: true });
	});
	onDestroy(() => last?.close());
	// SvelteKit may still have the answer from when the note was open before.
	afterNavigate(({ from }) => {
		if (from && answer?.current !== undefined) answer.refresh().catch(() => {});
	});
	const isNew = $derived(page.url.searchParams.has('new'));
	const local = $derived(outbox?.get(id));
	const answer = $derived(isNew ? undefined : getNote(id));

	$effect(() => {
		if (answer?.current) outbox?.see(answer.current);
		else if (answer?.current === null) outbox?.gone(id);
	});
</script>

{#snippet missing(title: string, text: string, retry?: () => void)}
	<Header {title} back="/" />
	<View class="flex flex-1 flex-row">
		<View class="w-16 shrink-0 border-r border-margin"></View>
		<View class="flex flex-1 flex-col items-start gap-4 px-4 pt-6">
			<Text class="text-lg text-foreground">{text}</Text>
			{#if retry}<Button variant="outline" ontap={retry}>Try again</Button>{/if}
		</View>
	</View>
{/snippet}

{#snippet waiting()}
	<Header title="" back="/" />
	<View class="flex flex-1 flex-row"><View class="w-16 shrink-0 border-r border-margin"></View></View>
{/snippet}

<View
	class="flex h-full min-h-0 flex-col bg-background"
	style="view-transition-name: {device.window.width < 768 ? `note-${id}` : 'none'}"
>
	{#if local || isNew}
		{#key opened}<Editor note={local ?? blank(id)} isFresh={isNew && !local} />{/key}
	{:else}
		<!-- A website's server waits for the note. In the app the page opens before it. -->
		<svelte:boundary pending={device.platform === 'web' ? undefined : waiting}>
			{@const note = await getNote(id)}
			{#if note}
				<Editor {note} />
			{:else}
				{@render missing('Not here', 'There is no such note. It may have been deleted.')}
			{/if}
			{#snippet failed(error, reset)}
				{@render missing('Not on this device', `${reasonOf(error).message}, and this note was not open here before.`, reset)}
			{/snippet}
		</svelte:boundary>
	{/if}
</View>
