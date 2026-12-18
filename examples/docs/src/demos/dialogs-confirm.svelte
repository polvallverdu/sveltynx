<script lang="ts">
	import { confirm } from '@sveltynx/dialogs';
	import Button from '#lib/components/ui/Button.svelte';

	let notes = $state(['Milk', 'Bread']);

	async function clear() {
		const sure = await confirm('Delete all notes?', 'They cannot be brought back.', {
			ok: 'Delete',
			destructive: true
		});
		if (sure) notes = [];
	}
</script>

<view class="p-4">
	<Button variant="destructive" ontap={clear}>Delete {notes.length} notes</Button>
</view>
