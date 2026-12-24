<script lang="ts">
	import { Header, Text, View } from '@sveltynx/kit/components';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<View class="flex h-full flex-col">
	<Header title={data.row.title} back="/list" />
	<Text class="p-4 text-base text-muted-foreground">{data.row.changed.toDateString()}</Text>
</View>
