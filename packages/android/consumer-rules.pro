# Modules are found by the names in the manifest.
-keep class * extends dev.sveltynx.Module { <init>(); }
-keep class * extends dev.sveltynx.Element { <init>(com.lynx.tasm.behavior.LynxContext); }
-keep class * implements dev.sveltynx.LinkHandler { <init>(); }
# Lynx finds these by their names.
-keep class dev.sveltynx.*$$PropsSetter { <init>(); }
-keepnames class dev.sveltynx.SemanticView, dev.sveltynx.SemanticText, dev.sveltynx.ScrollArea
# Lynx only uses it to describe itself to its own debugging tools.
-dontwarn com.google.gson.**
# Lynx's native code finds a lot by name, and only one of its libraries says so itself.
-keep class com.lynx.** { *; }
