<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
</script>

<View class="box">
	<Text class="label">A plain class</Text>
</View>

<style>
	.box {
		margin: 16px;
		padding: 16px;
		border-radius: 12px;
		background-color: var(--card);
	}
	.label {
		color: var(--foreground);
		font-size: 18px;
	}
</style>
