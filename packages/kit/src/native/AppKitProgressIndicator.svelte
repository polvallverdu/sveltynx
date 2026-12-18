<script>
	import { requireAppKit } from './appkit-context.js';

	// NSProgressIndicator. `value` from 0 to 1, or none while it cannot tell: then it sweeps or spins.
	let { value, variant = 'bar', size = 'regular', label = '', class: className = '', style = '' } = $props();
	requireAppKit('ProgressIndicator');
	const spinner = $derived({ small: 16, regular: 32, large: 48 }[size] ?? 32);
</script>

<native-appkit-progress-indicator
	value={value ?? -1}
	{variant}
	{label}
	class={className}
	style="{variant === 'spinner' ? `width: ${spinner}px; height: ${spinner}px; flex-shrink: 0` : 'height: 20px; align-self: stretch'}; {style}"
/>
