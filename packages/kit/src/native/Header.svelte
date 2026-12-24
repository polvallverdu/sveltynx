<script>
	import ComposeMaterialTheme from './ComposeMaterialTheme.svelte';
	import Drawn from '../drawn/Header.svelte';
	import { leave } from './leave.js';
	import { goto } from './navigation.js';
	import { colors, system } from './theme.js';
	import UiNavigationBar from './UiNavigationBar.svelte';

	let {
		title,
		back,
		items = [],
		leadingItems = [],
		large = false,
		transparent = false,
		tint,
		start,
		actions,
		native,
		class: className = ''
	} = $props();

	const roles = $derived.by(() => {
		const c = colors();
		return {
			surface: c.background,
			onSurface: c.foreground,
			onSurfaceVariant: c.foreground,
			surfaceContainer: c.card,
			secondaryContainer: c.secondary,
			onSecondaryContainer: c['secondary-foreground'],
			error: c.destructive
		};
	});
	const forPhone = ({ href, ...item }) => (href ? { ...item, onPress: () => void goto(href) } : item);
</script>

<!-- The system's bar takes only a title and buttons. -->
{#if system(native) && !start && !actions}
	<ComposeMaterialTheme colorOverrides={roles}>
		<UiNavigationBar
			{title}
			{large}
			{transparent}
			tint={tint ?? colors().foreground}
			onBack={back ? () => leave(back) : undefined}
			items={items.map(forPhone)}
			leadingItems={leadingItems.map(forPhone)}
			class={className}
		/>
	</ComposeMaterialTheme>
{:else}
	<Drawn {title} {back} {items} {leadingItems} {large} {transparent} {start} {actions} class={className} />
{/if}
