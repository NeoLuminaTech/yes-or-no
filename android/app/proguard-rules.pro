# Preserve stack trace metadata for Play Console deobfuscation
-keepattributes SourceFile,LineNumberTable,*Annotation*
-renamesourcefileattribute SourceFile

# Keep Capacitor core, bridge, plugins, and annotations
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Apache Cordova compatibility classes bundled by Capacitor
-keep class org.apache.cordova.** { *; }

# Keep MainActivity
-keep class com.decideyesorno.app.** { *; }
