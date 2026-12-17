<script>
	import { BARCODE_TYPES } from '../types.js';

	let {
		facing = 'back',
		active = true,
		enableTorch = false,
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
</script>

<native-camera
	{facing}
	{active}
	torch={enableTorch}
	barcode-types={types}
	class={className}
	{style}
	onscanned={(event) => onbarcodescanned?.(event.detail)}
	onready={() => oncameraready?.()}
	onfailed={(event) => onmounterror?.({ message: event.detail.message })}
/>
