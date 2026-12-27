# Fetches the runtime that the release names, then the installer itself takes over. Only ASCII here: this shell reads it in another way otherwise.
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$source = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -Encoding UTF8 (Join-Path $source 'package.json') | ConvertFrom-Json).version
$file = ((Get-Content -Raw -Encoding UTF8 (Join-Path $source 'engines\engines.json') | ConvertFrom-Json).engines | Where-Object { $_.id -eq 'runtime' }).files | Where-Object { $_.system -eq 'windows-x64' }
$base = Join-Path $env:USERPROFILE '.wizzed'
$kept = Join-Path $base "engines\files\$($file.sha256)"
$program = Join-Path $base "app\$version\runtime\$($file.path)"
function Test-Right($place) { (Test-Path -LiteralPath $place -PathType Leaf) -and ((Get-FileHash -LiteralPath $place -Algorithm SHA256).Hash -eq $file.sha256) }
if (-not (Test-Right $program)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $kept), (Split-Path $program) | Out-Null
  if (-not (Test-Right $kept)) {
    $draft = "$kept.$PID.tmp"; $why = ''
    try {
      $i = [Array]::IndexOf($args, '--from')
      if ($i -ge 0 -and $i + 1 -lt $args.Count) {
        foreach ($name in $file.sha256, $file.url.Split('/')[-1]) { $place = Join-Path $args[$i + 1] $name; if (Test-Right $place) { Copy-Item -LiteralPath $place $draft; break } }
      }
      if (-not (Test-Path -LiteralPath $draft)) {
        [Console]::Error.WriteLine('The runtime ...')
        try { Invoke-WebRequest -UseBasicParsing -MaximumRedirection 0 -Uri $file.url -OutFile $draft } catch { $why = $_.Exception.Message }
      }
      if (-not (Test-Right $draft)) {
        if (-not $why) { $why = 'the file has another checksum than the release names' }
        [Console]::Error.WriteLine("error ENGINE_NOT_INSTALLED: runtime: $($file.url): $why"); exit 4
      }
      Move-Item -Force -LiteralPath $draft $kept
    } finally { if (Test-Path -LiteralPath $draft) { Remove-Item -Force -LiteralPath $draft } }
  }
  Copy-Item -Force -LiteralPath $kept $program
}
& $program (Join-Path $PSScriptRoot 'install.js') @args
exit $LASTEXITCODE
