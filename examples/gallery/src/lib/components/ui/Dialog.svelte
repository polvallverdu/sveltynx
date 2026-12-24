<script lang="ts">
	import { BackHandler, Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		open?: boolean;
		title: string;
		description?: string;
		children?: Snippet;
		/** The buttons. They get a function that closes the dialog. */
		actions?: Snippet<[close: () => void]>;
	}

	let { open = $bindable(false), title, description, children, actions }: Props = $props();

	const close = () => (open = false);
</script>

{#if open}
	<View class="fixed inset-0 z-50 flex items-center justify-center p-6">
		<View
			class="dim absolute inset-0"
			role="button"
			aria-label="Close"
			ontap={close}
		/>
		<View
			class="box flex w-full flex-col rounded-2xl border border-border bg-card p-6"
			role="dialog"
			aria-label={title}
		>
			<BackHandler onback={close} />
			<Text class="text-lg font-semibold text-card-foreground">{title}</Text>
			{#if description}
				<Text class="mt-2 text-base text-muted-foreground">{description}</Text>
			{/if}
			{@render children?.()}
			{#if actions}
				<View class="mt-6 flex flex-row justify-end gap-2">{@render actions(close)}</View>
			{/if}
		</View>
	</View>
{/if}

<style>
	.dim {
		background-color: rgba(0, 0, 0, 0.5);
		animation: appear 150ms ease-out;
	}
	.box {
		max-width: 420px;
		animation: grow 150ms ease-out;
	}
	@keyframes appear {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	@keyframes grow {
		from {
			transform: scale(0.95);
		}
		to {
			transform: scale(1);
		}
	}
</style>
