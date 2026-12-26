<!-- The button of the website, and the phone's where the system has none for it. -->
<script>
	import '#platform/controls.css';
	import Blur from '#platform/Blur.svelte';

	let {
		children,
		icon,
		variant = 'default',
		size = 'default',
		type = 'button',
		href,
		disabled = false,
		class: className = '',
		native,
		systemImage,
		...rest
	} = $props();

	const box = $derived(
		`sveltynx-button sveltynx-button-${variant} sveltynx-button-size-${size} ${disabled ? 'sveltynx-off' : ''} ${className}`
	);
</script>

{#snippet content()}
	{@render icon?.()}
	{#if children}<text class="sveltynx-button-text sveltynx-button-text-{variant}">{@render children()}</text>{/if}
{/snippet}
{#snippet button()}
	{#if href}
		<a {href} class={box} {...rest}>{@render content()}</a>
	{:else}
		<button {type} {disabled} class={box} {...rest}>{@render content()}</button>
	{/if}
{/snippet}

{#if variant === 'glass'}
	<!-- The blur behind it is the phone's own, which a link or a button of the page cannot have. -->
	<Blur lens={14} class="sveltynx-button-blur">{@render button()}</Blur>
{:else}
	{@render button()}
{/if}
