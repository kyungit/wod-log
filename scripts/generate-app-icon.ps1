Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $root "assets"

function New-Canvas([bool]$Transparent) {
  $bitmap = New-Object System.Drawing.Bitmap 1024, 1024
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.Clear($(if ($Transparent) {
    [System.Drawing.Color]::Transparent
  } else {
    [System.Drawing.ColorTranslator]::FromHtml("#111216")
  }))
  return @($bitmap, $graphics)
}

function Draw-Mark([System.Drawing.Graphics]$Graphics, [bool]$Adaptive) {
  $offset = if ($Adaptive) { 0 } else { 0 }
  $white = [System.Drawing.ColorTranslator]::FromHtml("#F7F7F5")
  $coral = [System.Drawing.ColorTranslator]::FromHtml("#FF6658")

  $Graphics.TranslateTransform(512, 512 + $offset)
  $Graphics.RotateTransform(-12)

  $shaft = New-Object System.Drawing.Pen $white, 42
  $shaft.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $shaft.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $Graphics.DrawLine($shaft, -260, 0, 260, 0)

  $innerPlate = New-Object System.Drawing.Pen $white, 54
  $innerPlate.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $innerPlate.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $Graphics.DrawLine($innerPlate, -250, -64, -250, 64)
  $Graphics.DrawLine($innerPlate, 250, -64, 250, 64)

  $outerPlate = New-Object System.Drawing.Pen $coral, 58
  $outerPlate.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $outerPlate.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $Graphics.DrawLine($outerPlate, -318, -96, -318, 96)
  $Graphics.DrawLine($outerPlate, 318, -96, 318, 96)

  $shaft.Dispose()
  $innerPlate.Dispose()
  $outerPlate.Dispose()
  $Graphics.ResetTransform()

  $check = New-Object System.Drawing.Pen $white, 44
  $check.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $check.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $check.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $points = [System.Drawing.Point[]]@(
    (New-Object System.Drawing.Point 385, 650),
    (New-Object System.Drawing.Point 470, 735),
    (New-Object System.Drawing.Point 650, 560)
  )
  $Graphics.DrawLines($check, $points)
  $check.Dispose()
}

$icon = New-Canvas $false
Draw-Mark $icon[1] $false
$icon[0].Save((Join-Path $assets "icon.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$icon[1].Dispose()
$icon[0].Dispose()

$adaptive = New-Canvas $true
Draw-Mark $adaptive[1] $true
$adaptive[0].Save((Join-Path $assets "adaptive-icon.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$adaptive[1].Dispose()
$adaptive[0].Dispose()
