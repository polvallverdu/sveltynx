<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { alert, confirm } from '@sveltynx/dialogs';
	import BackButton from '#lib/components/BackButton.svelte';
	import HikeView from '#lib/components/HikeView.svelte';
	import VoiceNote from '#lib/components/VoiceNote.svelte';
	import { deleteHike, HIKES, renameHike } from '#lib/db.ts';
	import { addressOf } from '#lib/files.ts';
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
		if (hike.published) {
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
			<BackButton class="absolute left-4 top-3 z-10" />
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
		<view class="flex flex-row px-5 lg:px-10">
			<a href="/hikes/{hike.id}/share" class="h-12 items-center justify-center bg-secondary px-6 active:opacity-80">
				<text class="font-sign text-xl text-secondary-foreground">{hike.published ? 'Published' : 'Share'}</text>
			</a>
		</view>
		{#if hike.notes.length}
			<view class="flex flex-col gap-3 px-5 lg:px-10">
				<text role="heading" aria-level="2" class="font-sign text-2xl text-foreground">Voice notes</text>
				{#each hike.notes as note (note.name)}
					<VoiceNote {note} />
				{/each}
			</view>
		{/if}
		{#snippet end()}
			<button class="mx-5 h-12 items-start justify-center active:opacity-70 lg:mx-10" ontap={remove}>
				<text class="font-strong text-base text-destructive">Delete hike</text>
			</button>
		{/snippet}
	</HikeView>
{/if}
