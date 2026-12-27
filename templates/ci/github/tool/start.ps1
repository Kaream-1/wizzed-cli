# Starts wz in a CI on Windows: .wizzed\tool\start.ps1 <folder with the release> <words for wz>
# The release must have the checksum of wizzed.sha256 beside this file. Otherwise nothing of it is unpacked. It needs no Node.
# Only ASCII here: Windows PowerShell reads it in another way otherwise.
$ErrorActionPreference = 'Stop'
function Fail($why) { [Console]::Error.WriteLine("error RELEASE_REFUSED: $why"); exit 4 }
if ($args.Count -lt 1) { Fail 'the folder with the release is missing' }
$folder = $args[0]; $words = @($args | Select-Object -Skip 1)
$sum, $name = "$(Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'wizzed.sha256'))".Trim() -split '\s+'
if ($sum -cnotmatch '^[0-9a-f]{64}$') { Fail 'wizzed.sha256 does not begin with a checksum' }
if ("$name" -notmatch '^wizzed-[0-9A-Za-z.-]+\.tar\.gz$') { Fail 'wizzed.sha256 names no release' }
$file = Join-Path $folder $name
if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { Fail "$file is not there" }
if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $sum) { Fail "$name has another checksum than .wizzed/tool/wizzed.sha256 names" }
$place = Join-Path ([IO.Path]::GetTempPath()) ('wz-release-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $place | Out-Null
try {
  # This tar cannot open a path with letters of other languages, so it gets a name inside the folder where it runs.
  Copy-Item -LiteralPath $file (Join-Path $place 'release')
  Push-Location -LiteralPath $place
  try { & "$env:SystemRoot\System32\tar.exe" -xzf release } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) { Fail "$name could not be unpacked" }
  $version = (Get-Content -Raw -Encoding UTF8 (Join-Path $place 'package.json') | ConvertFrom-Json).version
  # If only an engine is missing, wz itself says which check could not run.
  & (Join-Path $place 'install\install.cmd') | ForEach-Object { [Console]::Error.WriteLine($_) }
} finally { Remove-Item -Recurse -Force -LiteralPath $place }
$app = Join-Path $env:USERPROFILE ".wizzed\app\$version"
$node = Join-Path $app 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) { Fail 'the runtime could not be installed' }
& $node (Join-Path $app 'core\cli.js') @words
exit $LASTEXITCODE
