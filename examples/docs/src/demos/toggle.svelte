<script lang="ts">
	import { Icon, View } from '@sveltynx/kit/components';
	import Toggle from '#lib/components/ui/Toggle.svelte';

	const bold = ['M7 5h6a3.5 3.5 0 0 1 0 7H7', 'M7 12h7a3.5 3.5 0 0 1 0 7H7V5'];

	let bolded = $state(true);
	let starred = $state(false);
</script>

<View class="flex flex-row items-center gap-2 p-4">
	<Toggle size="icon" bind:pressed={bolded} aria-label="Bold">
		{#snippet icon(pressed)}
			<Icon path={bold} class={pressed ? 'text-primary-foreground' : 'text-foreground'} />
		{/snippet}
	</Toggle>
	<Toggle bind:pressed={starred}>Starred</Toggle>
	<Toggle disabled>Locked</Toggle>
</View>
