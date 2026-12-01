Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$AssetsDir = Join-Path $Root "assets"
$PublicDir = Join-Path $Root "src\mainview\public"
New-Item -ItemType Directory -Force -Path $AssetsDir | Out-Null
New-Item -ItemType Directory -Force -Path $PublicDir | Out-Null

function Render-LongwangBitmap {
    param([int]$Size)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::Transparent)

    $s = [float]$Size
    $pad = $s * 0.04
    $w = $s - ($pad * 2.0)

    # Rounded Obsidian Medallion Crest Base
    $crestPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $radius = $w * 0.24
    $diam = $radius * 2.0
    $x1 = $pad; $y1 = $pad; $x2 = $pad + $w - $diam; $y2 = $pad + $w - $diam
    $crestPath.AddArc($x1, $y1, $diam, $diam, 180, 90)
    $crestPath.AddArc($x2, $y1, $diam, $diam, 270, 90)
    $crestPath.AddArc($x2, $y2, $diam, $diam, 0, 90)
    $crestPath.AddArc($x1, $y2, $diam, $diam, 90, 90)
    $crestPath.CloseFigure()

    $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        [System.Drawing.PointF]::new(0, 0),
        [System.Drawing.PointF]::new($s, $s),
        [System.Drawing.Color]::FromArgb(255, 5, 16, 24),
        [System.Drawing.Color]::FromArgb(255, 10, 31, 42)
    )
    $g.FillPath($bgBrush, $crestPath)

    # Subtle radial jade & abyssal glow inside crest
    $g.SetClip($crestPath)
    $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $glowPath.AddEllipse($s * 0.12, $s * 0.12, $s * 0.76, $s * 0.76)
    $pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
    $pgb.CenterColor = [System.Drawing.Color]::FromArgb(140, 45, 212, 191)
    $pgb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 6, 16, 24))
    $g.FillEllipse($pgb, $s * 0.12, $s * 0.12, $s * 0.76, $s * 0.76)

    # Imperial Tempest Ocean Waves at base
    $waveBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(135, 15, 118, 110))
    $wavePath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $wavePath.AddBezier($s * 0.04, $s * 0.78, $s * 0.28, $s * 0.68, $s * 0.48, $s * 0.86, $s * 0.96, $s * 0.72)
    $wavePath.AddLine($s * 0.96, $s * 0.98, $s * 0.04, $s * 0.98)
    $wavePath.CloseFigure()
    $g.FillPath($waveBrush, $wavePath)

    # Inner Sacred Gold Ring
    $goldRingPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(215, 245, 158, 11), [Math]::Max(1.2, $s * 0.022))
    $g.DrawEllipse($goldRingPen, $s * 0.14, $s * 0.14, $s * 0.72, $s * 0.72)

    # Secondary Thin Jade Orbit Ring
    $jadeRingPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(170, 45, 212, 191), [Math]::Max(1.0, $s * 0.012))
    $g.DrawEllipse($jadeRingPen, $s * 0.19, $s * 0.19, $s * 0.62, $s * 0.62)

    # Coiled Dragon King S-Arc Ribbon
    $dragonPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(235, 251, 191, 36), [Math]::Max(1.6, $s * 0.038))
    $dragonPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $dragonPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawBezier($dragonPen, $s * 0.23, $s * 0.70, $s * 0.12, $s * 0.34, $s * 0.56, $s * 0.18, $s * 0.78, $s * 0.28)
    $g.DrawBezier($dragonPen, $s * 0.24, $s * 0.30, $s * 0.54, $s * 0.16, $s * 0.86, $s * 0.44, $s * 0.74, $s * 0.72)

    # Crimson Seal Disc + Sovereign Dragon Pearl / Hanzi Emblem
    $sealRect = [System.Drawing.RectangleF]::new($s * 0.27, $s * 0.27, $s * 0.46, $s * 0.46)
    $sealGrad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $sealRect,
        [System.Drawing.Color]::FromArgb(245, 225, 29, 72),
        [System.Drawing.Color]::FromArgb(245, 136, 19, 55),
        45.0
    )
    $g.FillEllipse($sealGrad, $sealRect)
    $g.DrawEllipse($goldRingPen, $sealRect)

    # Imperial Luminous Calligraphic Glyph "龍" inside Crimson Seal
    $fontSize = $s * 0.30
    $fontFamily = New-Object System.Drawing.FontFamily("Microsoft YaHei UI")
    $font = New-Object System.Drawing.Font($fontFamily, $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $textBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 254, 243, 199))
    $shadowBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(140, 20, 5, 10))
    $g.DrawString([char]0x9F8D, $font, $shadowBrush, [System.Drawing.PointF]::new($s * 0.50 + ($s * 0.012), $s * 0.52 + ($s * 0.015)), $sf)
    $g.DrawString([char]0x9F8D, $font, $textBrush, [System.Drawing.PointF]::new($s * 0.50, $s * 0.52), $sf)

    # Top Night-Shining Pearl (夜明珠) crowning the crest
    $pearlRect = [System.Drawing.RectangleF]::new($s * 0.445, $s * 0.095, $s * 0.11, $s * 0.11)
    $pearlBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 167, 243, 208))
    $g.FillEllipse($pearlBrush, $pearlRect)
    $pearlRim = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(240, 251, 191, 36), [Math]::Max(1.0, $s * 0.014))
    $g.DrawEllipse($pearlRim, $pearlRect)

    $g.ResetClip()

    # Outer Gold + Jade Chamfer Border
    $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(230, 245, 158, 11), [Math]::Max(1.5, $s * 0.028))
    $g.DrawPath($borderPen, $crestPath)

    $g.Dispose()
    return $bmp
}

