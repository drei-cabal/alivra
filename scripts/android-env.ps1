# Use the existing local SDK and JDK without changing system settings.
$ErrorActionPreference = 'Stop'
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
if (!$env:JAVA_HOME -and (Test-Path "$env:LOCALAPPDATA\Android\jdk17\bin\java.exe")) {
    $env:JAVA_HOME = "$env:LOCALAPPDATA\Android\jdk17"
}
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\emulator;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:Path"
$env:EXPO_NO_TELEMETRY = '1'
$env:CI = '1'
