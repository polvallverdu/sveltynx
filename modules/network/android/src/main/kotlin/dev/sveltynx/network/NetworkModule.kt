package dev.sveltynx.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.provider.Settings
import dev.sveltynx.Module
import java.net.Inet4Address
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val NONE = state("NONE", isConnected = false, isInternetReachable = false)

private fun state(type: String, isConnected: Boolean, isInternetReachable: Boolean) = mapOf(
	"type" to type,
	"isConnected" to isConnected,
	"isInternetReachable" to isInternetReachable,
)

class NetworkModule : Module() {
	private val manager by lazy {
		context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
	}
	private var callback: ConnectivityManager.NetworkCallback? = null
	private var news: Job? = null

	init {
		asyncFunction("state") { state() }
		asyncFunction("ip") { ip() }
		asyncFunction("isAirplaneMode") {
			Settings.Global.getInt(context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0
		}
	}

	private fun state(): Map<String, Any> {
		val capabilities = manager.activeNetwork?.let(manager::getNetworkCapabilities) ?: return NONE
		val type = when {
			capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "CELLULAR"
			capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WIFI"
			capabilities.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH) -> "BLUETOOTH"
			capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ETHERNET"
			capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "VPN"
			else -> "UNKNOWN"
		}
		val isReachable = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
			capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) &&
			(Build.VERSION.SDK_INT < 28 ||
				capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED))
		return state(type, isConnected = type != "UNKNOWN", isReachable)
	}

	private fun ip(): String {
		val addresses = manager.activeNetwork?.let(manager::getLinkProperties)?.linkAddresses.orEmpty()
			.map { it.address }
			.filter { it is Inet4Address && !it.isLoopbackAddress }
		return (addresses.find { !it.isLinkLocalAddress } ?: addresses.firstOrNull())?.hostAddress ?: "0.0.0.0"
	}

	override fun onObserve(event: String, observed: Boolean) {
		stop()
		if (!observed) return
		callback = object : ConnectivityManager.NetworkCallback() {
			override fun onAvailable(network: Network) = tell()

			override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = tell()

			override fun onLost(network: Network) = tell(lost = network)
		}.also(manager::registerDefaultNetworkCallback)
	}

	/** A change comes as several calls, of which the last one counts. */
	private fun tell(lost: Network? = null) {
		scope.launch {
			news?.cancel()
			news = scope.launch {
				delay(250)
				// Android still names the network that it just lost.
				val isGone = lost != null && (manager.activeNetwork ?: lost) == lost
				emit("change", if (isGone) NONE else state())
			}
		}
	}

	private fun stop() {
		news?.cancel()
		callback?.let(manager::unregisterNetworkCallback)
		callback = null
	}

	override fun onDestroy() = stop()
}
