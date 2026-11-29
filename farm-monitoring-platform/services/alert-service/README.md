# Alert Service

Alert Service lưu cảnh báo vào SQL Server và phát `alert.created` để Notification Service xử lý. Collection đi kèm nằm tại [Alert Service v1](postman/Version7%20%E2%80%93%20Alert%20Service%20v1/).

## Chạy và mở Swagger

Từ `farm-monitoring-platform/deploy`, cấu hình `MSSQL_SA_PASSWORD`, `RABBITMQ_USER` và `RABBITMQ_PASSWORD` theo môi trường dự án. Dùng cùng cấu hình và tên Compose project với stack hiện có.

```powershell
docker compose -f docker-compose.yml -f docker-compose.infra.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.infra.yml ps
docker compose -f docker-compose.yml -f docker-compose.infra.yml logs --tail 80 alert-service
```

- Alert trực tiếp trên máy host dùng `http://localhost:8085/api/v1/alert`.
- Gateway dùng `http://localhost:5000/api/v1`. Gateway chuyển `/api/v1/alerts` và `/api/v1/thresholds` thành `/api/v1/alert/alerts` và `/api/v1/alert/thresholds`.
- Swagger UI tại `http://localhost:8085/api/v1/alert/swagger-ui/index.html`. OpenAPI JSON tại `http://localhost:8085/api/v1/alert/v3/api-docs`. Bấm **Authorize**, dán access token vào `bearerAuth`.
- Với Docker, Alert xác minh JWT qua `AUTH_JWKS_URI=http://user-auth-service:8080/.well-known/jwks.json`. Khi chạy trực tiếp, URL mặc định dùng port `8081`. `JWT_JWK_SET_URI` vẫn có thể dùng làm giá trị dự phòng.

## API và quyền

Đăng nhập qua `POST http://localhost:8081/api/v1/auth/login` với JSON gồm `email` và `password`. Dùng `result.accessToken` làm Bearer token. Các đường dẫn trong bảng dùng Gateway.

| Method | Đường dẫn | Quyền | Kết quả |
|---|---|---|---|
| GET | `/api/v1/alerts` | ADMIN, OPERATOR, USER | `200`, danh sách tại `result` |
| GET | `/api/v1/alerts/{id}` | ADMIN, OPERATOR, USER | `200` hoặc `404` |
| GET | `/api/v1/alerts/node/{nodeId}`, `/status/{status}`, `/node/{nodeId}/status/{status}` dưới tài nguyên `/alerts` | ADMIN, OPERATOR, USER | `200`, danh sách lọc |
| POST | `/api/v1/alerts` | ADMIN, OPERATOR | `201`, cảnh báo `NEW` tại `result` |
| PATCH | `/api/v1/alerts/{id}/acknowledge` | ADMIN, OPERATOR | `200`, trạng thái `ACKNOWLEDGED` |
| PATCH | `/api/v1/alerts/{id}/resolve` | ADMIN, OPERATOR | `200`, trạng thái `RESOLVED` |
| GET | `/api/v1/thresholds` | ADMIN | `200`, mảng JSON |
| PUT | `/api/v1/thresholds` | ADMIN | `200`, lưu theo cặp phạm vi farm và mã cảm biến |

`GET /api/v1/alerts` nhận bộ lọc kết hợp `nodeId`, `missionId`, `status`, `severity`, `alertType`. Ví dụ `GET /api/v1/alerts?status=NEW&severity=HIGH`. Trạng thái hợp lệ đi qua `NEW → ACKNOWLEDGED → RESOLVED`. Thiếu hoặc sai token trả `401`. Token hợp lệ nhưng thiếu quyền trả `403`. Chuyển trạng thái sai trả `409`.

Threshold dùng `farmId` hoặc `null` cho cấu hình toàn cục, kèm `sensorCode`, `minValue`, `maxValue` và `severity`. Giá trị ngưỡng phải hữu hạn và `minValue <= maxValue`.

## Event và dữ liệu

| Hướng | Routing key trên exchange `farm.events` | Cách xử lý |
|---|---|---|
| Nhận | `readings.synced` | Queue `alert.readings.synced`. Đọc ngưỡng và tạo `OUT_OF_RANGE` khi vượt ngưỡng. Xử lý chống trùng theo `readingId`. |
| Nhận | `mission.status_changed` | Queue `alert.mission.status_changed`. `FAILED` tạo `MISSION_FAILED/CRITICAL`, `PARTIAL` tạo `COLLECTION_FAILED/HIGH`, `COMPLETED` không tạo cảnh báo. |
| Phát | `alert.created` | Alert và bản ghi Outbox được lưu trong cùng transaction. Scheduler phát event cho Notification Service. |

SQL Server dùng `alert_db`. Các bảng chính là `dbo_AL_Alerts`, `dbo_AL_OutboxEvents` và `sensor_thresholds`. Khi kiểm tra ca Mission, đối chiếu `missionId`, `alertType`, `severity` và `nodeId` nếu có.

## Tái hiện một cảnh báo

1. Import collection gồm 6 request vào Postman. Trong **Variables**, điền tài khoản test ADMIN hoặc OPERATOR vào `email`, `password` và UUID node thử nghiệm vào `nodeId`. `alerts_base` mặc định là Gateway. Dùng `http://localhost:8085/api/v1/alert` để gọi Alert trực tiếp.
2. Chạy **Đăng nhập**, rồi **Tạo cảnh báo thủ công**. Postman tự lưu token và `alertId`. Xác nhận `201`, `OUT_OF_RANGE`, `HIGH`, `NEW`.
3. Chạy **Xem cảnh báo**, **Acknowledge** rồi **Resolve**. Các request trả `200`. Gọi lại **Xem cảnh báo** để xác nhận trạng thái `RESOLVED`.
4. Xóa giá trị token và mật khẩu khỏi collection trước khi chia sẻ bản export.

Khi nghiệm thu bàn giao, một thành viên khác dùng trang này và collection để chạy service và tái hiện bước 1–3. Ghi kết quả vào Jira Task 15.
