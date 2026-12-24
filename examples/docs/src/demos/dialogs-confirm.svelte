<script lang="ts">
	import { confirm } from '@sveltynx/dialogs';
	import { Button, View } from '@sveltynx/kit/components';

	let notes = $state(['Milk', 'Bread']);

	async function clear() {
		const sure = await confirm('Delete all notes?', 'They cannot be brought back.', {
			ok: 'Delete',
			destructive: true
		});
		if (sure) notes = [];
	}
</script>

<View class="p-4">
	<Button variant="destructive" ontap={clear}>Delete {notes.length} notes</Button>
</View>
