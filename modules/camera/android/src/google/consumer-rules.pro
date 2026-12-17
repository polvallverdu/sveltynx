# ML Kit makes its parts from the names in its manifest, which R8 would otherwise change or remove.
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
-keep class com.google.mlkit.** { <init>(...); }