# Save crisp 512x512 master PNGs for TitleBar, Splash & Web Assets
$master = Render-LongwangBitmap -Size 512
$masterPathAssets = Join-Path $AssetsDir "longwang-icon.png"
$masterPathPublic = Join-Path $PublicDir "longwang-crest.png"
$master.Save($masterPathAssets, [System.Drawing.Imaging.ImageFormat]::Png)
$master.Save($masterPathPublic, [System.Drawing.Imaging.ImageFormat]::Png)
$master.Dispose()

# Build multi-resolution PNG-compressed Windows .ico (16, 24, 32, 48, 64, 128, 256)
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$pngBlobs = @()
foreach ($sz in $sizes) {
    $b = Render-LongwangBitmap -Size $sz
    $ms = New-Object System.IO.MemoryStream
    $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $pngBlobs += ,@($sz, $ms.ToArray())
    $ms.Dispose()
    $b.Dispose()
}

$icoPath = Join-Path $AssetsDir "longwang.ico"
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
try {
    # ICONDIR header: reserved=0, type=1 (icon), count=N
    $bw.Write([uint16]0)
    $bw.Write([uint16]1)
    $bw.Write([uint16]$pngBlobs.Count)

    $dataOffset = 6 + (16 * $pngBlobs.Count)
    foreach ($entry in $pngBlobs) {
        $sz = $entry[0]
        $blob = $entry[1]
        $dimByte = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
        $bw.Write($dimByte)            # bWidth
        $bw.Write($dimByte)            # bHeight
        $bw.Write([byte]0)             # bColorCount
        $bw.Write([byte]0)             # bReserved
        $bw.Write([uint16]1)           # wPlanes
        $bw.Write([uint16]32)          # wBitCount
        $bw.Write([uint32]$blob.Length)
        $bw.Write([uint32]$dataOffset)
        $dataOffset += $blob.Length
    }
    foreach ($entry in $pngBlobs) {
        $bw.Write([byte[]]$entry[1])
    }
} finally {
    $bw.Dispose()
    $fs.Dispose()
}

Write-Host "[OK] Generated $masterPathAssets, $masterPathPublic, and $icoPath ($((Get-Item $icoPath).Length) bytes)"
