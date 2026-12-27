# Jetpack XR refers to classes that an Android XR device has in its system, as the library
# com.android.extensions.xr. Phones never load them.
-dontwarn com.android.extensions.xr.**
-dontwarn android.extensions.xr.**

# A LifecycleRegistry holds its owner weakly: Jetpack XR keeps the owner in a field it only writes,
# which R8 would remove, and the app then fails when the owner is collected.
-keepclassmembers class androidx.xr.** { <fields>; }
