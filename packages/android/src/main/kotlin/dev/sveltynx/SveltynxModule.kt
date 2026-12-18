package dev.sveltynx

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.edit
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext

internal fun Context.storage() = getSharedPreferences("sveltynx-storage", Context.MODE_PRIVATE)

/** What JavaScript may ask the phone. Its other side is `shell.ts` in the `sveltynx` package. */
class SveltynxModule(context: Context) : LynxModule(context) {
	private val activity
		get() = (mContext as? LynxContext)?.let(com.lynx.tasm.utils.ContextUtils::getActivity) as? SveltynxActivity

	@LynxMethod
	fun setItem(key: String, value: String) = mContext.storage().edit { putString(key, value) }

	@LynxMethod
	fun removeItem(key: String) = mContext.storage().edit { remove(key) }

	/** The screens that are open, so a reload or a restart by Android comes back to them. */
	@LynxMethod
	fun keepHistory(history: String) {
		activity?.history = history
	}

	/** `light`, `dark` or `system`. */
	@LynxMethod
	fun setColorScheme(scheme: String) {
		mContext.storage().edit { putString(COLOR_SCHEME, scheme) }
		activity?.run { runOnUiThread(::updateProps) }
	}

	/** Whether the page took the changes of `sveltynx dev`. The development app (`dev/Client.kt`) asked it to. */
	@LynxMethod
	fun hotUpdated(done: Boolean) {
		activity?.dev?.updated(done)
	}

	@LynxMethod
	fun openUrl(url: String, done: Callback) {
		val opened = runCatching {
			mContext.startActivity(
				Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
			)
		}
		done.invoke(opened.isSuccess)
	}

	companion object {
		const val COLOR_SCHEME = "sveltynx:color-scheme"
	}
}
