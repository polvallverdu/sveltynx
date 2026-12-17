<script>
	let { value = $bindable(''), placeholder, onChangeText, onSubmitEditing, class: className = '', style = '' } = $props();
</script>

<input
	type="text"
	{value}
	{placeholder}
	class={className}
	style="height: 44px; font: inherit; {style}"
	oninput={(event) => {
		value = event.currentTarget.value;
		onChangeText?.(value);
	}}
	onkeydown={(event) => event.key === 'Enter' && onSubmitEditing?.(value)}
/>
