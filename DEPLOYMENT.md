# WSS deployment

This project uses two independent deployment targets:

- Frontend: GitHub Pages, built by `.github/workflows/deploy-frontend-pages.yml`.
- Backend: the existing Azure App Service `dxblive-sites` in resource group `dxblive-sites`.

## Frontend

Push `main` to run the Pages workflow. It installs only `frontend` dependencies, builds with:

`VITE_API_URL=https://dxblive-sites-ezd3b8bkemfcezce.uaenorth-01.azurewebsites.net`

The build copies `index.html` to `404.html`, so `/admin` and `/display/...` continue to load on direct navigation and refresh. Do not use a separate frontend server or put backend credentials in the Pages build.

## Permanent Azure deployment standard

All future Azure releases must use the existing App Service and this exact procedure. Do not switch to Oryx, `npm install` on Azure, a nested `public/` package layout, or a different deployment command.

Required App Service configuration:

```text
resource group: dxblive-sites
app name: dxblive-sites
runtime: NODE|24-lts
startup command: node /home/site/wwwroot/launcher.cjs
WEBSITE_RUN_FROM_PACKAGE=1
SCM_DO_BUILD_DURING_DEPLOYMENT=false
ENABLE_ORYX_BUILD=false
PORT=8080
NODE_ENV=production
alwaysOn=true
HTTP/2=true
```

The runtime ZIP must contain these files at its root: `launcher.cjs`, bundled `server.mjs`, `index.html`, flattened frontend assets, and `build-id.txt`. It must not contain `node_modules`. The launcher selects the bundled server, the server listens on `0.0.0.0` and Azure's `PORT`, and `/assets/*` is served from the flattened package assets.

## Backend

Run from the repository root:

```powershell
.\deploy\deploy-wss.ps1
```

The script creates a runtime-only ZIP containing the bundled backend, launcher, and built frontend at the ZIP root. It excludes `node_modules`, sets `WEBSITE_RUN_FROM_PACKAGE=1`, keeps Oryx disabled, deploys only to the existing App Service, and restarts that App Service. It does not change MongoDB data or delete resources.

The backend must listen on `0.0.0.0` and use Azure's `PORT`. The launcher prefers `/home/site/wwwroot/server.mjs`; the server resolves the frontend from `process.cwd()` first because Run-From-Package mounts the ZIP at the working directory.

Exact commands used by the successful release:

```powershell
Set-Location 'C:\Users\DXB Live\Desktop\WSS'
.\deploy\deploy-wss.ps1
```

The script performs the clean Vite build, esbuild backend bundle, root-layout ZIP creation, local runtime validation, Azure settings preservation, synchronous ZIP deployment, and existing App Service restart. It keeps the generated rollback ZIP in `deploy/backup/`.

## Verification

Before declaring a deployment successful, verify:

```powershell
$api = 'https://events.dxblive.com'
$health = Invoke-RestMethod "$api/api/health"
$health
Invoke-WebRequest "$api/admin" -UseBasicParsing
Invoke-WebRequest "$api/display/day-1-landscape-slides" -UseBasicParsing
Invoke-WebRequest "$api/display/day-2-landscape-slides" -UseBasicParsing
$html = (Invoke-WebRequest "$api/" -UseBasicParsing).Content
$assets = [regex]::Matches($html, '(?:src|href)="([^"?]+)"') | ForEach-Object { $_.Groups[1].Value }
$assets | ForEach-Object { Invoke-WebRequest "$api/$($_.TrimStart('./'))" -UseBasicParsing }
```

Then use the Pages URL to test admin login, authenticated agenda/announcement operations, authenticated image upload, draft/schedule behavior, and both display routes. Test records must be named with a `deployment-verification-` prefix and removed after successful verification so existing production data is preserved.

## Root cause recorded for the 2026-12-27 incident

Azure's deployment API reported `Run-From-Zip` success, but the running app continued returning the SPA fallback for `/assets/*`, proving that the newly uploaded package was not the mounted runtime. The durable application fixes are a root-layout runtime ZIP, an explicit `0.0.0.0` listener, the CommonJS `createRequire` compatibility banner, an explicit launcher, and frontend-root resolution that requires both `index.html` and `assets/`. A deployment record alone is not a health check.

## 2026-12-27 clean deployment audit

- Local production build passed; the bundled runtime passed local `/api/health`, `/`, `/admin`, and both slide-route checks.
- Successful OneDeploy record observed: `db6b9c9f-e257-4104-bf78-5830308eb261` (status 4), but live verification showed the App Service continued serving the previous runtime.
- Recovery attempts using `WEBSITE_RUN_FROM_PACKAGE=0` failed in Kudu with deployment status 3. The stop-first experiment was removed from the reusable script; it preserves Run-From-Package and does not delete SitePackages.
- The deployment is **not marked successful** because live health and JavaScript/CSS MIME checks did not remain healthy after package activation. Existing MongoDB data and App Service configuration backups remain preserved in `deploy/backup/`.
## 2026-12-27 deployment investigation

The local production build and bundled runtime validation passed. Azure OneDeploy accepted the clean runtime package with deployment IDs `6b3407f8-0443-4bc1-aab7-5db1683afe8d` and `0d1e8c51-8c90-40eb-99e4-1e94541d0c69`; both reported `RuntimeSuccessful`.

