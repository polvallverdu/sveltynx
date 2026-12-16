<script>
	import { theme } from 'sveltynx/device';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Segments from '#lib/components/ui/Segments.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import Textarea from '#lib/components/ui/Textarea.svelte';
	import { toast } from '#lib/components/ui/Toaster.svelte';
	let open = $state(false), on = $state(true), check = $state(true), size = $state('m'), text = $state('');
	const items = ['system', 'light', 'dark'].map((value) => ({ value, label: value }));
</script>

<Header title="Settings" />
<scroll-view scroll-orientation="vertical" class="flex-1 px-4"><view class="flex flex-col gap-4">
<Segments {items} bind:value={() => theme.choice, (v) => (theme.choice = v)} />
<Select label="Size" items={[{value:'s',label:'Small'},{value:'m',label:'Medium'}]} bind:value={size} />
<Switch label="Notifications" bind:checked={on} />
<Checkbox label="Agree" bind:checked={check} />
<Input label="Name" bind:value={text} placeholder="Your name" error={text ? '' : 'Needed'} />
<view class="flex flex-row gap-2 flex-wrap"><Button ontap={() => (open = true)}>Dialog</Button><Button variant="outline" ontap={() => toast('Saved')}>Toast</Button><Button variant="secondary" disabled ontap={() => toast('no')}>Off</Button><Button variant="destructive" ontap={() => toast('It failed', {variant:'destructive'})}>Fail</Button></view>
<Textarea label="Text" />
<Card title="Card" description="Something" />
</view></scroll-view>
<Dialog bind:open title="Delete the note?" description="It cannot be undone.">{#snippet actions(close)}<Button variant="ghost" ontap={close}>Cancel</Button><Button variant="destructive" ontap={close}>Delete</Button>{/snippet}</Dialog>
