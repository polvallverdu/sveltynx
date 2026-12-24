<script>
	import '../app.css';
	import { Text, View } from '@sveltynx/kit/components';
	import Button from '#lib/Button.svelte';
	import Card from '#lib/Card.svelte';

	let count = $state(0);
	let done = $state(false);
	const todos = ['Write Svelte', 'Style with Tailwind', 'Run natively'];
</script>

<View class="flex flex-col gap-4 bg-slate-100 p-6 pt-16">
	<Text id="title" class="text-3xl font-bold text-orange-600">Tailwind</Text>

	<Card title="Counter">
		<Text id="count" class="mt-2 text-slate-600">
			Tapped <Text class="font-bold text-orange-600">{count}</Text> times
		</Text>
		<View class="mt-3 flex flex-row gap-2">
			<Button id="add" class="bg-orange-600" ontap={() => count++}>Add one</Button>
			<Button id="reset" class={count ? 'bg-slate-800' : 'bg-slate-300'} ontap={() => (count = 0)}>
				Reset
			</Button>
		</View>
	</Card>

	<Card title="List" class="border-2 border-orange-200">
		<View id="list" class="mt-2 flex flex-col gap-1">
			{#each todos as todo (todo)}
				<Text class={done ? 'text-green-600' : 'text-slate-600'}>{todo}</Text>
			{/each}
		</View>
		<Button id="done" class="mt-3 bg-slate-800" ontap={() => (done = !done)}>
			{done ? 'Undo' : 'Finish all'}
		</Button>
	</Card>
</View>
