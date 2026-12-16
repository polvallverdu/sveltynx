<script>
	let { id, ontap, children } = $props();
</script>

<view class="button" {id} {ontap}>
	<text class="label">{@render children()}</text>
</view>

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
