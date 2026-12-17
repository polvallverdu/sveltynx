<script>
	import Node from './ComposeNode.svelte';

	// `value` is the day, as milliseconds since 1970 at midnight UTC.
	let { modifiers, visible = $bindable(true), value = $bindable(), onValueChange, onDismissRequest, ...props } = $props();
</script>

<Node
	kind="DatePickerDialog"
	props={{ ...props, visible, value }}
	{modifiers}
	ondismiss={() => {
		visible = false;
		onDismissRequest?.();
	}}
	onchange={(event) => {
		value = event.detail.value;
		visible = false;
		onValueChange?.(value);
	}}
/>
