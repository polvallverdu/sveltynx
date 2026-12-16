<script>
	import '../app.css';
	import Button from '#lib/Button.svelte';
	import Card from '#lib/Card.svelte';

	let count = $state(0);
	let done = $state(false);
	const todos = ['Write Svelte', 'Style with Tailwind', 'Run natively'];
</script>

<view class="flex flex-col gap-4 bg-slate-100 p-6 pt-16">
	<text id="title" class="text-3xl font-bold text-orange-600">Tailwind</text>

	<Card title="Counter">
		<text id="count" class="mt-2 text-slate-600">
			Tapped <text class="font-bold text-orange-600">{count}</text> times
		</text>
		<view class="mt-3 flex flex-row gap-2">
			<Button id="add" class="bg-orange-600" ontap={() => count++}>Add one</Button>
			<Button id="reset" class={count ? 'bg-slate-800' : 'bg-slate-300'} ontap={() => (count = 0)}>
				Reset
			</Button>
		</view>
	</Card>

	<Card title="List" class="border-2 border-orange-200">
		<view id="list" class="mt-2 flex flex-col gap-1">
			{#each todos as todo (todo)}
				<text class={done ? 'text-green-600' : 'text-slate-600'}>{todo}</text>
			{/each}
		</view>
		<Button id="done" class="mt-3 bg-slate-800" ontap={() => (done = !done)}>
			{done ? 'Undo' : 'Finish all'}
		</Button>
	</Card>
</view>
