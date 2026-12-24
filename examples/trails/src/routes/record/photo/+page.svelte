<script lang="ts">
	import { CameraView, requestCameraPermissionsAsync } from '@sveltynx/camera';
	import { alert } from '@sveltynx/dialogs';
	import { Header, Text, View } from '@sveltynx/kit/components';
	import Sign from '#lib/components/Sign.svelte';
	import StatusBar from '#lib/components/StatusBar.svelte';
	import { recorder } from '#lib/recorder.svelte.ts';
	import { onMount } from 'svelte';
	import { device, openSettings } from 'sveltynx/device';

	let camera = $state<ReturnType<typeof CameraView>>();
	let allowed = $state<boolean>();
	let isReady = $state(false);
	let problem = $state('');

	async function ask() {
		allowed = (await requestCameraPermissionsAsync()).granted;
	}
	onMount(ask);

	/** The phone may not ask again, and the settings always can. */
	async function allow() {
		if (await openSettings()) await ask();
	}

	async function take() {
		if (!camera || !isReady) return;
		isReady = false;
		try {
			// Large enough for a tablet, and small enough to publish twenty of them.
			const { uri } = await camera.takePictureAsync({ quality: 0.8, maxSize: 1600 });
			await recorder.add('photo', uri);
			history.back();
		} catch (error) {
			console.error(error);
			await alert('No photo', 'The camera did not answer. Try again.');
			isReady = true;
		}
	}
</script>

<svelte:head><title>Photo · Trails</title></svelte:head>

<View class="relative h-full bg-black">
	{#if allowed}
		<CameraView
			bind:this={camera}
			class="h-full w-full"
			oncameraready={() => (isReady = true)}
			onmounterror={({ message }) => (problem = message)}
		/>
	{/if}
	{#if allowed === false || problem}
		<View class="absolute bottom-0 left-0 right-0 top-0 flex flex-col items-center justify-center gap-6 px-10">
			<Text class="text-center text-lg text-white">{problem || 'Allow the camera to take photos of your hike.'}</Text>
			{#if !problem && device.platform !== 'web'}
				<button class="active:opacity-80" ontap={allow}>
					<Sign class="h-14"><Text class="font-sign text-2xl text-primary-foreground">Open settings</Text></Sign>
				</button>
			{/if}
		</View>
	{/if}
	<StatusBar />
	<Header title="Photo" back="/record" transparent tint="#ffffff" />
	{#if allowed && !problem}
		<View class="absolute bottom-0 left-0 right-0 flex flex-col items-center pb-[calc(32px+var(--safe-bottom))]">
			<button
				aria-label="Take the photo"
				disabled={!isReady}
				class="h-20 w-20 items-center justify-center rounded-full border-4 border-white active:opacity-70 {isReady ? '' : 'opacity-40'}"
				ontap={take}
			>
				<View class="h-16 w-16 rounded-full bg-primary" />
			</button>
		</View>
	{/if}
</View>
