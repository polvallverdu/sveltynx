<script lang="ts">
	import { Button, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { page } from '$app/state';
	import { tryIt } from '#lib/account.remote.ts';

	const lines = [
		{ color: 0, word: 'Write', rest: 'and it is saved, with a connection or without one.' },
		{ color: 2, word: 'Tick', rest: 'what is done, and add the next thing with enter.' },
		{ color: 3, word: 'Find', rest: 'any word you ever wrote, on your phone and on the web.' }
	];
	const problem = $derived(
		tryIt.fields.allIssues()?.[0]?.message ??
			(page.url.searchParams.has('error') ? 'The login with GitHub did not work' : undefined)
	);
</script>

<ScrollView class="h-full">
	<View class="flex min-h-full flex-row">
		<View class="mt-[var(--safe-top)] w-14 shrink-0 border-r border-margin md:w-[22vw]"></View>
		<View class="flex min-w-0 max-w-xl flex-1 flex-col px-5 pb-[calc(24px+var(--safe-bottom))] pt-[calc(48px+var(--safe-top))] md:px-8 md:pt-[14vh]">
			<View class="flex flex-row">
				<View class="stroke bg-marker-0 px-3">
					<Text class="font-strong text-[52px] leading-tight text-marker-ink md:text-[76px]" role="heading" aria-level="1">Notes</Text>
				</View>
			</View>
			<View class="mt-8 flex flex-col gap-5 md:mt-10">
				{#each lines as { color, word, rest } (word)}
					<View class="flex flex-row items-start gap-2.5">
						<View class="stroke px-1.5" style="background-color: var(--marker-{color})">
							<Text class="font-strong text-[19px] leading-snug text-marker-ink">{word}</Text>
						</View>
						<Text class="min-w-0 flex-1 text-[19px] leading-snug text-foreground">{rest}</Text>
					</View>
				{/each}
			</View>
			<View class="min-h-10 flex-1 md:flex-none"></View>
			<form {...tryIt} class="flex flex-col">
				<Button type="submit" size="lg" class="w-full" disabled={tryIt.pending > 0}>Try it without an account</Button>
			</form>
			{#if problem}<Text class="mt-3 text-base text-destructive" role="alert">{problem}</Text>{/if}
			<View class="mt-3 flex flex-row gap-3">
				<Button href="/sign-up" variant="outline" class="flex-auto">Make an account</Button>
				<Button href="/sign-in" variant="outline" class="flex-auto">Sign in</Button>
			</View>
			<Text class="mt-5 text-[15px] leading-normal text-muted-foreground">
				A guest’s notes are deleted 30 days after the last visit. An account keeps them, and opens them on your other devices.
			</Text>
		</View>
	</View>
</ScrollView>

<style>
	.stroke {
		border-radius: 3px 14px 5px 11px;
	}
</style>
