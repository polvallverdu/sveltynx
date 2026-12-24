<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
</script>

<View class="flex flex-row items-center gap-3 p-4">
	<Skeleton class="h-12 w-12 rounded-full" />
	<View class="flex flex-1 flex-col gap-2">
		<Skeleton class="h-4 w-full" />
		<Skeleton class="h-4 w-24" />
	</View>
</View>
