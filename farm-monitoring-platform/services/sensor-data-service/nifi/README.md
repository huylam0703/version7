# Apache NiFi cho Sensor Data

NiFi đọc file JSON từ `data/inbox/`, lấy access token bằng OAuth 2.0 client credentials và gọi `POST /api/v1/sync-batches` qua API Gateway. Sensor Data tiếp tục kiểm tra quyền ghi, xác thực dữ liệu và chống trùng khi nhận lại bản đo.

## Khởi động

Chuẩn bị thông tin của một OAuth client đã đăng ký trong User Auth, dùng mặc định `nifi-sensor-ingest`. Nếu client chưa có, nhờ người quản trị User Auth cấp client ID và secret. Khi dùng ID khác, cập nhật cả tham số `OAuth Client ID` trong NiFi lẫn `SENSOR_WRITER_CLIENT_IDS` trong cấu hình dưới đây. Giữ các ID đang có quyền ghi trong danh sách.

Từ thư mục gốc dự án, tạo thư mục nhận dữ liệu bằng PowerShell.

```powershell
$nifi = 'services/sensor-data-service/nifi'
New-Item -ItemType Directory -Force -Path "$nifi/data/inbox" | Out-Null
```

Tạo file `services/sensor-data-service/nifi/.env.local` với nội dung sau. Đặt mật khẩu đăng nhập NiFi và khóa mã hóa cấu hình riêng, mỗi giá trị ít nhất 12 ký tự. Git bỏ qua file này.

```dotenv
NIFI_USERNAME=sensor-nifi-admin
NIFI_PASSWORD=<mat-khau-nifi>
NIFI_SENSITIVE_PROPS_KEY=<khoa-ma-hoa-cau-hinh>
SENSOR_WRITER_CLIENT_IDS=uav-simulator-01,nifi-sensor-ingest
```

Dùng `deploy/.env` đã cấu hình cho dự án và chạy các lệnh sau trong cùng cửa sổ PowerShell.

```powershell
$compose = @('--env-file', 'deploy/.env', '--env-file', "$nifi/.env.local",
    '-f', 'deploy/docker-compose.yml', '-f', 'deploy/docker-compose.infra.yml',
    '-f', "$nifi/docker-compose.yml", '--profile', 'nifi')
docker compose @compose up -d
```

1. Mở [NiFi trên máy local](https://localhost:8444/nifi/) và đăng nhập bằng tài khoản trong `.env.local`. Container dùng chứng chỉ HTTPS tự ký cho localhost.
2. Kéo **Process Group** vào canvas, chọn tải lên và chọn file [flow.json](flow.json).
3. Trong **Parameter Contexts**, mở `Sensor Data Ingest` và điền tham số nhạy cảm `OAuth Client Secret`. Hai URL mặc định lần lượt trỏ đến API Gateway và User Auth trên mạng Docker của dự án.
4. Mở **Controller Services** của process group và bật `User Auth client credentials`. Sau đó bấm **Start** trên process group.

## Gửi thử một batch

Mỗi file chứa từ 1 đến 500 bản đo, theo hợp đồng API v1. Lưu với đuôi `.tmp` rồi đổi sang `.json` khi đã ghi xong vào `data/inbox/`. Dùng timestamp ISO 8601 có `Z` và giữ nguyên `measuredAt` khi gửi lại cùng bản đo.

```json
{
  "readings": [
    {
      "nodeId": "esp32-nifi-demo",
      "sensorType": "LIGHT",
      "sensorValue": 120,
      "unit": "lux",
      "valueKind": "PHYSICAL",
      "measuredAt": "2026-12-01T02:00:00Z",
      "collectedAt": "2026-12-01T02:00:01Z",
      "latitude": 10.03,
      "longitude": 105.78
    }
  ]
}
```

| Thư mục | Nội dung |
| --- | --- |
| `data/accepted/` | File gốc của batch được API trả mã `2xx`. |
| `data/receipts/` | Phản hồi API có cùng tên với file lưu, thêm đuôi `.result.json`. Xem `validCount`, `invalidCount`, `duplicateCount` và `items` để biết kết quả từng bản đo. |
| `data/failed/` | File gốc khi API trả `4xx` hoặc khi gửi lại tối đa ba lần vẫn gặp lỗi kết nối hay `5xx`. |

Với batch lỗi, xem mã lỗi hoặc lỗi kết nối trong **Data Provenance** của processor `Send batch to Sensor Data`, rồi đưa file đã sửa trở lại `data/inbox/` để gửi lại. Nếu NiFi gặp lỗi ghi file, batch hoặc phản hồi được giữ trong hàng đợi tại `Archive write errors` cho đến khi được xử lý. Các hàng đợi và cấu hình của NiFi dùng Docker volumes.
