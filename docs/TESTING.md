# Testing

## Android

From the repository root:

- .\gradlew.bat assembleDebug builds the debug APK.
- .\gradlew.bat test runs local JVM tests, including Markdown formatting tests.

The Android test files currently cover formatting helpers. Room in-memory, Compose UI and device end-to-end coverage have not yet been added.

## Backend

Use Node.js 20. From backend/ run npm install, then npm test. Tests start mongodb-memory-server and exercise health, authorization, refresh-token rotation and tenant isolation. The first run may need network access to download the MongoDB test binary.
