<!--
A few choices side by side, such as the parts of a page: the system's segmented control on iOS and
Material's segmented buttons on Android. The website has the ones drawn here.
-->
<script lang="ts" generics="Value extends string">
	import { controls } from '@sveltynx/kit/components';
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import { Picker } from '@sveltynx/kit/ui';
	import { device, theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props {
		items: readonly { value: Value; label: string }[];
		value?: Value;
		onchange?: (value: Value) => void;
		/** `false` draws them here even where the platform has its own. */
		native?: boolean;
		class?: string;
	}

	let { items, value = $bindable(), onchange, native, class: className = '' }: Props = $props();

	const isPhone = device.platform === 'ios' || device.platform === 'android';
	const c = $derived(tokens[scheme.current]);
	// Material's roles, in the colors of theme.json.
	const roles = $derived({
		surface: c.background,
		onSurface: c.foreground,
		outline: c.input,
		secondaryContainer: c.primary,
		onSecondaryContainer: c['primary-foreground']
	});

	function choose(next: Value) {
		value = next;
		onchange?.(next);
	}
</script>

{#if isPhone && (native ?? controls.native)}
	<view class={className}>
		<compose.MaterialTheme colorOverrides={roles}>
			<Picker options={items} {value} onValueChange={(next) => choose(next as Value)} />
		</compose.MaterialTheme>
	</view>
{:else}
	<view class="flex flex-row rounded-lg bg-muted p-1 {className}" role="tablist">
		{#each items as item (item.value)}
			{@const active = item.value === value}
			<button
				type="button"
				role="tab"
				aria-label={item.label}
				aria-selected={active}
				class="flex h-10 flex-1 items-center justify-center rounded-md {active ? 'bg-background' : ''}"
				style={active ? 'box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15)' : undefined}
				ontap={() => choose(item.value)}
			>
				<text class="text-sm font-medium {active ? 'text-foreground' : 'text-muted-foreground'}">
					{item.label}
				</text>
			</button>
		{/each}
	</view>
{/if}
