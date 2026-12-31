# ConvertFrom-Json в новых PowerShell уже преобразует ISO-значение в DateTime.
# Повторный Parse через строковое приведение теряет доли секунды.
function Convert-OwnedTimestamp {
  param([Parameter(Mandatory=$true)][object]$Value)
  if ($Value -is [datetime]) { return $Value.ToUniversalTime() }
  return [datetime]::Parse([string]$Value, [cultureinfo]::InvariantCulture,
    [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime()
}
