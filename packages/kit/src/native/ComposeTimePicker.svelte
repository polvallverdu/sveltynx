<script>
	import Node from './ComposeNode.svelte';

	let { modifiers, hour = $bindable(0), minute = $bindable(0), onValueChange, ...props } = $props();
</script>

<Node
	kind="TimePicker"
	props={{ ...props, hour, minute }}
	{modifiers}
	onchange={(event) => {
		hour = event.detail.hour;
		minute = event.detail.minute;
		onValueChange?.({ hour, minute });
	}}
/>
