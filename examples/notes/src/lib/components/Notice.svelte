<script lang="ts">
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import { Text, View } from '@sveltynx/kit/components';
	import { theme } from 'sveltynx/device';
	import { notice } from '#lib/notice.svelte.ts';
	import tokens from '../../theme.json';
</script>

{#if notice.current}
	{@const { text, undo } = notice.current}
	{@const run = () => {
		// Closing it takes `undo` away.
		const act = undo;
		notice.close();
		act?.();
	}}
	<View class="{compose.available ? '' : 'rises'} notice fixed left-4 right-4 z-50 flex flex-row justify-center">
		{#if compose.available}
			<!-- Android has one of its own. iOS has nothing like it. -->
			<compose.Host class="flex-1" colorOverrides={{ primary: tokens[theme.current === 'dark' ? 'light' : 'dark'].primary }}>
				<compose.Snackbar message={text} actionLabel={undo ? 'Undo' : undefined} onAction={run} />
			</compose.Host>
		{:else}
		<View class="flex max-w-md flex-row items-center gap-2 rounded-md bg-foreground pl-4 pr-2">
			<Text class="shrink py-3 text-base text-background" role="status">{text}</Text>
			{#if undo}
				<button
					class="flex h-12 items-center justify-center px-3"
					ontap={run}
				>
					<Text class="font-strong text-base text-background underline">Undo</Text>
				</button>
			{/if}
		</View>
		{/if}
	</View>
{/if}

<style>
	.notice {
		bottom: calc(var(--safe-bottom) + 80px);
	}
	.rises {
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
