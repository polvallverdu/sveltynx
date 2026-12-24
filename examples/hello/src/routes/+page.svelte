<script>
	import { Text, View } from '@sveltynx/kit/components';
	import Button from '#lib/Button.svelte';

	let count = $state(0);
	let letters = $state(['a', 'b', 'c']);
	let open = $state(false);
	const double = $derived(count * 2);
</script>

<View class="page">
	<Text class="title" id="count">Count {count}, double {double}</Text>
	<Button id="add" ontap={() => count++}>Add one</Button>
	<Button id="rotate" ontap={() => (letters = [letters[2], letters[0], letters[1]])}>Rotate</Button>
	<Button id="toggle" ontap={() => (open = !open)}>{open ? 'Close' : 'Open'}</Button>
	{#if open}
		<Text id="details">One component, on every platform</Text>
	{/if}
	<View class="row" id="letters">
		{#each letters as letter (letter)}
			<Text class="letter">{letter}</Text>
		{/each}
	</View>
</View>

<style>
	.page {
		padding: 64px 24px 24px;
		background-color: #fff5f0;
	}
	text {
		font-size: 16px;
		color: #33221c;
	}
	.title {
		font-size: 24px;
		font-weight: bold;
		color: #ff3e00;
	}
	.row {
		display: flex;
		flex-direction: row;
		margin-top: 16px;
	}
	.letter {
		padding: 8px 16px;
		margin-right: 8px;
		background-color: #ffffff;
		border-radius: 8px;
	}
</style>
