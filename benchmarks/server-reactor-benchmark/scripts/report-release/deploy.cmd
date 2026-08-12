@echo off
setlocal

set "ROOT_DIR=%~dp0"
set "HOST_VALUE=%HOST%"
if "%HOST_VALUE%"=="" set "HOST_VALUE=0.0.0.0"
set "PORT_VALUE=%PORT%"
if "%PORT_VALUE%"=="" set "PORT_VALUE=4813"
set "DATA_VALUE=%DATA%"
if "%DATA_VALUE%"=="" set "DATA_VALUE=all"
set "NODE_VERSION_VALUE=%NODE_VERSION%"
if "%NODE_VERSION_VALUE%"=="" set "NODE_VERSION_VALUE=24.12.0"
set "AUTO_INSTALL_NODE_VALUE=%AUTO_INSTALL_NODE%"
if "%AUTO_INSTALL_NODE_VALUE%"=="" set "AUTO_INSTALL_NODE_VALUE=1"
set "AUTO_INSTALL_DEPS_VALUE=%AUTO_INSTALL_DEPS%"
if "%AUTO_INSTALL_DEPS_VALUE%"=="" set "AUTO_INSTALL_DEPS_VALUE=1"

if /I "%DATA_VALUE%"=="all" (
  set "JSON_PATH=%ROOT_DIR%results\all-runtime-benchmark-results.json"
) else if /I "%DATA_VALUE%"=="core" (
  set "JSON_PATH=%ROOT_DIR%results\core-benchmark-results.json"
) else (
  set "JSON_PATH=%DATA_VALUE%"
)

where node >nul 2>nul
if errorlevel 1 (
  if not "%AUTO_INSTALL_NODE_VALUE%"=="1" (
    echo Node.js 24 is required, but node was not found in PATH.
    exit /b 1
  )
  call :install_node
  goto after_node_check
)

for /f "usebackq delims=" %%v in (`node -p "process.versions.node.split('.')[0]"`) do set "NODE_MAJOR=%%v"
if not "%NODE_MAJOR%"=="24" (
  if not "%AUTO_INSTALL_NODE_VALUE%"=="1" (
    for /f "usebackq delims=" %%v in (`node -v`) do set "CURRENT_NODE_VERSION=%%v"
    echo Node.js 24.x is required. Current version: %CURRENT_NODE_VERSION%
    exit /b 1
  )
  call :install_node
)

:after_node_check

if "%AUTO_INSTALL_DEPS_VALUE%"=="1" (
  if not exist "%ROOT_DIR%node_modules" (
    echo Installing package dependencies if any...
    pushd "%ROOT_DIR%"
    npm install --omit=dev
    if errorlevel 1 exit /b 1
    popd
  )
)

echo Starting server-reactor benchmark report
echo Data: %JSON_PATH%
echo URL:  http://%HOST_VALUE%:%PORT_VALUE%/runtime-compare

node "%ROOT_DIR%report-server.mjs" "%JSON_PATH%" --host "%HOST_VALUE%" --port "%PORT_VALUE%"
exit /b %ERRORLEVEL%

:install_node
where volta >nul 2>nul
if errorlevel 1 (
  echo Volta is required for automatic Node install on Windows.
  echo Install Volta from https://volta.sh, then rerun this script.
  exit /b 1
)
echo Installing Node.js %NODE_VERSION_VALUE% through Volta...
volta install node@%NODE_VERSION_VALUE%
if errorlevel 1 exit /b 1
exit /b 0
