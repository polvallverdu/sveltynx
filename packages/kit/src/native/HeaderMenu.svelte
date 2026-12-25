<!-- The menu of a button in a bar that is drawn. The system's bar has the system's. -->
<script>
	import './controls.css';
	import BackHandler from './BackHandler.svelte';

	let { open, onclose } = $props();
</script>

{#if open}
	<!-- Over the whole screen, as Lynx draws what is `fixed` over all the rest. -->
	<view class="sveltynx-header-layer">
		<view class="sveltynx-header-around" role="button" aria-label="Close" ontap={onclose}></view>
		<view class="sveltynx-header-menu" role="menu" aria-label={open.label}>
			<BackHandler onback={onclose} />
			{#each open.items as item (item.label)}
				<button
					type="button"
					class="sveltynx-header-entry {item.disabled ? 'sveltynx-off' : ''}"
					disabled={item.disabled}
					ontap={() => {
						onclose();
						item.onPress?.();
					}}
				>
					<text class="sveltynx-header-entry-text {item.destructive ? 'sveltynx-danger' : ''}">{item.label}</text>
				</button>
			{/each}
		</view>
	</view>
{/if}
