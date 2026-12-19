<script>
	import { requireAppKit } from './appkit-context.js';

	// A separator NSBox: the system's hairline between groups.
	let { class: className = '', style = '' } = $props();
	requireAppKit('Separator');
</script>

<native-appkit-separator class={className} style="align-self: stretch; height: 1px; flex-shrink: 0; {style}" />
