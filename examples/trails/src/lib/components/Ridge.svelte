<!-- A hike's climb, drawn as the hills at the bottom of a picture. -->
<script lang="ts">
	import { Shape } from '@sveltynx/kit/components';

	interface Props {
		profile: readonly number[];
		/** The meters that fill the height, so a walk by the sea stays flat next to a mountain. */
		tall?: number;
		class?: string;
	}
	let { profile, tall = 500, class: className }: Props = $props();

	const path = $derived.by(() => {
		const low = Math.min(...profile);
		const range = Math.max(tall, Math.max(...profile) - low);
		const step = 100 / (profile.length - 1);
		const top = profile.map((height, index) => `L${(index * step).toFixed(1)} ${(92 - ((height - low) / range) * 90).toFixed(1)}`);
		return `M0 100${top.join('')}L100 100Z`;
	});
</script>

{#if profile.length > 1}
	<Shape viewBox="0 0 100 100" {path} fill class={className} />
{/if}
