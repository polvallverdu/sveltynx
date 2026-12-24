<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import Avatar from '#lib/components/ui/Avatar.svelte';
</script>

<View class="flex flex-row items-center gap-3 p-4">
	<Avatar name="Ada Lovelace" src="/favicon.png" size="lg" />
	<Avatar name="Grace Hopper" />
	<Avatar name="Alan Turing" size="sm" />
</View>
