# Memory Night TV Kiosk (TCL 40S5K_N)

Minimal WebView wrapper: fullscreen immersive, keep-screen-on, hardware layer, autoplay allowed.

Package: `th.xmas.memory.tvkiosk`. Default URL is `http://192.168.1.10:8080/tv-stage/?room=XMAS26`; change `defaultUrl` in `MainActivity.kt` or pass `--es url <URL>` at launch.

Build (needs Android Studio / SDK; not required for testing): create a standard Android app module (`applicationId th.xmas.memory.tvkiosk`, minSdk 21, Kotlin) around the `src/main` files here, then `./gradlew assembleDebug`.

No APK? `scripts/tv_adb_deploy.ps1 -Mode launch` falls back to opening the URL in the TV's browser.
