# Jetpack XR refers to classes that an Android XR device has in its system, as the library
# com.android.extensions.xr. Phones never load them.
-dontwarn com.android.extensions.xr.**
-dontwarn android.extensions.xr.**

# A LifecycleRegistry holds its owner weakly: Jetpack XR keeps the owner in a field it only writes,
# which R8 would remove, and the app then fails when the owner is collected.
-keepclassmembers class androidx.xr.** { <fields>; }

# Meta Spatial SDK, only in the build for Quest, registers its systems, components and features by
# their class. R8 merges the ones that look alike, and the immersive space then crashes when it opens.
# Its own rules cover only its native code.
-keep class com.meta.spatial.** { *; }
-keep class * extends com.meta.spatial.core.SystemBase { *; }
-keep class * implements com.meta.spatial.core.SpatialFeature { *; }
# An annotation that is only there when Meta's own code is compiled.
-dontwarn kotlinx.parcelize.Parcelize
