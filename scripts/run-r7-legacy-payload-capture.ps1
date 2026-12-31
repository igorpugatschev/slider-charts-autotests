param(
  [Parameter(Mandatory = $true)]
  [string]$LegacyPayloadPath,

  [Parameter(Mandatory = $true)]
  [string]$BuildId,

  [string]$ActivePayloadPath = "$env:LOCALAPPDATA\R7-Office\Editors\data\sdkjs-plugins\{CBDE4269-B6EB-4EDE-82F4-0DC75A77D64E}"
)

function Get-TreeHash {
  param([Parameter(Mandatory = $true)][string]$Root)
  $resolved = (Resolve-Path -LiteralPath $Root).Path
  $lines = foreach ($file in Get-ChildItem -LiteralPath $resolved -File -Recurse) {
    $relative = $file.FullName.Substring($resolved.Length + 1).Replace("\", "/")
    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName).Hash
    "$relative`0$hash"
  }
  $joined = [string]::Join("`n", ($lines | Sort-Object))
  $bytes = [Text.Encoding]::UTF8.GetBytes($joined)
  $sha = [Security.Cryptography.SHA256]::Create()
  return [Convert]::ToHexString($sha.ComputeHash($bytes))
}

function Assert-SafeSwapPath {
  param(
    [Parameter(Mandatory = $true)][string]$Candidate,
    [Parameter(Mandatory = $true)][string]$Parent
  )
  $candidateFull = [IO.Path]::GetFullPath($Candidate)
  $parentFull = [IO.Path]::GetFullPath($Parent).TrimEnd("\") + "\"
  if (-not $candidateFull.StartsWith($parentFull,
      [StringComparison]::OrdinalIgnoreCase) -or
      -not [IO.Path]::GetFileName($candidateFull).StartsWith(
        "$expectedLeaf.legacy-", [StringComparison]::OrdinalIgnoreCase)) {
    throw "UNSAFE_SWAP_CLEANUP_PATH: $candidateFull"
  }
}

$ErrorActionPreference = "Stop"
$expectedLeaf = "{CBDE4269-B6EB-4EDE-82F4-0DC75A77D64E}"
$active = [IO.Path]::GetFullPath($ActivePayloadPath)
$legacy = [IO.Path]::GetFullPath($LegacyPayloadPath)
$activeParent = [IO.Directory]::GetParent($active).FullName

if ([IO.Path]::GetFileName($active) -ne $expectedLeaf -or
    [IO.Path]::GetFileName($activeParent) -ne "sdkjs-plugins") {
  throw "ACTIVE_PAYLOAD_PATH_REJECTED: $active"
}
if (-not (Test-Path -LiteralPath $active -PathType Container)) {
  throw "ACTIVE_PAYLOAD_MISSING: $active"
}
if (-not (Test-Path -LiteralPath $legacy -PathType Container)) {
  throw "LEGACY_PAYLOAD_MISSING: $legacy"
}
if ((Get-Process editors, DesktopEditors, x2t -ErrorAction SilentlyContinue)) {
  throw "R7_PROCESS_RUNNING: закройте все процессы Р-7 до payload swap"
}

$originalHash = Get-TreeHash -Root $active
$legacyHash = Get-TreeHash -Root $legacy
$swapId = [Guid]::NewGuid().ToString("N")
$currentBackup = "$active.current-$swapId"
$legacyCopy = "$active.legacy-$swapId"
$previousBuildId = $env:SLIDER_R7_BUILD_ID
$exitCode = 1

try {
  Move-Item -LiteralPath $active -Destination $currentBackup
  Copy-Item -LiteralPath $legacy -Destination $active -Recurse
  $installedLegacyHash = Get-TreeHash -Root $active
  if ($installedLegacyHash -ne $legacyHash) {
    throw "LEGACY_PAYLOAD_COPY_MISMATCH: $installedLegacyHash != $legacyHash"
  }
  $env:SLIDER_R7_BUILD_ID = $BuildId
  & npm run test:r7:rounding:legacy
  $exitCode = $LASTEXITCODE
} finally {
  if (Test-Path -LiteralPath $active -PathType Container) {
    Move-Item -LiteralPath $active -Destination $legacyCopy
  }
  if (Test-Path -LiteralPath $currentBackup -PathType Container) {
    Move-Item -LiteralPath $currentBackup -Destination $active
  }
  if ($null -eq $previousBuildId) {
    Remove-Item Env:SLIDER_R7_BUILD_ID -ErrorAction SilentlyContinue
  } else {
    $env:SLIDER_R7_BUILD_ID = $previousBuildId
  }
  if ((Test-Path -LiteralPath $active -PathType Container) -and
      (Get-TreeHash -Root $active) -ne $originalHash) {
    throw "ACTIVE_PAYLOAD_RESTORE_MISMATCH: исходный payload не восстановлен"
  }
  if (Test-Path -LiteralPath $legacyCopy -PathType Container) {
    Assert-SafeSwapPath -Candidate $legacyCopy -Parent $activeParent
    Remove-Item -LiteralPath $legacyCopy -Recurse -Force
  }
}

if ($exitCode -ne 0) {
  exit $exitCode
}
Write-Output "Legacy capture завершён; active payload восстановлен: $originalHash"
