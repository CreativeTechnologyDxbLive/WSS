$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$resourceGroup = 'dxblive-sites'
$appName = 'dxblive-sites'
$apiOrigin = 'https://dxblive-sites-ezd3b8bkemfcezce.uaenorth-01.azurewebsites.net'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$work = Join-Path $env:TEMP "wss-runtime-clean-$stamp"
$backupDir = Join-Path $PSScriptRoot 'backup'
$package = Join-Path $backupDir "wss-runtime-$stamp.zip"
$localPort = 5097

New-Item -ItemType Directory -Path $work -Force | Out-Null
try {
  Write-Host 'Building frontend...'
  if (Test-Path (Join-Path $root 'frontend\dist')) { Remove-Item -LiteralPath (Join-Path $root 'frontend\dist') -Recurse -Force }
  Push-Location (Join-Path $root 'frontend')
  $env:VITE_API_URL = $apiOrigin
  $env:VITE_BASE = '/'
  npm.cmd run build
  Pop-Location
  if (-not (Test-Path (Join-Path $root 'frontend\dist\index.html'))) { throw 'Frontend build did not produce dist/index.html.' }

  Write-Host 'Bundling backend runtime...'
  $serverOut = Join-Path $work 'server.mjs'
  $esbuildBanner = "--banner:js=import { createRequire } from 'module'; const require = createRequire(import.meta.url);"
  & (Join-Path $root 'frontend\node_modules\.bin\esbuild.cmd') `
    (Join-Path $root 'backend\src\server.js') --bundle --platform=node --format=esm `
    $esbuildBanner `
    "--outfile=$serverOut"
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $serverOut)) { throw 'Backend bundle failed.' }
  Copy-Item (Join-Path $root 'backend\launcher.cjs') (Join-Path $work 'launcher.cjs')
  Copy-Item (Join-Path $root 'frontend\dist\index.html') (Join-Path $work 'index.html')
  Copy-Item (Join-Path $root 'frontend\dist\assets\*') $work -Recurse
  Set-Content -LiteralPath (Join-Path $work 'build-id.txt') -Value $stamp -NoNewline

  $packageIndex = Join-Path $work 'index.html'
  if (-not (Test-Path $packageIndex)) { throw 'Runtime package is missing the frontend index.html.' }
  if (Get-ChildItem $work -Recurse -Directory -Filter 'node_modules' -ErrorAction SilentlyContinue) { throw 'Runtime package must not contain node_modules.' }

  Write-Host 'Validating the bundled runtime locally...'
  $env:PORT = "$localPort"
  $env:NODE_ENV = 'test'
  $localProcess = Start-Process -FilePath 'node' -ArgumentList (Join-Path $work 'launcher.cjs') -WorkingDirectory $work -PassThru -RedirectStandardOutput (Join-Path $work 'local.stdout.log') -RedirectStandardError (Join-Path $work 'local.stderr.log')
  try {
    $ready = $false
    for ($attempt = 1; $attempt -le 30; $attempt++) {
      Start-Sleep -Seconds 1
      try { $health = Invoke-WebRequest "http://127.0.0.1:$localPort/api/health" -UseBasicParsing -TimeoutSec 3; if ($health.StatusCode -eq 200) { $ready = $true; break } } catch {}
    }
    if (-not $ready) { throw "Local runtime did not become healthy. $((Get-Content (Join-Path $work 'local.stderr.log') -Raw -ErrorAction SilentlyContinue))" }
    $assetName = [regex]::Match((Get-Content $packageIndex -Raw), 'assets/([^"'']+\.(?:js|css))').Groups[1].Value
    if (-not $assetName) { throw 'Frontend index does not reference a JavaScript or CSS asset.' }
    $assetPath = Join-Path $work $assetName
    if (-not (Test-Path $assetPath)) { throw "Referenced frontend asset is missing from package: $assetName" }
    foreach ($route in @('/', '/admin', '/display/day-1-landscape-slides', '/display/day-2-landscape-slides')) {
      $check = Invoke-WebRequest "http://127.0.0.1:$localPort$route" -UseBasicParsing -TimeoutSec 5
      if ($check.StatusCode -ne 200) { throw "Local route $route returned $($check.StatusCode)." }
    }
    $assetCheck = Invoke-WebRequest "http://127.0.0.1:$localPort/assets/$assetName" -UseBasicParsing -TimeoutSec 5
    if ($assetCheck.StatusCode -ne 200 -or $assetCheck.Content.Length -lt 1000 -or $assetCheck.Headers['Content-Type'] -match 'text/html') { throw 'Local frontend asset validation failed.' }
    Write-Host 'Local runtime validation passed.'
  } finally {
    if ($localProcess -and -not $localProcess.HasExited) { Stop-Process -Id $localProcess.Id -Force }
    Remove-Item Env:PORT -ErrorAction SilentlyContinue
    Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
  }

  Write-Host 'Preserving the existing App Service settings and enabling package mode...'
  az webapp config appsettings set --resource-group $resourceGroup --name $appName `
    --settings WEBSITE_RUN_FROM_PACKAGE=1 SCM_DO_BUILD_DURING_DEPLOYMENT=false ENABLE_ORYX_BUILD=false | Out-Null
  $siteId = az webapp show --resource-group $resourceGroup --name $appName --query id -o tsv
  $webConfigId = "$siteId/config/web"
  az resource update --ids $webConfigId --set properties.appCommandLine='node /home/site/wwwroot/launcher.cjs' -o none
  if ($LASTEXITCODE -ne 0) { throw 'Failed to preserve the App Service launcher configuration.' }

  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
  if (Test-Path $package) { Remove-Item -LiteralPath $package -Force }
  Compress-Archive -Path (Join-Path $work '*') -DestinationPath $package -CompressionLevel Optimal
  Write-Host "Deploying runtime-only package: $package"
  az webapp deploy --resource-group $resourceGroup --name $appName --src-path $package --type zip --async false | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "Azure ZIP upload failed with exit code $LASTEXITCODE. Inspect the Kudu deployment log before retrying." }
  az webapp config appsettings set --resource-group $resourceGroup --name $appName `
    --settings WEBSITE_RUN_FROM_PACKAGE=1 SCM_DO_BUILD_DURING_DEPLOYMENT=false ENABLE_ORYX_BUILD=false | Out-Null
  az webapp restart --resource-group $resourceGroup --name $appName | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Azure App Service restart failed with exit code $LASTEXITCODE." }
  Write-Host 'Package uploaded and existing App Service restarted. Verify /api/health and the display routes before declaring success.'
  Write-Host "Package: $package"
}
finally {
  Pop-Location -ErrorAction SilentlyContinue
  if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
