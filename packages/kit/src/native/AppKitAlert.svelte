<script>
	import { requireAppKit } from './appkit-context.js';

	// NSAlert, as a sheet on the window. `actions` are { label, role, onPress }: the first that isn't a
	// `cancel` is the default button, a `destructive` one is drawn as such, and a `cancel` one answers
	// Escape. `variant` is `warning`, `informational` or `critical`.
	let { presented = $bindable(false), title = '', message = '', actions = [], variant = 'warning', onDismiss } = $props();
	requireAppKit('Alert');
	const named = $derived(actions.map(({ onPress, ...action }, index) => ({ ...action, id: String(index) })));
</script>

<native-appkit-alert
	{presented}
	{title}
	{message}
	{variant}
	actions={JSON.stringify(named)}
	style="position: absolute; width: 0; height: 0"
	onaction={(event) => actions[Number(event.detail.id)]?.onPress?.()}
	ondismiss={() => {
		presented = false;
		onDismiss?.();
	}}
/>
