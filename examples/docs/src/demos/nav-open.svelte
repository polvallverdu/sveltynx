<script lang="ts">
	import { goto } from '$app/navigation';
	import Button from '#lib/components/ui/Button.svelte';
</script>

<view class="flex flex-col gap-3 p-4">
	<a href="/about"><text class="text-primary">A link</text></a>
	<Button ontap={() => goto('/settings')}>Open settings</Button>
	<Button variant="outline" ontap={() => goto('/about', { replaceState: true })}>
		Replace this screen
	</Button>
	<Button variant="ghost" ontap={() => history.back()}>Back</Button>
</view>
