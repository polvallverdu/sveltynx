<!-- For who opens the website for the first time: what this is, and something to do. The app has none of it. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { Text, View } from '@sveltynx/kit/components';
	import { recorder } from '#lib/recorder.svelte.ts';
	import Sign from './Sign.svelte';

	let { class: className = '' }: { class?: string } = $props();

	async function simulate() {
		if (recorder.status === 'idle') await recorder.start({ simulated: true });
		await goto('/record');
	}
</script>

<View class="flex flex-col gap-6 border-b border-border pb-8 pt-2 lg:flex-row lg:items-end lg:justify-between lg:gap-16 lg:pb-10 lg:pt-6 {className}">
	<View class="flex flex-col gap-1 lg:max-w-[620px]">
		<Text role="heading" aria-level="1" class="font-sign text-[42px] leading-[52px] text-foreground lg:text-[56px] lg:leading-[68px]">
			A journal of your hikes
		</Text>
		<Text class="text-lg text-muted-foreground">
			Trails is one app for Android, iOS and the web, from the same code. Here it runs in your browser, without an account,
			and what you record stays in it. The hikes below are examples.
		</Text>
	</View>
	<View class="flex flex-col gap-2 lg:w-[380px] lg:shrink-0">
		<button class="active:opacity-80" ontap={simulate}>
			<Sign class="h-14"><Text class="font-sign text-2xl text-primary-foreground">Simulate a hike</Text></Sign>
		</button>
		<Text class="text-base text-muted-foreground">A made-up walk above Barcelona, 60 times as fast.</Text>
	</View>
</View>
