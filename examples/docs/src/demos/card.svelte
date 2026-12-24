<script lang="ts">
	import { Button } from '@sveltynx/kit/components';
	import Card from '#lib/components/ui/Card.svelte';
</script>

<view class="flex flex-col gap-4 p-4">
	<Card title="Appearance" description="Light, dark, or what the phone says." />
	<Card title="Account">
		<Button class="mt-3" variant="outline">Sign out</Button>
	</Card>
</view>
