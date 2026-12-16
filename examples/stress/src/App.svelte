<script>
	// Measures what a busy main thread costs. Run it in a release build on a cheap phone.
	import { flushSync } from 'svelte';

	let rows = $state.raw([]);
	let selected = $state(-1);
	let result = $state('Tap a test');

	const make = (count) => Array.from({ length: count }, (_, id) => ({ id, name: `Row ${id}` }));

	function time(label, work) {
		const start = Date.now();
		work();
		result = `${label}: ${Date.now() - start} ms`;
	}
	const fill = () => {
		rows = [];
		flushSync();
		time('Draw 1,000 rows', () => {
			rows = make(1000);
			flushSync();
		});
	};
	const select = () =>
		time('Change 1 of 1,000', () => {
			selected = (selected + 1) % 1000;
			flushSync();
		});
	const reverse = () =>
		time('Reverse 1,000', () => {
			rows = rows.toReversed ? rows.toReversed() : [...rows].reverse();
			flushSync();
		});
	const churn = () =>
		time('Churn 20,000 rows', () => {
			for (let i = 0; i < 200; i++) {
				rows = make(100);
				flushSync();
				rows = [];
				flushSync();
			}
		});
</script>

<view class="page">
	<text id="result" class="result">{result}</text>
	<view class="tests">
		<view class="test" id="fill" ontap={fill}><text>Fill</text></view>
		<view class="test" id="select" ontap={select}><text>Select</text></view>
		<view class="test" id="reverse" ontap={reverse}><text>Reverse</text></view>
		<view class="test" id="churn" ontap={churn}><text>Churn</text></view>
	</view>
	<scroll-view class="rows" scroll-orientation="vertical">
		{#each rows as row (row.id)}
			<view class={['row', row.id === selected && 'selected']}>
				<text>{row.name}</text>
				<text class="note">item {row.id * 7}</text>
			</view>
		{/each}
	</scroll-view>
</view>

<style>
	.page { padding: 24px; }
	.result { font-size: 18px; font-weight: bold; }
	.tests { display: flex; flex-direction: row; margin-top: 12px; }
	.test { padding: 12px; margin-right: 8px; background-color: #ffd2c2; border-radius: 8px; }
	.rows { height: 420px; margin-top: 12px; }
	.row { display: flex; flex-direction: row; justify-content: space-between; padding: 8px; }
	.selected { background-color: #ffd2c2; }
	.note { color: #776b66; }
</style>
