<!-- Keeps a link, `goto` and `history.back()` of an example on its page, and says what an app would do. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { open, opened } from '#lib/opened.svelte.ts';

	/** The arrow of a `Header` is a link that goes back instead, once its own handler runs. */
	let wentBack = false;

	function stayHere(event: MouseEvent) {
		const link = (event.target as Element | null)?.closest?.('a[href]');
		if (!link || link.getAttribute('href')?.startsWith('#')) return;
		event.preventDefault();
		wentBack = false;
		setTimeout(() => {
			if (!wentBack) void open(link.getAttribute('href') ?? '');
		});
	}

	$effect(() => {
		// The history is that of the docs page around the example, which would go away.
		if (parent === window) return;
		history.back = () => {
			wentBack = true;
			if (!opened.back?.()) opened.text = 'In an app this goes back';
		};
		// The arrow of a `Header` asks whether there is a page to go back to.
		if (window.navigation) Object.defineProperty(window.navigation, 'canGoBack', { value: true });
	});
</script>

<svelte:document onclickcapture={stayHere} />

{#if opened.text}
	<View
		class="flex flex-row items-center justify-between gap-2 rounded-lg border border-border bg-muted px-3 py-2"
		style="position: fixed; left: 12px; right: 12px; bottom: 12px; z-index: 1000"
	>
		<Text class="text-sm text-muted-foreground">{opened.text}</Text>
		<button class="px-2" ontap={() => (opened.text = '')}><Text class="text-sm text-primary">OK</Text></button>
	</View>
{/if}
