<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { showMenu } from '@sveltynx/dialogs';

	let sorted = $state(false);

	async function more(event: Event) {
		const choice = await showMenu(event, [
			{ text: 'Sort by name', checked: sorted },
			{ text: 'Move', disabled: true },
			{ text: 'Delete', style: 'destructive' }
		]);
		if (choice === 0) sorted = !sorted;
	}
</script>

<button aria-label="More" class="p-4" ontap={more}>
	<Text class="text-base text-foreground">More</Text>
</button>
