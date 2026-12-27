$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$resourceGroup = 'dxblive-sites'
$appName = 'dxblive-sites'
$apiOrigin = 'https://dxblive-sites-ezd3b8bkemfcezce.uaenorth-01.azurewebsites.net'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$work = Join-Path $env:TEMP "wss-runtime-$stamp"
$package = Join-Path $root "deploy\wss-runtime-$stamp.zip"

New-Item -ItemType Directory -Path $work -Force | Out-Null
try {
  Write-Host 'Building frontend...'
  Push-Location (Join-Path $root 'frontend')
  $env:VITE_API_URL = $apiOrigin
  npm.cmd run build
  Pop-Location

  Write-Host 'Bundling backend runtime...'
  & (Join-Path $root 'frontend\node_modules\.bin\esbuild.cmd') `
    (Join-Path $root 'backend\src\server.js') --bundle --platform=node --format=esm `
    --outfile=(Join-Path $work 'server.mjs')
  Copy-Item (Join-Path $root 'backend\launcher.cjs') (Join-Path $work 'launcher.cjs')
  Copy-Item (Join-Path $root 'frontend\dist') (Join-Path $work 'public') -Recurse

  Write-Host 'Preserving the existing App Service settings and enabling package mode...'
  az webapp config appsettings set --resource-group $resourceGroup --name $appName `
    --settings WEBSITE_RUN_FROM_PACKAGE=1 SCM_DO_BUILD_DURING_DEPLOYMENT=false ENABLE_ORYX_BUILD=false | Out-Null

  if (Test-Path $package) { Remove-Item -LiteralPath $package -Force }
  Compress-Archive -Path (Join-Path $work '*') -DestinationPath $package -CompressionLevel Optimal
  Write-Host "Deploying runtime-only package: $package"
  az webapp deploy --resource-group $resourceGroup --name $appName --src-path $package --type zip --async false | Out-Host
  az webapp restart --resource-group $resourceGroup --name $appName | Out-Null
  Write-Host 'Deployment submitted and existing App Service restarted.'
  Write-Host "Package: $package"
}
finally {
  Pop-Location -ErrorAction SilentlyContinue
  if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
