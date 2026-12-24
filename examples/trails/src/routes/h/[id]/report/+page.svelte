<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { Header, ScrollView, Select, Text, View } from '@sveltynx/kit/components';
	import { REASONS, type Reason } from '#lib/publish.ts';
	import Sign from '#lib/components/Sign.svelte';
	import type { PageProps } from './$types';

	let { params, form }: PageProps = $props();

	let reason = $state<Reason>('private');
	let isBusy = $state(false);

	const send: SubmitFunction = () => {
		isBusy = true;
		return async ({ update }) => {
			await update({ reset: false });
			isBusy = false;
		};
	};
</script>

<svelte:head>
	<title>Report a hike · Trails</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<View class="flex h-full flex-col">
	<Header title="Report" back="/h/{params.id}" class="border-b border-border px-5 lg:px-[max(2rem,calc(50vw-20rem))]" />
	<ScrollView class="min-h-0 flex-1">
		<View class="mx-auto flex w-full flex-col gap-6 px-5 pb-12 pt-6 lg:max-w-2xl lg:px-8">
			{#if form && 'sent' in form}
				<Text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">Thank you</Text>
				<Text class="text-lg text-muted-foreground">Once a few people have reported a hike, nobody sees its page any more.</Text>
			{:else}
				<View class="flex flex-col gap-1">
					<Text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">What is wrong with this hike?</Text>
					<Text class="text-base text-muted-foreground">
						Anyone can publish here without an account. Your report has no name, and the hiker does not hear of it.
					</Text>
				</View>
				<form method="POST" use:enhance={send} class="flex flex-col gap-6">
					<Select name="reason" label="Reason" items={REASONS} bind:value={reason} />
					{#if form && 'error' in form}<Text class="text-base text-destructive">{form.error}</Text>{/if}
					<button type="submit" disabled={isBusy} class="active:opacity-80">
						<Sign class="h-14"><Text class="font-sign text-2xl text-primary-foreground">{isBusy ? 'Sending' : 'Send the report'}</Text></Sign>
					</button>
				</form>
			{/if}
		</View>
	</ScrollView>
</View>
