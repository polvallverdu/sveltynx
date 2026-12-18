package dev.sveltynx

import android.content.Context
import java.net.URI

/** The cookies of `fetch`, for modules that send requests of their own or share them with a page. */
object AppCookies {
	/** The `cookie` header for an address. */
	fun header(context: Context, uri: URI): String? = Http.of(context).cookies(uri)

	/** Keeps cookies, each as the value of a `Set-Cookie` header. */
	fun keep(context: Context, uri: URI, setCookies: List<String>) {
		if (setCookies.isNotEmpty()) Http.of(context).keepCookies(uri, mapOf("Set-Cookie" to setCookies))
	}
}
