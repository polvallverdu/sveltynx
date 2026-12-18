<script lang="ts">
	let count = $state(0);
</script>

<view class="m-4 rounded-xl bg-primary px-5 py-4" ontap={() => count++}>
	<text class="text-base font-medium text-primary-foreground">Tapped {count} times</text>
</view>
