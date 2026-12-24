<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
</script>

<script module lang="ts">
	type Variant = 'default' | 'destructive';

	let toasts = $state<{ id: number; message: string; variant: Variant }[]>([]);
	let lastId = 0;

	/** Shows a short message: `toast('Saved')`, or `toast('It failed', { variant: 'destructive' })`. */
	export function toast(
		message: string,
		{ variant = 'default', duration = 3000 }: { variant?: Variant; duration?: number } = {}
	) {
		const id = ++lastId;
		toasts = [...toasts, { id, message, variant }].slice(-3);
		setTimeout(() => {
			toasts = toasts.filter((toast) => toast.id !== id);
		}, duration);
	}
</script>

<!-- Put one `<Toaster />` at the end of the root layout. -->
{#if toasts.length}
	<View class="toasts fixed left-4 right-4 z-50 flex flex-col items-center gap-2">
		{#each toasts as { id, message, variant } (id)}
			<View
				class="toast rounded-xl px-4 py-3 {variant === 'destructive'
					? 'bg-destructive'
					: 'bg-foreground'}"
				role="alert"
				aria-label={message}
			>
				<Text
					class="text-base {variant === 'destructive'
						? 'text-destructive-foreground'
						: 'text-background'}">{message}</Text
				>
			</View>
		{/each}
	</View>
{/if}

<style>
	.toasts {
		bottom: calc(var(--safe-bottom) + 76px);
	}
	.toast {
		animation: rise 200ms ease-out;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(16px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
</style>
