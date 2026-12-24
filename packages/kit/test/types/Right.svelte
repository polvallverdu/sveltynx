<script lang="ts">
	import {
		Button, Checkbox, Header, Image, Progress, ScrollView, Segments, Select, Spinner, Switch, Tabs, Text, View
	} from '@sveltynx/kit/components';
	import { ui } from '@sveltynx/kit/ui';

	const speeds = [
		{ value: 'slow', label: 'Slow' },
		{ value: 'fast', label: 'Fast' }
	] as const;
	const tabs = [{ href: '/', label: 'Home', icon: ['M0 0'], count: 2 }];
	let speed = $state<'slow' | 'fast'>('slow');
	let on = $state(false);
	let box = $state<HTMLElement>();
	const rest = { class: 'p-4', 'aria-label': 'A box' };
	const width = (size: number) => size;
	const tapped = (event: Event) => event.preventDefault();
</script>

<View bind:this={box} class={['box', { on }]} style="height: 20px" role="button" aria-label="Box" data-id={1} ontap={tapped} />
<View {...rest} oncatchtap={(event) => event.currentTarget.id} ontouchmove={(event) => event.touches.length} {@attach (node) => void node.id} />
<Text maxLines={2} selectable role="heading" aria-level={1}>Words</Text>
<Image src="/logo.png" mode="aspectFit" alt="" onload={(event) => width(event.detail.width)} />
<ScrollView orientation="horizontal" showsScrollBar={false} onscroll={({ detail }) => width(detail.scrollTop)} onscrolltolower={() => {}} />
<Button variant="outline" size="sm" ontap={(event) => event.stopPropagation()}>Save</Button>
<Switch bind:checked={on} label="Wi-Fi" name="wifi" onchange={(next) => (on = next)} />
<Checkbox bind:checked={on} native={false} />
<Header title="Home" back="/" items={[{ label: 'Add', icon: 'M0 0', href: '/new' }]} />
<Segments items={speeds} bind:value={speed} onchange={(next) => (speed = next)} />
<Select items={speeds} bind:value={speed} placeholder="Choose" />
<Progress value={40} />
<Spinner size="lg" />
<Tabs items={tabs}>
	{#snippet icon(item, active)}<Text>{active ? item.count : ''}</Text>{/snippet}
	<View />
</Tabs>
<ui.Host><ui.Text textStyle={{ fontSize: 17 }}>In a tree</ui.Text><ui.Switch bind:value={on} /></ui.Host>
<view class="box" ontap={tapped}><text text-maxline="2">Lynx's own</text></view>
