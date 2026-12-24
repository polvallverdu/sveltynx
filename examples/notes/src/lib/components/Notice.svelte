<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { notice } from '#lib/notice.svelte.ts';
</script>

{#if notice.current}
	{@const { text, undo } = notice.current}
	<View class="notice fixed left-4 right-4 z-50 flex flex-row justify-center">
		<View class="flex max-w-md flex-row items-center gap-2 rounded-md bg-foreground pl-4 pr-2">
			<Text class="shrink py-3 text-base text-background" role="status">{text}</Text>
			{#if undo}
				<button
					class="flex h-12 justify-center px-3"
					ontap={() => {
						// Closing it takes `undo` away.
						const run = undo;
						notice.close();
						run();
					}}
				>
					<Text class="font-strong text-base text-background underline">Undo</Text>
				</button>
			{/if}
		</View>
	</View>
{/if}

<style>
	.notice {
		bottom: calc(var(--safe-bottom) + 80px);
		animation: rise 180ms ease-out;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
</style>
