<!--
	Runs the code of the docs' playground (website/src/components/Playground.astro). A link can bring
	a stranger's code, so that page shows this one in a frame with `sandbox="allow-scripts"`, where it
	has an origin of its own: it reaches neither the page around it nor the site's storage.
-->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { flushSync, mount, unmount } from 'svelte';
	import { type Demo, loadDemo } from '#lib/demos.ts';
	import { followParent } from '#lib/frame.ts';
	import Opened from '#lib/Opened.svelte';
	import { opened } from '#lib/opened.svelte.ts';
	import Pair from '#lib/Pair.svelte';
	import type { PhoneNotes } from '#lib/phone-notes.ts';
	import Screens from '#lib/Screens.svelte';
	import type { ExampleError } from '#lib/playground.ts';

	let stage = $state<HTMLElement>();
	let css = $state('');
	/** Without the sandbox, or on its own in a tab, it runs nothing. */
	let isApart = $state(true);
	let explain: ((error: unknown) => ExampleError) | undefined;
	let shown: ReturnType<typeof mount> | undefined;
	let latest = 0;

	/** A page that opens the drawer needs the layout that has it, and the other way round. */
	async function around(code: string): Promise<Partial<Demo>> {
		if (/<Drawer\b/.test(code)) return { page: (await loadDemo('drawer-layout'))?.page };
		if (/\bgetDrawer\(/.test(code)) return { layout: (await loadDemo('drawer-page'))?.layout };
		return {};
	}

	const say = (message: unknown) => parent.postMessage(message, location.origin);

	function report(kind: 'compile' | 'runtime', { message, line, column }: ExampleError) {
		say({ type: 'sveltynx:problem', kind, message, line, column });
	}
	function broke(error: unknown) {
		if (explain) report('runtime', explain(error));
		else say({ type: 'sveltynx:problem', kind: 'runtime', message: String(error) });
	}

	async function loadParts() {
		const [playground, app, notes, styles] = await Promise.all([
			import('#lib/playground.ts'),
			import('#lib/app.ts'),
			import('#lib/phone-notes.ts'),
			import('#lib/tailwind.ts')
		]);
		return { ...playground, ...app, ...notes, ...styles };
	}

	const mergeNotes = (all: PhoneNotes[]): PhoneNotes => ({
		problems: all.flatMap(({ problems }) => problems),
		differences: [...new Set(all.flatMap(({ differences }) => differences))]
	});

	async function run(code: string) {
		const id = ++latest;
		let parts: Awaited<ReturnType<typeof loadParts>>;
		try {
			parts = await loadParts();
		} catch {
			const message = 'A part of the playground did not load. Check the connection, then restart.';
			say({ type: 'sveltynx:problem', kind: 'runtime', message });
			return;
		}
		const { compileExample, compileApp, filesOf, phoneNotes, tailwind } = parts;
		try {
			const files = filesOf(code);
			if (files) {
				const [app, styles] = await Promise.all([compileApp(files), tailwind(code)]);
				const first = (await app.screen('/')) ?? (await app.screen(files[0]!.route));
				if (id !== latest) return;
				if (!first) throw { message: 'There is no src/routes/+page.svelte to start with.' };
				const notes = files.map(({ source }) => phoneNotes(source));
				show(styles, mergeNotes(notes), app.explain, () =>
					mount(Screens, { target: stage!, props: { app, first } })
				);
				return;
			}
			const [next, styles, { layout, page }] = await Promise.all([
				compileExample(code),
				tailwind(code),
				around(code)
			]);
			if (id !== latest) return;
			show(styles, phoneNotes(code), next.explain, () =>
				mount(Pair, { target: stage!, props: { example: next.component, layout, page } })
			);
		} catch (caught) {
			// The last code that worked stays.
			if (id === latest) report('compile', caught as ExampleError);
		}
	}

	/** Mounts it on its own, so an error in it leaves this page whole. */
	function show(
		styles: string,
		notes: PhoneNotes,
		explainer: (error: unknown) => ExampleError,
		draw: () => ReturnType<typeof mount>
	) {
		const before = shown;
		shown = undefined;
		if (before) void unmount(before).catch(() => {});
		stage!.replaceChildren();
		explain = explainer;
		css = styles;
		opened.text = '';
		// First, as code that runs can already fail.
		say({ type: 'sveltynx:ran', notes });
		try {
			shown = draw();
			flushSync();
		} catch (error) {
			broke(error);
		}
	}

	$effect(() => {
		isApart = self.origin === 'null' && parent !== window;
		if (!isApart) return;
		const failed = (event: ErrorEvent) => broke(event.error ?? event.message);
		const refused = (event: PromiseRejectionEvent) => broke(event.reason);
		addEventListener('error', failed);
		addEventListener('unhandledrejection', refused);
		const leave = followParent(run);
		// Code with a loop that does not end stops this too, which is how the page around knows.
		const beat = setInterval(() => say({ type: 'sveltynx:alive' }), 1000);
		return () => {
			leave();
			clearInterval(beat);
			removeEventListener('error', failed);
			removeEventListener('unhandledrejection', refused);
		};
	});
</script>

<svelte:head>
	<!-- After the build's own styles, so its order of the classes counts. -->
	{#if css}<svelte:element this={'style'}>{css}</svelte:element>{/if}
</svelte:head>

<View id="demo-root" class="flex h-screen flex-col">
	{#if !isApart}
		<Text class="p-4 text-foreground">This page runs the code of the playground, and only there.</Text>
	{/if}
	<!-- By a style: Lynx's Tailwind preset has no class for it. -->
	<div class="contents" style="display: contents" bind:this={stage}></div>
	<Opened />
</View>
