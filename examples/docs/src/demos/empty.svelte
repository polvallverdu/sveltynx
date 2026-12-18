<script lang="ts">
	import { Icon } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';

	const inbox = ['M4 13l3-8h10l3 8v6H4v-6', 'M4 13h5a3 3 0 0 0 6 0h5'];
</script>

<Empty title="No notes yet" description="Notes you write show up here.">
	{#snippet icon()}<Icon path={inbox} size={28} class="text-muted-foreground" />{/snippet}
	{#snippet action()}<Button href="/notes/new">New note</Button>{/snippet}
</Empty>
