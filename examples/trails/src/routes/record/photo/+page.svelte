<script lang="ts">
	import { CameraView, requestCameraPermissionsAsync } from '@sveltynx/camera';
	import BackButton from '#lib/components/BackButton.svelte';
	import { recorder } from '#lib/recorder.svelte.ts';
	import { onMount } from 'svelte';

	let camera = $state<ReturnType<typeof CameraView>>();
	let allowed = $state<boolean>();
	let isReady = $state(false);
	let problem = $state('');

	onMount(async () => {
		allowed = (await requestCameraPermissionsAsync()).granted;
	});

	async function take() {
		if (!camera || !isReady) return;
		isReady = false;
		const { uri } = await camera.takePictureAsync({ quality: 0.8 });
		await recorder.add('photo', uri);
		history.back();
	}
</script>

<svelte:head><title>Photo · Trails</title></svelte:head>

<view class="relative h-full bg-black">
	{#if allowed}
		<CameraView
			bind:this={camera}
			class="h-full w-full"
			oncameraready={() => (isReady = true)}
			onmounterror={({ message }) => (problem = message)}
		/>
	{/if}
	{#if allowed === false || problem}
		<view class="absolute bottom-0 left-0 right-0 top-0 flex flex-col items-center justify-center px-10">
			<text class="text-center text-lg text-white">{problem || 'Allow the camera in the settings to take photos of your hike.'}</text>
		</view>
	{/if}
	<BackButton class="absolute left-4 top-3 z-10" />
	<view class="absolute bottom-0 left-0 right-0 flex flex-col items-center pb-[calc(32px+var(--safe-bottom))]">
		<button
			aria-label="Take the photo"
			disabled={!isReady}
			class="h-20 w-20 items-center justify-center rounded-full border-4 border-white active:opacity-70 {isReady ? '' : 'opacity-40'}"
			ontap={take}
		>
			<view class="h-16 w-16 rounded-full bg-primary"></view>
		</button>
	</view>
</view>
