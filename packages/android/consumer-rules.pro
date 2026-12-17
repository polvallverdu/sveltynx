# Modules are found by the names in the manifest.
-keep class * extends dev.sveltynx.Module { <init>(); }
# Lynx finds these by their names.
-keep class dev.sveltynx.*$$PropsSetter { <init>(); }
-keepnames class dev.sveltynx.SemanticView, dev.sveltynx.SemanticText, dev.sveltynx.ScrollArea
