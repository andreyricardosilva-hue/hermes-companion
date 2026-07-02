# Hermes Companion - conector (Windows / PowerShell 5+)
# ------------------------------------------------------------------------------
# Roda na maquina onde o seu Hermes ja esta instalado. Liga o API server oficial,
# sobe um tunel de saida (cloudflared) sem conta/login, e mostra como parear o app.
# O link/chave de pareamento e um SEGREDO (da acesso ao seu agente) - nao compartilhe.
#
# Uso:
#   ./install.ps1                  # tunel anonimo + pareamento
#   ./install.ps1 -Named           # dica de tunel fixo (sua conta Cloudflare gratis)
#   ./install.ps1 -InstallService  # mantem o tunel no boot (tarefa ONLOGON)
#   ./install.ps1 -Port 8642
# ------------------------------------------------------------------------------
param(
  [int]$Port = 8642,
  [switch]$Named,
  [switch]$InstallService,
  [string]$Name = $env:COMPUTERNAME
)
$ErrorActionPreference = 'Stop'
$Scheme = 'hermes-agent'
$HermesHome = if ($env:HERMES_HOME) { $env:HERMES_HOME } else { Join-Path $env:USERPROFILE '.hermes' }
$EnvFile = Join-Path $HermesHome '.env'
$ConnectorDir = Join-Path $env:USERPROFILE '.hermes-connector'
$TunnelLog = Join-Path $ConnectorDir 'tunnel.log'
New-Item -ItemType Directory -Force -Path $ConnectorDir, $HermesHome | Out-Null

function Log($m)  { Write-Host "[hermes] $m" -ForegroundColor Cyan }
function Warn($m) { Write-Host "[hermes] $m" -ForegroundColor Yellow }

function Read-EnvVar($key) {
  if (Test-Path $EnvFile) {
    $line = Select-String -Path $EnvFile -Pattern "^$key=" -ErrorAction SilentlyContinue | Select-Object -Last 1
    if ($line) { return ($line.Line -split '=', 2)[1] }
  }
  return $null
}
function Set-EnvVar($key, $val) {
  $lines = @()
  if (Test-Path $EnvFile) { $lines = Get-Content $EnvFile | Where-Object { $_ -notmatch "^$key=" } }
  $lines += "$key=$val"
  Set-Content -Path $EnvFile -Value $lines -Encoding ASCII
}
function New-Key() {
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}
function Test-Health() {
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 "http://127.0.0.1:$Port/health" | Out-Null; return $true }
  catch { return $false }
}

# 1. chave + flags no .env
$key = Read-EnvVar 'API_SERVER_KEY'
if (-not $key -or $key.Length -lt 24) {
  $key = New-Key; Set-EnvVar 'API_SERVER_KEY' $key; Log 'Chave de acesso gerada.'
} else { Log 'Reusando a API_SERVER_KEY existente.' }
Set-EnvVar 'API_SERVER_ENABLED' 'true'

# 2. garantir o API server
if (Test-Health) {
  Log "API server respondendo em 127.0.0.1:$Port."
} elseif (Get-Command hermes -ErrorAction SilentlyContinue) {
  Log "Iniciando 'hermes gateway'..."
  Start-Process -WindowStyle Hidden hermes -ArgumentList 'gateway'
  for ($i = 0; $i -lt 25; $i++) { if (Test-Health) { break }; Start-Sleep -Seconds 1 }
} else {
  Warn "Comando 'hermes' nao encontrado. Inicie seu Hermes (API server :$Port) e rode de novo."
}

# 3. cloudflared
$cf = Join-Path $ConnectorDir 'cloudflared.exe'
if (-not (Test-Path $cf)) {
  $sys = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($sys) { $cf = $sys.Source }
  else {
    Log 'Baixando cloudflared (Windows)...'
    $arch = if ([Environment]::Is64BitOperatingSystem) { 'amd64' } else { '386' }
    $url = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-$arch.exe"
    Invoke-WebRequest -UseBasicParsing $url -OutFile $cf
  }
}

# 4. tunel
if ($env:HERMES_PUBLIC_URL) {
  $public = $env:HERMES_PUBLIC_URL.TrimEnd('/')
  Log "Usando URL fixa fornecida: $public"
} elseif ($Named) {
  Write-Host ""
  Write-Host "Para uma URL FIXA, use sua conta Cloudflare gratuita:"
  Write-Host "  $cf tunnel login"
  Write-Host "  $cf tunnel create hermes"
  Write-Host "  $cf tunnel route dns hermes hermes.SEU-DOMINIO"
  Write-Host "  $cf tunnel run --url http://127.0.0.1:$Port hermes"
  Write-Host "Depois rode com `$env:HERMES_PUBLIC_URL=... para gerar o pareamento."
  exit 0
} else {
  '' | Set-Content $TunnelLog
  Start-Process -WindowStyle Hidden -FilePath $cf `
    -ArgumentList "tunnel --url http://127.0.0.1:$Port --no-autoupdate" `
    -RedirectStandardOutput $TunnelLog -RedirectStandardError "$TunnelLog.err"
  $public = $null
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    $m = Select-String -Path $TunnelLog, "$TunnelLog.err" -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { $public = $m.Matches[0].Value; break }
  }
  if (-not $public) { Warn "Nao consegui obter a URL do tunel. Veja $TunnelLog"; exit 1 }
}

# 5. pareamento
$link = "$Scheme" + "://pair?v=1&u=" + [uri]::EscapeDataString($public) + "&k=" + [uri]::EscapeDataString($key) + "&n=" + [uri]::EscapeDataString($Name)
Write-Host ""
Log "Hermes pronto para parear:"
Write-Host "    URL:   $public"
Write-Host "    Chave: $key"
Write-Host ""
Log "No app Hermes Companion: 'Escanear QR' (gere um QR com o link abaixo) ou 'inserir manualmente'."
Write-Host "    deep link: $link"

# 6. servico de boot (tarefa ONLOGON)
if ($InstallService) {
  $tr = "`"$cf`" tunnel --url http://127.0.0.1:$Port --no-autoupdate"
  schtasks /Create /TN 'HermesConnector' /TR $tr /SC ONLOGON /F | Out-Null
  Log 'Tarefa ONLOGON criada. Tunel anonimo muda a URL a cada restart - use -Named para URL fixa.'
}
Write-Host ""
Log 'Pronto. Mantenha a sessao ativa (ou use -InstallService para rodar no boot).'
