<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import Badge from '#lib/components/ui/Badge.svelte';
</script>

<View class="flex flex-row flex-wrap items-center gap-2 p-4">
	<Badge>New</Badge>
	<Badge variant="secondary">Draft</Badge>
	<Badge variant="destructive">Late</Badge>
	<Badge variant="outline">3</Badge>
</View>
