# Stack Sort - iOS (Capacitor)

The Stack Sort web game (`www/`, copied from /workspace/stack-sort with the test-only hooks ?fast, ?today and window.__stackSort removed) wrapped as an iPhone app with Capacitor 9 (Swift Package Manager, no CocoaPods).

* Bundle ID com.ironaxis.stacksort, version 1.0.0, portrait only, iPhone only, ITSAppUsesNonExemptEncryption = false.
* App icon and launch images are drawn by tools/make_ios_art.py.
* Builds run on GitHub Actions (.github/workflows/testflight.yml, modes check / ipa / release) on macos-15. Release signing uses the App Store profile "Stack Sort AppStore" (made through the ASC API by tools/asc_setup.py).
* CI runs `npm ci && npx cap sync ios` itself, so after changing www/ just push and run the workflow.
