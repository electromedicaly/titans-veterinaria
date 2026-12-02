# Publica el Manual TITANS Veterinaria con control de acceso en Cloudflare (lo lanza PUBLICAR.bat)
$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $PSScriptRoot
$env:CI = "true"                 # sin preguntas interactivas
$log = Join-Path $PSScriptRoot "publicar-registro.txt"
"Publicación iniciada: $(Get-Date)" | Out-File -FilePath $log -Encoding utf8
function Anota($t) { $t | Out-File -FilePath $log -Append -Encoding utf8 }
function Paso($titulo, $comando) {
  Write-Host "`n== $titulo ==" -ForegroundColor Yellow; Anota "`n== $titulo =="
  $salida = cmd /c "$comando 2>&1" | Out-String
  Write-Host $salida; Anota $salida
  return $salida
}
$W = "npx --yes wrangler@4"
Paso "Node" "node -v" | Out-Null
$quien = Paso "Sesión de Cloudflare" "$W whoami"
if ($quien -match "not authenticated|wrangler login") {
  Write-Host "`nSe abrirá el navegador para conectar con tu cuenta de Cloudflare. Pulsa PERMITIR (Allow) en la página que se abre." -ForegroundColor Cyan
  Anota "Iniciando sesión en Cloudflare (wrangler login)..."
  $env:CI = $null
  cmd /c "npx --yes wrangler@4 login"
  $env:CI = "true"
  $quien = Paso "Sesión de Cloudflare (tras iniciar sesión)" "$W whoami"
  if ($quien -match "not authenticated") { Anota "ERROR: no se completó el inicio de sesión"; Write-Host "No se completó el inicio de sesión." -ForegroundColor Red; exit 1 }
}

# Base de datos D1: se reutiliza si ya existe, si no se crea
$id = $null
$lista = Paso "Bases D1 existentes" "$W d1 list --json"
try { $ini = $lista.IndexOf("["); $j = $lista.Substring($ini) | ConvertFrom-Json; $db = $j | Where-Object { $_.name -eq "titans-veterinaria-acceso" }; if ($db) { $id = $db.uuid } } catch {}
if (-not $id) {
  $sal = Paso "Creando la base D1 titans-veterinaria-acceso" "$W d1 create titans-veterinaria-acceso"
  if ($sal -match '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})') { $id = $Matches[1] }
}
if (-not $id) { Anota "ERROR: no se pudo obtener el identificador de la base D1"; Write-Host "ERROR: no se pudo obtener la base D1" -ForegroundColor Red; exit 1 }
Anota "Base D1: $id"; Write-Host "Base D1: $id"
$toml = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "wrangler.toml"))
$toml = [regex]::Replace($toml, 'database_id = "[^"]*"', "database_id = `"$id`"")
[IO.File]::WriteAllText((Join-Path $PSScriptRoot "wrangler.toml"), $toml, (New-Object System.Text.UTF8Encoding($false)))

# Archivos que ya no usa la web (los quita la optimización): se apartan a la carpeta _sobrantes, no se borran
$lista = Join-Path $PSScriptRoot "sobrantes.txt"
if (Test-Path -LiteralPath $lista) {
  foreach ($r in (Get-Content -LiteralPath $lista -Encoding UTF8)) {
    $r = $r.Trim(); if (-not $r) { continue }
    $o = Join-Path $PSScriptRoot $r
    if (Test-Path -LiteralPath $o) {
      $d = Join-Path (Join-Path $PSScriptRoot "_sobrantes") $r
      New-Item -ItemType Directory -Force -Path (Split-Path $d) | Out-Null
      Move-Item -LiteralPath $o -Destination $d -Force
      Anota "Apartado (ya no se usa): $r"
    }
  }
}

# Huella del manual: si index.html cambia, los dispositivos descargan la versión nueva (si no, usan la guardada)
$md5 = (Get-FileHash -Algorithm MD5 -LiteralPath (Join-Path $PSScriptRoot "public\app\index.html")).Hash.ToLower().Substring(0,12)
$toml = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "wrangler.toml"))
$toml = [regex]::Replace($toml, 'VERSION_APP = "[^"]*"', "VERSION_APP = `"$md5`"")
[IO.File]::WriteAllText((Join-Path $PSScriptRoot "wrangler.toml"), $toml, (New-Object System.Text.UTF8Encoding($false)))
Anota "Huella del manual: $md5"

Paso "Creando las tablas" "$W d1 execute titans-veterinaria-acceso --remote --file=schema.sql" | Out-Null
Paso "Publicando el Worker" "$W deploy" | Out-Null
Paso "Secretos configurados" "$W secret list" | Out-Null
Anota "`nFIN: $(Get-Date)"; Write-Host "`nFIN" -ForegroundColor Green
