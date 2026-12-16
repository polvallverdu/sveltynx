<script>
	// One app, one state, real Android screens.
	let screens = $state([{ id: 1 }]);
	let count = $state(0);
	let next = 2;
	const colors = ['#ffffff', '#fff1e6', '#e6f4ff', '#eafbea'];

	const push = () => screens.push({ id: next++ });
	const log = (what) => console.log(`[screens] ${what}: ${screens.map(({ id }) => id).join(' ')}`);
	$effect(() => log('now'));

	const pop = (id) => (screens = screens.filter((screen) => screen.id !== id));
</script>

<native-stack class="fill">
	{#each screens as screen, depth (screen.id)}
		<native-screen
			class="fill"
			style="background-color: {colors[depth % colors.length]}"
			onpopped={() => pop(screen.id)}
		>
			<text class="title">Screen {depth + 1} (#{screen.id})</text>
			<text class="text">{screens.length} open, shared count {count}</text>
			<view class="button" ontap={() => count++}><text class="label">Add one</text></view>
			<view class="button" ontap={push}><text class="label">Open another</text></view>
			<view class="buttons">
				<view class="small" ontap={() => (screens = [{ id: next++ }])}>
					<text class="label">Replace all</text>
				</view>
				<view class="small" ontap={() => (screens = [...screens.slice(0, -1), { id: next++ }])}>
					<text class="label">Replace this</text>
				</view>
				<view class="small" ontap={() => (screens = screens.filter((_, i) => i !== depth - 1))}>
					<text class="label">Drop below</text>
				</view>
				<view
					class="small"
					ontap={() => {
						pop(screen.id);
						push();
						push();
					}}
				>
					<text class="label">Pop, push 2</text>
				</view>
			</view>
			{#if depth > 0}
				<view class="button" ontap={() => pop(screen.id)}><text class="label">Go back</text></view>
				<view class="button" ontap={() => (screens = screens.slice(0, 1))}>
					<text class="label">Back to first</text>
				</view>
			{/if}
			<scroll-view class="list" scroll-orientation="vertical">
				{#each { length: 40 } as _, row}<text class="row">Row {row + 1}</text>{/each}
			</scroll-view>
		</native-screen>
	{/each}
</native-stack>

<style>
	.fill {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
	}
	.title {
		margin: 64px 24px 8px;
		font-size: 28px;
		font-weight: bold;
		color: #ff3e00;
	}
	.text {
		margin: 0 24px;
		font-size: 16px;
		color: #33221c;
	}
	.button {
		margin: 12px 24px 0;
		padding: 12px;
		align-items: center;
		background-color: #ff3e00;
		border-radius: 10px;
	}
	.buttons {
		display: flex;
		flex-direction: row;
		margin: 12px 20px 0;
	}
	.small {
		flex: 1;
		margin: 0 4px;
		padding: 8px 4px;
		align-items: center;
		background-color: #33221c;
		border-radius: 8px;
	}
	.small .label {
		font-size: 12px;
	}
	.label {
		font-size: 16px;
		color: #ffffff;
	}
	.list {
		margin: 16px 24px;
		height: 260px;
	}
	.row {
		padding: 12px 0;
		font-size: 16px;
		color: #33221c;
	}
</style>
