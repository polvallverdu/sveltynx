package dev.sveltynx.location

import android.content.Context

/** sveltynx.config.js did not ask for Google Play services. */
internal fun motionActivity(context: Context, id: Int, tell: (Map<String, Any?>) -> Unit): MotionActivity? = null
