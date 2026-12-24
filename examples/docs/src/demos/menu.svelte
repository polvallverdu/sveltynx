<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import Menu from '#lib/components/ui/Menu.svelte';

	const pencil = 'M4 20h4L19 9l-4-4L4 16z';
	const trash = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13';

	let pinned = $state(true);
</script>

<View class="flex flex-row p-4">
	<Menu
		items={[
			{ text: 'Rename', icon: pencil },
			{ text: 'Pinned', checked: pinned, onselect: () => (pinned = !pinned) },
			{ text: 'Move', disabled: true },
			{ text: 'Delete', icon: trash, style: 'destructive' }
		]}
	>
		Note
	</Menu>
</View>
