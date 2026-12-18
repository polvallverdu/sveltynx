<script lang="ts">
	let name = $state('');
</script>

<view class="gap-4 p-4">
	<text class="text-xl font-bold">Hello {name || 'you'}</text>
	<input bind:value={name} placeholder="Your name" />
	<button ontap={() => (name = '')}><text>Clear</text></button>
</view>
