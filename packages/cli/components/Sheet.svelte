<!-- Slides up from the bottom edge. -->
<script lang="ts">
	import { BackHandler, Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		open?: boolean;
		title?: string;
		/** What is in it. It gets a function that closes the sheet. */
		children: Snippet<[close: () => void]>;
	}

	let { open = $bindable(false), title, children }: Props = $props();

	const close = () => (open = false);
</script>

{#if open}
	<View class="fixed inset-0 z-50 flex flex-col items-center justify-end">
		<View
			class="dim absolute inset-0"
			role="button"
			aria-label="Close"
			ontap={close}
		/>
		<View
			class="box flex w-full flex-col rounded-t-3xl bg-card px-4 pt-3"
			role="dialog"
			aria-label={title}
		>
			<BackHandler onback={close} />
			<View class="h-1 w-10 self-center rounded-full bg-muted-foreground" />
			{#if title}<Text class="mb-2 mt-4 text-lg font-semibold text-card-foreground">{title}</Text>{/if}
			{@render children(close)}
		</View>
	</View>
{/if}

<style>
	.dim {
		background-color: rgba(0, 0, 0, 0.5);
		animation: appear 200ms ease-out;
	}
	.box {
		max-width: 560px;
		max-height: 85%;
		padding-bottom: calc(var(--screen-bottom, var(--safe-bottom)) + 16px);
		animation: rise 200ms ease-out;
	}
	@keyframes appear {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	@keyframes rise {
		from {
			transform: translateY(100%);
		}
		to {
			transform: translateY(0);
		}
	}
</style>
