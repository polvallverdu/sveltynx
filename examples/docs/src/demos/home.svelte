<script lang="ts">
	let count = $state(0);
</script>

<view class="card" ontap={() => count++}>
	<text>Tapped {count} times</text>
</view>
