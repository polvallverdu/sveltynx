<!--
A number with its unit, over what it is. Its size follows the width of the phone (`vw`) and not the
size that the user chose for text, as it is large already and three of them have to fit.
-->
<script lang="ts">
	import type { Measure } from '#lib/format.ts';

	interface Props {
		label: string;
		measure: Measure;
		/** Three of these are next to each other, so the label keeps its size too. */
		tight?: boolean;
		class?: string;
	}
	let { label, measure, tight = false, class: className = '' }: Props = $props();
</script>

<view class="flex flex-col {className}">
	<view class="flex flex-row items-baseline gap-1">
		<text class="font-sign whitespace-nowrap text-[7.8vw] leading-none sm:text-[32px] text-foreground">{measure.value}</text>
		<text class="font-sign whitespace-nowrap text-[4.4vw] leading-none sm:text-lg text-muted-foreground">{measure.unit}</text>
	</view>
	<text class="mt-1 text-muted-foreground {tight ? 'whitespace-nowrap text-[3.5vw] sm:text-sm' : 'text-sm'}">{label}</text>
</view>
