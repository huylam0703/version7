@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0farm-monitoring-platform\deploy" || exit /b 1

set "recovery="
if /i "%~1"=="--recovery" set "recovery=-f docker-compose.local-recovery.yml"
if not "%~1"=="" if not defined recovery goto usage

if not exist .env (
    echo Missing deploy\.env. Copy deploy\.env.example to deploy\.env and configure it.
    goto failed
)

docker info >nul 2>&1
if errorlevel 1 (
    echo Docker is unavailable. Start Docker Desktop in Linux container mode and try again.
    goto failed
)

rem Keep the recovery database if the existing SQL Server container uses it.
if not defined recovery (
    powershell.exe -NoProfile -Command "$id = docker compose -f docker-compose.yml -f docker-compose.infra.yml ps -a -q sqlserver; if ($id) { $container = docker inspect $id | ConvertFrom-Json; if ($container.Mounts.Name -contains 'farm-monitoring_sqldata_recovery') { exit 0 } }; exit 1"
    if not errorlevel 1 set "recovery=-f docker-compose.local-recovery.yml"
)
if defined recovery if not exist docker-compose.local-recovery.yml goto missing_recovery

docker compose -f docker-compose.yml -f docker-compose.infra.yml %recovery% up -d --build --wait --wait-timeout 300
set "startup_result=%errorlevel%"

echo.
echo === Trang thai container Docker Compose ===
docker compose -f docker-compose.yml -f docker-compose.infra.yml %recovery% ps --all
if errorlevel 1 goto failed
powershell.exe -NoProfile -Command "$ids = docker compose -f docker-compose.yml -f docker-compose.infra.yml %recovery% ps --all --quiet; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; Write-Output ('Tong so container: {0}' -f @($ids).Count)"
if errorlevel 1 goto failed
if not "%startup_result%"=="0" goto failed

echo.
echo === Dia chi dich vu ===
echo Giao dien:     http://localhost:5173/
echo API Gateway:  http://localhost:5000/
echo RabbitMQ:     http://localhost:15672/
echo Nguong:       http://localhost:5173/alerts/thresholds
echo Canh bao:     http://localhost:5173/alerts
echo Thong bao:    http://localhost:5173/notifications
echo Noti health:  http://localhost:8086/health
echo SQL Server:   localhost,14330
echo Redis:        localhost:6379
popd
pause
exit /b 0

:usage
echo Usage: run-project.bat [--recovery]
goto failed

:missing_recovery
echo Missing deploy\docker-compose.local-recovery.yml.

:failed
popd
pause
exit /b 1
