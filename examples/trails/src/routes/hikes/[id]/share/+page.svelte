<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { alert } from '@sveltynx/dialogs';
	import { isAvailableAsync, Share } from '@sveltynx/sharing';
	import { device } from 'sveltynx/device';
	import Header from '#lib/components/ui/Header.svelte';
	import Sign from '#lib/components/Sign.svelte';
	import StatusBar from '#lib/components/StatusBar.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { HIKES, setPublished } from '#lib/db.ts';
	import { addressOf } from '#lib/files.ts';
	import { distance, inWords } from '#lib/format.ts';
	import { sendGpx } from '#lib/gpx.ts';
	import RouteMap from '#lib/map/RouteMap.svelte';
	import { HIDDEN, toPublish, withoutEnds } from '#lib/publish.ts';
	import { samples } from '#lib/samples/photos.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const hike = $derived(data.hike);
	const published = $derived(hike?.published);
	let hidesEnds = $derived(published?.hidesEnds ?? true);
	let isBusy = $state(false);

	/** What others will see. */
	const shown = $derived(hike && (hidesEnds ? withoutEnds(hike) : hike));

	const publish: SubmitFunction = async ({ action, formData, cancel }) => {
		if (!hike || !shown) return cancel();
		isBusy = true;
		// The names on the phone say nothing to others.
		const names = shown.photos.map(({ name }, index) => (samples[name] ? name : `photo-${index + 1}.jpg`));
		const photos = shown.photos.map((photo, index) => ({ ...photo, name: names[index] ?? '' }));
		formData.set('hike', JSON.stringify(toPublish({ ...shown, title: hike.title, photos })));
		for (const [index, { name }] of shown.photos.entries()) {
			if (!samples[name]) formData.set(names[index] ?? '', await fileOf(addressOf(name)));
		}
		return async ({ result }) => {
			isBusy = false;
			if (result.type !== 'success') return explain(result);
			const { id, key } = result.data as { id: string; key: string };
			await setPublished(hike.id, { id, key, url: `${action.origin}/h/${id}`, hidesEnds });
			await invalidate(HIKES);
		};
	};

	const remove: SubmitFunction = () => {
		isBusy = true;
		return async ({ result }) => {
			isBusy = false;
			if (!hike) return;
			if (result.type !== 'success') return explain(result);
			await setPublished(hike.id);
			await invalidate(HIKES);
		};
	};

	/** The phone sends a file by its address, and a browser by what is in it. */
	const fileOf = async (uri: string) =>
		device.platform === 'web' ? (await fetch(uri)).blob() : ({ uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);

	async function explain(result: { type: string; data?: Record<string, unknown>; error?: { message?: string } }) {
		const why = result.data?.error ?? 'The website could not be reached. Try again with a connection.';
		await alert('That did not work', String(why));
	}

	async function send(url: string) {
		if (await isAvailableAsync()) return void (await Share.share({ url, message: hike?.title ?? '' }));
		// Most browsers on a computer have nothing to share with.
		await navigator.clipboard.writeText(url);
		await alert('The link is copied');
	}
</script>

<svelte:head><title>Share · Trails</title></svelte:head>

{#snippet quiet(label: string)}
	<view class="h-14 flex items-center justify-center bg-secondary">
		<text class="font-sign text-2xl text-secondary-foreground">{label}</text>
	</view>
{/snippet}

{#if hike}
	<view class="relative h-full">
		<StatusBar />
		<Header title="Share" back="/hikes/{hike.id}" transparent />
		<scroll-view scroll-orientation="vertical" class="h-full">
			<view class="flex flex-col lg:h-screen lg:flex-row">
				<RouteMap
					points={(shown ?? hike).points}
					photos={(shown ?? hike).photos}
					still={device.platform !== 'web'}
					padding={{ top: device.safeArea.top }}
					class="h-[300px] w-full lg:h-full lg:flex-1"
				/>
				<view class="flex flex-col gap-6 px-5 pb-12 pt-6 lg:h-full lg:w-[520px] lg:justify-center lg:overflow-y-auto lg:px-10">
					<view class="flex flex-col gap-1">
						<text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">
							{published ? 'Anyone with the link can see this hike' : 'Publish this hike'}
						</text>
						<text class="text-base text-muted-foreground">
							{#if published}
								{published.url}
							{:else}
								It gets a page on the website. Anyone with the link can see the route, the times and the photos. You can take it down again.
							{/if}
						</text>
					</view>

					{#if published}
						<button class="active:opacity-80" ontap={() => send(published.url)}>
							<Sign class="h-14"><text class="font-sign text-2xl text-primary-foreground">Send the link</text></Sign>
						</button>
					{/if}

					<view class="flex flex-col gap-1">
						<Switch bind:checked={hidesEnds} label="Hide the start and the end" />
						<text class="text-base text-muted-foreground">
							{#if !hidesEnds}
								Everyone with the link sees where it starts and ends.
							{:else if shown}
								What is less than {inWords(distance(HIDDEN))} from the start or the end, photos too, stays on this {device.platform === 'web' ? 'computer' : 'phone'}, as many hikes start at home.
							{:else}
								This hike is too short for that: nothing would be left to show.
							{/if}
						</text>
					</view>

					<view class="flex flex-col gap-3">
						<form method="POST" action="/h?/publish" enctype="multipart/form-data" use:enhance={publish}>
							{#if published}
								<!-- With these the website changes the page that is there. -->
								<input type="hidden" name="id" value={published.id} />
								<input type="hidden" name="key" value={published.key} />
							{/if}
							<button type="submit" disabled={isBusy || !shown} class="active:opacity-80 {shown ? '' : 'opacity-40'}">
								{#if published}
									{@render quiet('Publish again')}
								{:else}
									<Sign class="h-14"><text class="font-sign text-2xl text-primary-foreground">{isBusy ? 'Publishing' : 'Publish'}</text></Sign>
								{/if}
							</button>
						</form>
						{#if published}
							<form method="POST" action="/h?/remove" use:enhance={remove}>
								<input type="hidden" name="id" value={published.id} />
								<input type="hidden" name="key" value={published.key} />
								<button type="submit" disabled={isBusy} class="active:opacity-80">{@render quiet('Take it down')}</button>
							</form>
						{/if}
					</view>

					<view class="flex flex-col gap-3 border-t border-border pt-6">
						<text class="text-base text-muted-foreground">Or send the whole route as a GPX file, which other hiking apps and watches read.</text>
						<button class="active:opacity-80" ontap={() => sendGpx(hike)}>{@render quiet('Send a GPX file')}</button>
					</view>
				</view>
			</view>
		</scroll-view>
	</view>
{/if}
