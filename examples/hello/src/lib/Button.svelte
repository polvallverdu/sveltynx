<script>
	import { Text, View } from '@sveltynx/kit/components';

	let { id, ontap, children } = $props();
</script>

<View class="button" {id} {ontap}>
	<Text class="label">{@render children()}</Text>
</View>

<style>
	.button {
		margin-top: 12px;
		padding: 14px;
		align-items: center;
		background-color: #ff3e00;
		border-radius: 10px;
	}
	.label {
		font-size: 16px;
		color: #ffffff;
	}
</style>
