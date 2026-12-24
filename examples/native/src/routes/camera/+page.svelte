<script lang="ts">
	import * as Camera from '@sveltynx/camera';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text, View } from '@sveltynx/kit/components';
	import { equal, fails } from '#lib/checks.ts';
	import codes from './codes.png';

	let isOpen = $state(false);
	let active = $state(true);
	let facing = $state<Camera.CameraType>('back');
	let enableTorch = $state(false);
	let isReading = $state(true);
	let found = $state.raw<Camera.BarcodeScanningResult>();
	let said = $state('The camera is closed');
	let count = 0;

	function note(text: string) {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	}
	async function open() {
		const permission = await Camera.requestCameraPermissionsAsync();
		note(`permission ${JSON.stringify(permission)}`);
		isOpen = true;
	}
	function scanned(code: Camera.BarcodeScanningResult) {
		found = code;
		note(`scanned ${++count} ${JSON.stringify(code)}`);
	}

	const inPicture: [Camera.BarcodeType, string][] = [
		['aztec', 'aztec'],
		['code128', 'code 128'],
		['datamatrix', 'data matrix'],
		['ean13', '4006381333931'],
		['ean8', '96385074'],
		['pdf417', 'pdf 417'],
		['qr', 'http://192.168.1.137:5173'],
		['upc_a', '036000291452']
	];
	const checks = {
		'says what the app may do': async () => {
			const { status, granted, canAskAgain } = await Camera.getCameraPermissionsAsync();
			equal(['granted', 'undetermined', 'denied'].includes(status), true);
			// iOS and browsers ask once.
			const mayAsk = device.platform === 'android' || status !== 'denied';
			equal([granted, status === 'denied' && canAskAgain && !mayAsk], [status === 'granted', false]);
		},
		'reads the QR code in a picture': async () => {
			const [code, ...others] = await Camera.scanFromURLAsync(codes);
			equal([code?.type, code?.data, others.length], ['qr', 'http://192.168.1.137:5173', 0]);
			const { origin, size } = code.bounds;
			const off = [origin.x - 30, origin.y - 30, size.width - 125, size.height - 125];
			if (off.some((pixels) => Math.abs(pixels) > 6)) throw new Error(`it is at ${JSON.stringify(code.bounds)}`);
			equal(code.cornerPoints.length, 4);
		},
		'reads every type': async () => {
			const types = inPicture.map(([type]) => type);
			const all = await Camera.scanFromURLAsync(codes, types);
			equal(all.map(({ type, data }) => `${type} ${data}`).sort(), inPicture.map((pair) => pair.join(' ')).sort());
		},
		'fails for what is no picture': async () => {
			await fails(() => Camera.scanFromURLAsync('file:///nowhere.png'), /nowhere/);
		}
	};
</script>

<Checks title="camera" {checks}>
	{#if isOpen}
		<View class="relative h-96 w-full overflow-hidden rounded-xl">
			<Camera.CameraView
				class="h-96 w-full"
				{active}
				{facing}
				{enableTorch}
				barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13'] }}
				onbarcodescanned={isReading ? scanned : undefined}
				oncameraready={() => note('ready')}
				onmounterror={({ message }) => note(`error ${message}`)}
			/>
			{#if found}
				<View
					class="absolute border-2 border-primary"
					style="left: {found.bounds.origin.x}px; top: {found.bounds.origin.y}px; width: {found.bounds
						.size.width}px; height: {found.bounds.size.height}px;"
				/>
			{/if}
		</View>
		<View class="flex flex-row flex-wrap gap-2">
			<Button variant="outline" ontap={() => (active = !active)}>{active ? 'Turn off' : 'Turn on'}</Button>
			<Button variant="outline" ontap={() => (facing = facing === 'back' ? 'front' : 'back')}>
				{facing === 'back' ? 'Front camera' : 'Back camera'}
			</Button>
			<Button variant="outline" ontap={() => (enableTorch = !enableTorch)}>Light</Button>
			<Button variant="outline" ontap={() => (isReading = !isReading)}>{isReading ? 'Stop reading' : 'Read'}</Button>
			<Button variant="outline" ontap={() => (isOpen = false)}>Close</Button>
			<Button variant="outline" href="/element">Another page</Button>
		</View>
	{:else}
		<Button ontap={open}>Open the camera</Button>
	{/if}
	<Text class="text-sm text-foreground">{said}</Text>
</Checks>
