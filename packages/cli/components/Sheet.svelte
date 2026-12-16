<script>
	import { BackHandler } from '@sveltynx/kit/components';

	/** Slides up from the bottom edge. */
	let { open = $bindable(false), title, children } = $props();

	const close = () => (open = false);
</script>

{#if open}
	<view class="dim fixed inset-0 z-50 flex flex-col items-center justify-end" ontap={close}>
		<!-- A tap inside it must not reach the dark part, which closes it. -->
		<view
			class="box flex w-full flex-col rounded-t-2xl bg-card px-4 pt-3"
			role="dialog"
			aria-label={title}
			catchtap={() => {}}
		>
			<BackHandler onback={close} />
			<view class="h-1 w-10 self-center rounded-full bg-input"></view>
			{#if title}<text class="mb-2 mt-4 text-lg font-bold text-foreground">{title}</text>{/if}
			{@render children(close)}
		</view>
	</view>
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
