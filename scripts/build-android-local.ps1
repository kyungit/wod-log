param(
  [ValidateSet("apk", "aab", "all")]
  [string]$Target = "all"
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$androidDir = Join-Path $projectRoot "android"
$outputDir = Join-Path $projectRoot "output\android"

if (-not $env:JAVA_HOME) {
  $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
}

if (-not $env:ANDROID_HOME) {
  $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA "Android\Sdk"
}

$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:NODE_ENV = "production"

if (-not (Test-Path (Join-Path $env:JAVA_HOME "bin\java.exe"))) {
  throw "Java를 찾을 수 없습니다: $env:JAVA_HOME"
}

if (-not (Test-Path $env:ANDROID_HOME)) {
  throw "Android SDK를 찾을 수 없습니다: $env:ANDROID_HOME"
}

New-Item -ItemType Directory -Force -Path $outputDir | Out-Null

Push-Location $androidDir
try {
  if ($Target -eq "apk" -or $Target -eq "all") {
    .\gradlew.bat assembleRelease
    Copy-Item "app\build\outputs\apk\release\app-release.apk" `
      (Join-Path $outputDir "wod-log-v1.0.0-release.apk") -Force
  }

  if ($Target -eq "aab" -or $Target -eq "all") {
    .\gradlew.bat bundleRelease
    Copy-Item "app\build\outputs\bundle\release\app-release.aab" `
      (Join-Path $outputDir "wod-log-v1.0.0-playstore.aab") -Force
  }
}
finally {
  Pop-Location
}

Write-Host "완료: $outputDir"
