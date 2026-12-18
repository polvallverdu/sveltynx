<script lang="ts">
	import Header from '#lib/components/ui/Header.svelte';
	import Label from '../Label.svelte';
	import { loadedAt } from '../state.ts';
</script>

<view class="flex h-full flex-col">
	<Header title="Second screen" back="/hot-reload" />
	<view class="flex flex-col gap-3 p-4">
		<text class="text-sm text-muted-foreground">Loaded at {loadedAt}</text>
		<Label from={loadedAt} />
	</view>
</view>
