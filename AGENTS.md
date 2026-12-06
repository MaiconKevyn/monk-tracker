# Monk Habit Tracker

## Features across themes

Every new feature must be available in every theme on both Android and macOS. Themes control visual presentation only. Keep feature logic, data, settings, and actions in shared code so switching themes preserves access, behavior, and user choices.

Before releasing a feature, verify that users can reach and complete its main workflow in every theme, in both light and dark modes, on Android and macOS.

## Releases

Whenever you finish a change in this repository, publish an update for every supported platform. Android and macOS (Apple Silicon) currently ship together, even when a change affects only one of them.

1. Choose the next semantic version. Set the same version in `package.json`, `package-lock.json`, and Android's `versionName` in `android/app/build.gradle`. Increase Android's `versionCode` for every release. Electron reads the Mac app version from `package.json`.
2. Run `npm test`, then build and check both apps with `(cd android && ./gradlew assembleDebug lintDebug)` and `npm run build:mac`. Verify the version in the built APK and Mac bundle. Preserve the Android application ID and signing certificate so Obtainium can upgrade an existing installation.
3. Package the Mac app as a ZIP with `ditto -c -k --sequesterRsrc --keepParent`. Check the staged diff and release contents for private diary data, credentials, and signing material. Keep installers in GitHub Releases.
4. Commit the changes to `main`. Tag the release commit as `vX.Y.Z` and push the branch and tag to `origin`. Publish one GitHub Release containing both `Monk.Habit.Tracker.apk` and `Monk.Habit.Tracker-macOS-arm64.zip`.
5. Verify that the release tag points to the pushed commit and that both downloadable assets match the locally verified builds. If a build or upload fails, fix it or report the blocker before marking the release complete.
