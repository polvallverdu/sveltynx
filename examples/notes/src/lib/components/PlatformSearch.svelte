<script lang="ts">
	import * as material from '@sveltynx/kit/material';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { foregroundStyle, glassEffect, padding } from '@sveltynx/kit/swift-ui/modifiers';
	import { theme } from 'sveltynx/device';
	import Search from './ui/Search.svelte';

	let { value = $bindable(''), placeholder = 'Search' } = $props();

	function change(event: CustomEvent<{ value: string }>) {
		value = event.detail.value;
	}
</script>

{#if swiftUI.available}
	<swiftUI.Host>
		<swiftUI.HStack spacing={8} modifiers={[padding({ horizontal: 14, vertical: 12 }), glassEffect({ interactive: true })]}>
			<swiftUI.Image systemName="magnifyingglass" modifiers={[foregroundStyle('secondary')]} />
			<swiftUI.TextField bind:text={value} {placeholder} />
		</swiftUI.HStack>
	</swiftUI.Host>
{:else if material.available}
	<native-search-bar
		flatten={false}
		query={JSON.stringify(value)}
		{placeholder}
		scheme={theme.current}
		class="h-14"
		onquerychange={change}
	></native-search-bar>
{:else}
	<Search bind:value {placeholder} />
{/if}
