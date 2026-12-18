# Development identity only. Expo's generated release variant uses the debug keystore.
param([string]$Architectures = 'arm64-v8a,x86_64')
. "$PSScriptRoot/android-env.ps1"
Push-Location "$PSScriptRoot/.."
try {
    if (!(Test-Path 'android/gradlew.bat')) {
        node node_modules/expo/bin/cli prebuild --platform android --no-install
        if ($LASTEXITCODE) { throw 'Expo prebuild failed' }
    }
    if (!(Select-String -Path android/app/build.gradle -Pattern 'signingConfig signingConfigs.debug' -Quiet)) {
        throw 'Verify test signing before building.'
    }
    $env:NODE_ENV = 'production'
    Push-Location android
    try {
        .\gradlew.bat :app:assembleRelease "-PreactNativeArchitectures=$Architectures" --max-workers=2 -I ../scripts/short-native.gradle
        if ($LASTEXITCODE) { throw 'Android test build failed' }
    } finally { Pop-Location }
    New-Item -ItemType Directory -Force -Path builds | Out-Null
    $output = 'builds/Budget-Phase3-test-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.apk'
    Copy-Item -LiteralPath android/app/build/outputs/apk/release/app-release.apk -Destination $output
    Get-FileHash -LiteralPath $output
} finally { Pop-Location }
