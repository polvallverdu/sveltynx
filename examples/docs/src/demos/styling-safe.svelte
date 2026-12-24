<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
</script>

<View class="screen flex flex-col px-6">
	<Text class="text-3xl font-bold text-foreground">Welcome</Text>
</View>

<style>
	.screen {
		padding-top: calc(var(--safe-top) + 72px);
	}
</style>
