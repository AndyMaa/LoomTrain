-keep class com.loomtrain.studio.MainActivity$AndroidBridge { *; }
-keepclassmembers class com.loomtrain.studio.MainActivity$AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
