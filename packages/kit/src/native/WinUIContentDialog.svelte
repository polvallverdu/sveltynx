<script>
	import { requireWinUI } from './winui-context.js';

	// ContentDialog over the window. `actions` are { label, role, onPress }: the first that isn't a
	// `cancel` is the primary (default) button, the next the secondary, and a `cancel` one the close
	// button, which Escape presses.
	let { presented = $bindable(false), title = '', message = '', actions = [], onDismiss } = $props();
	requireWinUI('ContentDialog');
	const named = $derived(actions.map(({ onPress, ...action }, index) => ({ ...action, id: String(index) })));
</script>

<native-winui-content-dialog
	{presented}
	{title}
	{message}
	actions={JSON.stringify(named)}
	style="position: absolute; width: 0; height: 0"
	onaction={(event) => actions[Number(event.detail.id)]?.onPress?.()}
	ondismiss={() => {
		presented = false;
		onDismiss?.();
	}}
/>
