# The engine calls back into this class from C++.
-keep class dev.sveltynx.audioapi.Engine { *; }
-keep class dev.sveltynx.audioapi.Processors { *; }
-keep class dev.sveltynx.audioapi.Processors$Host { *; }
# The manifest names processors, which only reflection makes.
-keep class * implements dev.sveltynx.audioapi.AudioProcessor { <init>(...); }
