<!-- Each line after the script has one mistake, which svelte-check has to find there. -->
<script lang="ts">
	import { Button, Header, Image, ScrollView, Segments, Switch, Text, View } from '@sveltynx/kit/components';

	const speeds = [{ value: 'slow', label: 'Slow' }] as const;
	let on = $state(false);
</script>

<View onclick={() => {}} />
<View ontapp={() => {}} />
<View ontap="go" />
<View ontap={(event) => event.detail.scrollTop} />
<View visible />
<View style={{ height: 20 }} />
<Text maxlines={2}>Words</Text>
<Text maxLines="2">Words</Text>
<Image alt="No picture" />
<Image src="/logo.png" mode="cover" />
<Image src="/logo.png" onload={(event) => event.detail.size} />
<ScrollView orientation="up" />
<ScrollView scroll-orientation="vertical" />
<ScrollView onscroll={(event) => event.detail.top} />
<Button variant="primary">Save</Button>
<Button onPress={() => {}}>Save</Button>
<Switch checked="yes" />
<Switch value={on} />
<Switch onchange={(event: Event) => event} />
<Header />
<Segments items={speeds} value="fast" />
