<script lang="ts">
	import { Icon } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';

	const plus = ['M12 5v14', 'M5 12h14'];
</script>

<view class="flex flex-col">
	<Header title="Notes">
		{#snippet actions()}
			<Button size="icon" variant="ghost" href="/notes/new" aria-label="New note">
				{#snippet icon()}<Icon path={plus} class="text-foreground" />{/snippet}
			</Button>
		{/snippet}
	</Header>
	<Header title="Note" back="/" />
</view>
