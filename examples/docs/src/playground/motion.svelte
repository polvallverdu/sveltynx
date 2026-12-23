<script lang="ts">
	import { Icon, Slider } from '@sveltynx/kit/components';

	const heart = ['M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z'];

	let scrolled = $state(0);
	let turn = $state(20);
	let likes = $state(0);

	// 0 at the top, and 1 once the header is small.
	const small = $derived(Math.min(Math.max(scrolled / 120, 0), 1));
</script>

<!-- Scroll: the header follows the finger. Drag the slider, and tap the heart. -->
<view class="flex h-full flex-col bg-background">
	<view class="bg-primary px-4" style="height: {160 - small * 88}px; padding-top: {60 - small * 36}px">
		<text
			class="font-bold text-primary-foreground"
			style="transform-origin: left top; transform: scale({1 - small * 0.4}); font-size: 36px"
		>
			In motion
		</text>
	</view>
	<scroll-view
		scroll-orientation="vertical"
		class="flex-1"
		onscroll={(event: { detail: { scrollTop: number } }) => (scrolled = event.detail.scrollTop)}
	>
		<view class="flex flex-col gap-4 p-4">
			<view class="flex flex-col items-center gap-6 rounded-xl border border-border bg-card p-6">
				<view class="h-24 w-24 rounded-2xl bg-primary" style="transform: rotate({turn}deg)"></view>
				<Slider class="w-full" bind:value={turn} min={0} max={180} aria-label="Turn" />
			</view>
			<view
				class="flex flex-row items-center justify-center gap-3 rounded-xl border border-border bg-card p-6"
				ontap={() => likes++}
			>
				{#key likes}
					<view class={likes ? 'beat' : ''}>
						<Icon path={heart} size={40} class={likes ? 'text-destructive' : 'text-muted-foreground'} />
					</view>
				{/key}
				<text class="text-lg text-card-foreground">{likes} likes</text>
			</view>
			{#each ['One', 'Two', 'Three', 'Four', 'Five', 'Six'] as name (name)}
				<view class="h-28 rounded-xl bg-secondary p-4">
					<text class="text-base text-secondary-foreground">{name}</text>
				</view>
			{/each}
		</view>
	</scroll-view>
</view>

<style>
	.beat {
		animation: beat 350ms ease-out;
	}
	@keyframes beat {
		0% {
			transform: scale(0.6);
		}
		50% {
			transform: scale(1.35);
		}
		100% {
			transform: scale(1);
		}
	}
</style>
