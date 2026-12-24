<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { alert, confirm } from '@sveltynx/dialogs';
	import { Header, Text, View } from '@sveltynx/kit/components';
	import HikeView from '#lib/components/HikeView.svelte';
	import VoiceNote from '#lib/components/VoiceNote.svelte';
	import { deleteHike, HIKES, renameHike } from '#lib/db.ts';
	import { addressOf } from '#lib/files.ts';
	import { isOnline } from '#lib/publish.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const hike = $derived(data.hike);
	let title = $derived(data.hike?.title ?? '');

	async function rename() {
		if (!hike) return;
		if (!title.trim()) title = hike.title;
		else if (title !== hike.title) {
			await renameHike(hike.id, title.trim());
			await invalidate(HIKES);
		}
	}

	async function remove() {
		if (!hike) return;
		if (isOnline(hike.published)) {
			// Its key goes with the hike, and nobody else can take the page down.
			await alert('This hike is on the website', 'Take it down first. Nobody could do that later.');
			return goto(`/hikes/${hike.id}/share`);
		}
		const sure = await confirm('Delete this hike?', `${hike.title} goes from this journal for good.`, {
			ok: 'Delete',
			destructive: true
		});
		if (!sure) return;
		await deleteHike(hike);
		await goto('/', { replace: true });
		await invalidate(HIKES);
	}
</script>

<svelte:head><title>{title || 'Hike'} · Trails</title></svelte:head>

{#if hike}
	<HikeView {hike} {addressOf}>
		{#snippet over()}
			<Header title={hike.title} back="/" transparent />
		{/snippet}
		{#snippet heading()}
			<input
				bind:value={title}
				onblur={rename}
				onconfirm={rename}
				aria-label="Title"
				class="h-12 font-sign text-[8.3vw] text-foreground sm:text-[34px]"
			/>
		{/snippet}
		<View class="flex flex-row px-5 lg:px-10">
			<a href="/hikes/{hike.id}/share" class="h-12 items-center justify-center bg-secondary px-6 active:opacity-80">
				<Text class="font-sign text-xl text-secondary-foreground">{isOnline(hike.published) ? 'Published' : 'Share'}</Text>
			</a>
		</View>
		{#if hike.notes.length}
			<View class="flex flex-col gap-3 px-5 lg:px-10">
				<Text role="heading" aria-level="2" class="font-sign text-2xl text-foreground">Voice notes</Text>
				{#each hike.notes as note (note.name)}
					<VoiceNote {note} />
				{/each}
			</View>
		{/if}
		{#snippet end()}
			<button class="mx-5 h-12 items-start justify-center active:opacity-70 lg:mx-10" ontap={remove}>
				<Text class="font-strong text-base text-destructive">Delete hike</Text>
			</button>
		{/snippet}
	</HikeView>
{/if}
