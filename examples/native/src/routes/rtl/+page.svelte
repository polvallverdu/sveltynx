<script lang="ts">
	const modes = ['', 'ltr', 'rtl', 'lynx-rtl'];
	const ar = 'مرحبا بالعالم، هذا نص عربي طويل بما يكفي ليملأ أكثر من سطر واحد على الشاشة.';
</script>
<scroll-view class="h-full" scroll-orientation="vertical">
	<view class="p-4 pt-12 flex flex-col">
		{#each modes as mode (mode)}
			<view style={mode ? `direction: ${mode}` : ''} class="mb-3 border border-border p-1 flex flex-col">
				<text>direction: {mode || '(none)'}</text>
				<text>{ar}</text>
				<text>Hello, world. This is a longer English text that fills more than a line of it.</text>
				<view class="flex flex-row gap-2">
					<view class="h-6 w-6 bg-red-500" /><view class="h-6 w-6 bg-green-500 ml-4" /><view class="h-6 w-6 bg-blue-500" style="margin-inline-start: 32px" />
				</view>
				<view class="h-6 w-full relative"><view class="absolute h-6 w-6 left-0 bg-red-500" /><view class="absolute h-6 w-6 bg-blue-500" style="inset-inline-end: 0px" /></view>
				<input placeholder="اسم" class="h-8 bg-muted" />
			</view>
		{/each}
	</view>
</scroll-view>
