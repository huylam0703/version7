@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0farm-monitoring-platform\deploy" || exit /b 1

echo === Demo thong bao vuot nguong ===
echo.
echo RabbitMQ:   http://localhost:15672/
echo Exchange:   http://localhost:15672/#/exchanges/%%2F/farm.events
echo Nguong:     http://localhost:5173/alerts/thresholds
echo Canh bao:   http://localhost:5173/alerts
echo Thong bao:  http://localhost:5173/notifications
echo.
echo 1. Dang nhap web bang admin da cau hinh qua NOTIFICATION_ADMIN_ID.
echo 2. De thu luong so do, luu nguong SOIL_MOISTURE tu 20 den 35 cho tat ca nong trai.
echo 3. Dang nhap RabbitMQ bang RABBITMQ_USER va RABBITMQ_PASSWORD trong deploy\.env.
echo 4. Mo farm.events, chon Publish message va dien mot mau ben duoi.
echo    De trong Headers, giu Payload encoding la String.
echo 5. Bam Publish message. Mo trang Thong bao de kiem tra.
echo.

powershell.exe -NoProfile -Command ^
    "$ErrorActionPreference = 'Stop';" ^
    "$now = [DateTime]::UtcNow.ToString('o');" ^
    "$nodeId = 'a51b3189-cc17-4fc9-879e-777b504af217';" ^
    "$above = Get-Random -Minimum 36 -Maximum 66;" ^
    "$below = Get-Random -Minimum 1 -Maximum 20;" ^
    "$battery = Get-Random -Minimum 2 -Maximum 10;" ^
    "$reading = Get-Random -Minimum 36 -Maximum 66;" ^
    "$samples = @(" ^
    "  @{ Title = '1. Do am dat tren nguong - thong bao truc tiep'; Key = 'alert.created'; Body = [ordered]@{ alertId = [guid]::NewGuid().ToString(); type = 'OUT_OF_RANGE'; severity = 'MEDIUM'; message = ('Demo: Do am dat {0}%% vuot nguong tren 35%%.' -f $above); triggerValue = $above; triggeredAt = $now } };" ^
    "  @{ Title = '2. Do am dat duoi nguong - thong bao truc tiep'; Key = 'alert.created'; Body = [ordered]@{ alertId = [guid]::NewGuid().ToString(); type = 'OUT_OF_RANGE'; severity = 'HIGH'; message = ('Demo: Do am dat {0}%% thap hon nguong duoi 20%%.' -f $below); triggerValue = $below; triggeredAt = $now } };" ^
    "  @{ Title = '3. Pin yeu - thong bao truc tiep'; Key = 'alert.created'; Body = [ordered]@{ alertId = [guid]::NewGuid().ToString(); type = 'LOW_BATTERY'; severity = 'HIGH'; message = ('Demo: Pin cam bien con {0}%%.' -f $battery); triggerValue = $battery; triggeredAt = $now } };" ^
    "  @{ Title = '4. So do do am tren nguong - qua Alert Service'; Key = 'readings.synced'; Body = [ordered]@{ readingId = [guid]::NewGuid().ToString(); nodeId = $nodeId; sensorCode = 'SOIL_MOISTURE'; value = $reading; unit = '%%'; measuredAt = $now } }" ^
    ");" ^
    "foreach ($sample in $samples) {" ^
    "  Write-Output ('=== ' + $sample.Title + ' ===');" ^
    "  Write-Output ('Routing key: ' + $sample.Key) 'Properties: content_type = application/json' 'Payload:';" ^
    "  [ordered]@{ eventId = [guid]::NewGuid().ToString(); eventType = $sample.Key; version = 1; occurredAt = $now; producer = 'manual-demo'; payload = $sample.Body } | ConvertTo-Json -Depth 5;" ^
    "  Write-Output '';" ^
    "}"
if errorlevel 1 (
    echo Khong tao duoc mau JSON.
    popd
    pause
    exit /b 1
)

curl.exe --fail --silent --max-time 5 --output NUL http://localhost:15672/
if errorlevel 1 (
    echo Chua truy cap duoc RabbitMQ. Chay run-project.bat truoc khi demo.
    popd
    pause
    exit /b 1
)

popd
pause
exit /b 0
