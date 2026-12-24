<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { Component } from 'svelte';
	import { followParent } from '#lib/frame.ts';
	import Opened from '#lib/Opened.svelte';
	import Pair from '#lib/Pair.svelte';
	import type { ExampleError } from '#lib/playground.ts';

	let { data } = $props();

	/** The code from the docs page's editor, once it was changed and compiled. */
	let edited = $state<Component>();
	let problem = $state('');
	/** A whole screen, such as tabs or a long list, fills the frame. Others are as tall as they are. */
	let screen = $state(false);

	$effect(() => {
		screen = new URLSearchParams(location.search).get('fit') === 'screen';
	});
	$effect(() =>
		followParent(async (code) => {
			try {
				const { compileExample } = await import('#lib/playground.ts');
				edited = (await compileExample(code)).component;
				problem = '';
			} catch (caught) {
				const { message, line } = caught as ExampleError;
				problem = line ? `Line ${line}: ${message}` : message;
			}
		})
	);
</script>

<View id="demo-root" class="flex flex-col {screen ? 'h-screen' : ''}">

{#if problem}
	<View class="m-3 rounded-lg bg-destructive-subtle p-3">
		<Text class="font-mono text-sm text-destructive">{problem}</Text>
	</View>
{/if}
{#key edited}
	<Pair example={edited ?? data.demo.component} layout={data.demo.layout} page={data.demo.page} />
{/key}
<Opened />
</View>
