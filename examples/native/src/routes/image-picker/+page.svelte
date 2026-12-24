<script lang="ts">
	import { File } from '@sveltynx/file-system';
	import * as ImagePicker from '@sveltynx/image-picker';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Image, Text, View } from '@sveltynx/kit/components';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	let assets = $state.raw<ImagePicker.ImagePickerAsset[]>([]);
	let said = $state('Nothing picked yet');

	function note(text: string) {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	}
	async function show(body: () => Promise<ImagePicker.ImagePickerResult>) {
		try {
			const result = await body();
			assets = result.assets ?? [];
			const about = assets.map(({ base64, exif, ...asset }) => ({
				...asset,
				base64: base64?.length,
				exif: exif && Object.keys(exif).length
			}));
			note(result.canceled ? 'canceled' : JSON.stringify(about));
		} catch (error) {
			note(String(error));
		}
	}
	async function upload() {
		try {
			const body = new FormData();
			for (const { uri, fileName, mimeType, file } of assets) {
				body.append('photo', file ?? { uri, name: fileName ?? 'photo', type: mimeType });
			}
			const response = await fetch('/api/upload', { method: 'POST', body });
			const { photo } = (await response.json()).fields;
			const last = assets.at(-1);
			let isSame = photo.size === last?.fileSize;
			if (last && !last.file) isSame &&= photo.sha256 === (await new File(last.uri).digest('SHA-256'));
			note(`upload ${isSame ? 'ok' : 'FAIL'} ${JSON.stringify(photo)}`);
		} catch (error) {
			note(String(error));
		}
	}

	const checks = {
		'the permission classes give the same as the functions': async () => {
			const permission0 = new ImagePicker.CameraPermission();
			equal(permission0.current, null);
			const permission1 = new ImagePicker.MediaLibraryPermission(true);
			equal(permission1.current, null);
			const stop = $effect.root(() => {
				$effect(() => {
					void permission0.current;
					void permission1.current;
				});
			});
			try {
				await waitFor('the permission 0', () => permission0.current);
				const answer0 = await ImagePicker.getCameraPermissionsAsync();
				equal(permission0.current, answer0);
				equal(permission0.granted, answer0.granted);
				await waitFor('the permission 1', () => permission1.current);
				const answer1 = await ImagePicker.getMediaLibraryPermissionsAsync(true);
				equal(permission1.current, answer1);
				equal(permission1.granted, answer1.granted);
			} finally {
				stop();
			}
		},
		'says what the app may do': async () => {
			const { status, granted, canAskAgain } = await ImagePicker.getCameraPermissionsAsync();
			equal(['granted', 'undetermined', 'denied'].includes(status), true);
			// iOS asks once.
			const mayAsk = device.platform !== 'ios' || status !== 'denied';
			equal([granted, canAskAgain], [status === 'granted', mayAsk]);
			equal(typeof (await ImagePicker.getMediaLibraryPermissionsAsync()).granted, 'boolean');
		},
		'refuses wrong options': async () => {
			const open = ImagePicker.launchImageLibraryAsync;
			await fails(() => open({ quality: 2 }), /quality/);
			await fails(() => open({ mediaTypes: [] }), /mediaTypes/);
			await fails(() => open({ allowsEditing: true, allowsMultipleSelection: true }), /allowsEditing/);
			if (device.platform !== 'ios') await fails(() => open({ allowsEditing: true }), /iOS|Android|browser/);
		}
	};
</script>

<Checks title="image-picker" {checks}>
	<Button ontap={() => show(() => ImagePicker.launchImageLibraryAsync({ exif: true, base64: true }))}>
		Pick a photo
	</Button>
	<Button
		variant="outline"
		ontap={() =>
			show(() =>
				ImagePicker.launchImageLibraryAsync({
					mediaTypes: ['images', 'videos'],
					allowsMultipleSelection: true,
					quality: 0.5
				})
			)}
	>
		Pick several
	</Button>
	{#if device.platform === 'ios'}
		<Button
			variant="outline"
			ontap={() => show(() => ImagePicker.launchImageLibraryAsync({ allowsEditing: true, exif: true }))}
		>
			Pick and crop
		</Button>
	{/if}
	<Button variant="outline" ontap={() => show(() => ImagePicker.launchCameraAsync({ quality: 0.8 }))}>
		Take a photo
	</Button>
	<Button variant="secondary" disabled={!assets.length} ontap={upload}>Upload</Button>
	<View class="flex flex-row flex-wrap gap-2">
		{#each assets as asset (asset.uri)}
			<Image src={asset.uri} mode="aspectFit" class="h-40 w-40 bg-secondary" />
		{/each}
	</View>
	<Text class="text-sm text-foreground">{said}</Text>
</Checks>
