<script lang="ts">
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { foregroundStyle, glassEffect, padding } from '@sveltynx/kit/swift-ui/modifiers';
	import Search from './ui/Search.svelte';

	let { value = $bindable(''), placeholder = 'Search' } = $props();
</script>

{#if swiftUI.available}
	<swiftUI.Host>
		<swiftUI.HStack spacing={8} modifiers={[padding({ horizontal: 14, vertical: 12 }), glassEffect({ interactive: true })]}>
			<swiftUI.Image systemName="magnifyingglass" modifiers={[foregroundStyle('secondary')]} />
			<swiftUI.TextField bind:text={value} {placeholder} />
		</swiftUI.HStack>
	</swiftUI.Host>
{:else if compose.available}
	<compose.SearchBar bind:value {placeholder} />
{:else}
	<Search bind:value {placeholder} />
{/if}