The confirmed stale-state symptom is that Azure continued serving the previous `buildId` and returned the SPA `index.html` for JavaScript/CSS asset URLs after a successful package upload. Kudu deployment logs showed `packagename.txt` being updated and Run-From-Zip being selected, so the upload itself was not the failure. The active container/package mount did not expose the expected asset tree, and a stop/start did not restore HTTP service. This is an App Service package activation/runtime state issue, not a frontend build failure.

Permanent safeguards added:

- `deploy/deploy-wss.ps1` uses a runtime-only package, excludes `node_modules`, disables Oryx, validates the bundled runtime locally, writes a build ID, and uses OneDeploy ZIP with synchronous runtime status.
- The backend health endpoint reports the build ID and mounted asset roots.
- Asset serving checks the root, `dist/assets`, and `public/dist/assets` layouts so a missing mount cannot silently look like a valid SPA asset response.
- Existing app settings, launcher configuration, backups, MongoDB data, and the DoNotDelete lock were preserved.

This deployment was superseded by the verified deployment below.

## Verified deployment: 2026-12-27

The last working procedure was reproduced from the repository script and Azure settings: clean `frontend/dist`, run the Vite production build with the configured API origin, bundle `backend/src/server.js` with esbuild, place `launcher.cjs`, `server.mjs`, `index.html`, all compiled frontend files, and `build-id.txt` at the ZIP root, exclude `node_modules`, validate the bundled runtime locally, set Run-From-Package/Oryx settings, deploy with synchronous `az webapp deploy --type zip`, restart the existing App Service, and verify the public endpoints.

The package currently preserved for rollback is:

`deploy/backup/wss-runtime-20261227-221656.zip`

It is a 36,489,302-byte runtime-only ZIP with SHA-256 `4980EC0F3869556E8282944B25C5DDC8430FE5CDC9B674F24A59F8B0F468772C`, root `index.html`, `launcher.cjs`, `server.mjs`, `build-id.txt`, and no `node_modules`. Frontend assets are intentionally flattened beside `index.html`; the backend maps `/assets/*` to those files because the previous nested `public/` layout was not exposed by the active App Service mount.

Kudu recorded the deployment as `20261227181737.zip` in `SitePackages/packagename.txt` and logged `Skipping build. Project type: Run-From-Zip` followed by `Deployment successful`. The first post-deployment probe through the Azure default hostname was stale, but the canonical custom hostname served the new build after activation completed. The confirmed application-level root cause was stale/lagging package activation plus a package layout that depended on a nested frontend directory not visible to the mounted runtime. The permanent fix is the root-level runtime layout, explicit launcher/listener, build ID and asset health diagnostics, and verification through the canonical hostname rather than trusting the deployment status alone.

Deployment ID: `c234f3f9-5bed-4c78-ae72-91540d4f9d71` (`RuntimeSuccessful`). Azure reported site start success after 66 seconds; the full script completed successfully in approximately 100 seconds from package deployment start.

Final live checks through `https://events.dxblive.com`:

- `/api/health`: HTTP 200, build ID `20261227-221656`, timezone `Asia/Dubai`.
- `/admin`: HTTP 200.
- `/display/day-1-landscape-slides`: HTTP 200.
- `/display/day-2-landscape-slides`: HTTP 200.
- `assets/index-DTVAeKeN.js`: HTTP 200, JavaScript content type, 208,432 bytes.
- `assets/index-zNgiSI_n.css`: HTTP 200, CSS content type, 40,948 bytes.

For the next release, run `.\deploy\deploy-wss.ps1` from the repository root, retain the generated ZIP under `deploy/backup/`, and do not declare success until the same custom-hostname checks and actual JS/CSS checks pass. Existing App Service settings, MongoDB data, and the DoNotDelete lock were preserved.

## 2026-12-27 display-route incident fix

The display pages were returning HTTP 200 but rendering blank because the production Vite build used `./assets/...`. On `/display/day-1-landscape-slides` and `/display/day-2-landscape-slides`, browsers resolved those URLs as `/display/assets/...`; the SPA fallback returned `index.html` with `text/html`, and the browser rejected it as a JavaScript module. The live console error was: `Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html"`.

The permanent fix is `VITE_BASE=/` for Azure builds, while the GitHub Pages workflow continues to use `VITE_BASE=./`. The backend also trusts the Azure proxy so newly generated upload URLs use HTTPS, and legacy HTTP slide URLs are normalized to HTTPS in the slide API response.

Deployment ID: `c1e3d35d-396d-4214-95d6-bf33cfed37de` (`RuntimeSuccessful`). Build ID: `20261227-231556`.

Visual browser verification after deployment:

- Day 1 loaded the uploaded `Group 115.png` slide; image natural size was 3701 × 1775.
- Day 2 loaded the configured default SVG slide; both default Day 2 SVG assets returned HTTP 200 with `image/svg+xml`.
- Both pages loaded root-relative JavaScript and CSS assets and no longer showed the module MIME error.
- MongoDB currently contains one published landscape slide for Day 1 and zero uploaded landscape slide records for Day 2; Day 2 therefore correctly uses its two built-in default SVG slides until an admin upload is made.
