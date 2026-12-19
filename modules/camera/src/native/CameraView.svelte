<script>
	import { device } from 'sveltynx/device';
	import { elementId, nativeModule, NativeError } from 'sveltynx/module';
	import { BARCODE_TYPES } from '../types.js';

	let {
		facing = 'back',
		active = true,
		enableTorch = false,
		zoom = 0,
		flash = 'off',
		mode = 'picture',
		videoQuality,
		mute = false,
		frameProcessor,
		onframeresult,
		barcodeScannerSettings,
		onbarcodescanned,
		oncameraready,
		onmounterror,
		class: className = '',
		style = ''
	} = $props();

	// Nobody listens, so nobody has to look.
	const types = $derived(
		onbarcodescanned ? (barcodeScannerSettings?.barcodeTypes ?? BARCODE_TYPES).join(',') : null
	);

	let element = $state.raw();
	const camera = nativeModule('Camera');
	const run = (method, ...args) => {
		if (!element) return Promise.reject(new Error('The view is not on the page yet'));
		return camera.callAsync(method, elementId(element), ...args);
	};
	const runMedia = async (method, options = {}) => {
		if (!device.hasDesktopElement('native-camera') || !element) return run(method, options);
		const result = await element.invoke(method, options);
		if (result.error) throw new NativeError(result.error.code, result.error.message);
		return result.value;
	};
	export const takePictureAsync = (options = {}) => runMedia('takePicture', options);
	export const recordAsync = (options = {}) => runMedia('record', options);
	export const stopRecording = () => device.hasDesktopElement('native-camera') && element
		? element.invoke('stopRecording').then(() => {})
		: run('stopRecording');
	export const focusAsync = ({ x, y }) =>
		device.hasDesktopElement('native-camera') && element
			? element.invoke('focusCamera', { x, y })
			: run('focus', x, y);
</script>

<native-camera
	bind:this={element}
	{facing}
	{active}
	torch={enableTorch}
	{zoom}
	{flash}
	{mode}
	video-quality={videoQuality}
	{mute}
	frame-processor={frameProcessor}
	barcode-types={types}
	class={className}
	{style}
	onscanned={(event) => onbarcodescanned?.(event.detail)}
	onframeresult={(event) => onframeresult?.(event.detail)}
	onready={() => oncameraready?.()}
	onfailed={(event) => onmounterror?.({ message: event.detail.message })}
/>
