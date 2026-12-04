# Notification service

Service .NET 10 lưu thông báo web và gửi email cho admin từ sự kiện RabbitMQ.
Database riêng là `notification_db`. Migration chạy khi khởi động service.
OpenAPI trong Development tại `/openapi/v1.json`.

## Web push qua Firebase

Triển khai hiện chỉ nhận đăng ký push có HTTP `Origin: https://fieldline.online`
(`Push:AllowedOrigin` trong Compose). Frontend cũng chặn đăng ký trên localhost
và các tunnel cũ. Khi bấm popup, service worker mở domain công khai này.
Firebase Authentication Authorized domains không dùng để chuyển hay xóa token FCM.
Các token lịch sử hiện không lưu origin, nên không tự xóa token cũ theo domain khi
chưa có cách phân biệt; đặt lại toàn bộ đăng ký cần thông báo cho người dùng đăng ký lại.

- Trong Firebase, đăng ký Web App, bật Cloud Messaging API và lấy khóa VAPID công khai
  trong phần Web Push certificates. Điền các biến `VITE_FIREBASE_*` trong
  [deploy/.env.example](../../deploy/.env.example). Khi chạy Vite trực tiếp, đặt
  cùng các biến trong môi trường frontend.
- Bật `NOTIFICATION_PUSH_ENABLED=true` khi dùng Docker Compose. Khi chạy backend
  trực tiếp, đặt `Push__Enabled=true` và `Push__ProjectId` bằng ID dự án Firebase.
  Backend dùng Application Default Credentials của Google. Với Compose cục bộ,
  thêm override sau và đặt `FIREBASE_CREDENTIALS_FILE` thành đường dẫn tuyệt đối
  tới tệp thông tin xác thực cục bộ. Tài khoản dịch vụ cần quyền gửi FCM.

```yaml
services:
  notification-service:
    environment:
      GOOGLE_APPLICATION_CREDENTIALS: /run/secrets/firebase.json
    volumes:
      - type: bind
        source: ${FIREBASE_CREDENTIALS_FILE:?Set FIREBASE_CREDENTIALS_FILE}
        target: /run/secrets/firebase.json
        read_only: true
```

- Thêm override vào lệnh Compose và build lại `frontend` cùng `notification-service`.
  Mở giao diện qua HTTPS hoặc localhost, đăng nhập bằng tài khoản nhận sự kiện,
  rồi chọn **Enable push** trên trang **Notifications** và cấp quyền trình duyệt.
- Tạo cảnh báo vượt ngưỡng hoặc lỗi nhiệm vụ. Với tab đang mở, chuông và danh
  sách tự cập nhật. Với tab chạy nền, trình duyệt hiện thông báo và mở hộp thư
  khi bấm vào. Nội dung chi tiết nằm trong hộp thư đã xác thực. Thử thêm thao
  tác **Disable push** và đăng xuất trên một trình duyệt.

Push áp dụng cho cả thông báo từ sự kiện RabbitMQ và API tạo thông báo thủ công.
Khi Push được bật, API lưu thông báo và các job gửi đến trình duyệt đã đăng ký của
đúng người nhận trong cùng một giao dịch. Không có trình duyệt đăng ký thì chỉ lưu
hộp thư web. Không tự gửi email hay phát lại thông báo cũ. Worker lưu kết quả trong `PushDeliveries`,
thử lại lỗi tạm thời và xóa đăng ký khi FCM trả về `Unregistered`.

## API web

### Demo cảnh báo vượt ngưỡng

1. Trong môi trường Docker Compose, đặt `NOTIFICATION_ADMIN_ID` thành UUID tài khoản admin. Để thử cả email, đặt `NOTIFICATION_ADMIN_EMAIL`, `NOTIFICATION_EMAIL_ENABLED=true`, `NOTIFICATION_SMTP_HOST` và `NOTIFICATION_SMTP_FROM`. Cấu hình thêm `NOTIFICATION_SMTP_PORT`, `NOTIFICATION_SMTP_SSL`, `NOTIFICATION_SMTP_USERNAME` và `NOTIFICATION_SMTP_PASSWORD` theo máy chủ SMTP. Giữ thông tin đăng nhập ở biến môi trường hoặc file env cục bộ.
2. Chạy stack với cả `docker-compose.yml` và `docker-compose.infra.yml`. Hai service gửi sự kiện lưu công việc vào database rồi thử lại nếu broker chưa xác nhận.
3. Đăng nhập admin và lưu ngưỡng ở trang Thresholds. Có thể cấu hình toàn hệ thống hoặc cho một nông trại. Ngưỡng nông trại ưu tiên hơn ngưỡng toàn hệ thống. Số đo thiếu farm ID áp dụng ngưỡng toàn hệ thống.
4. Dùng [file HTTP](NotificationService.Api/NotificationService.Api.http) qua Gateway để gửi một số đo vật lý hợp lệ với UUID thiết bị. Thử lần lượt giá trị trong ngưỡng, bằng ngưỡng, vượt trên và dưới ngưỡng với thời điểm đo mới cho từng ca. Kiểm tra trang Alerts, trang Notifications và hộp thư admin. ADC thô chỉ so với ngưỡng ADC_COUNT riêng; số đo không hợp lệ không được dùng để so ngưỡng.
5. Chuyển một nhiệm vụ thử sang `FAILED` hoặc `PARTIAL`, rồi kiểm tra cùng tài khoản admin nhận thông báo web và email.

Các endpoint yêu cầu JWT của User Auth. Các thao tác trong hộp thông báo cá nhân
yêu cầu role `ADMIN` hoặc `OPERATOR` và chỉ áp dụng cho thông báo của người đang
đăng nhập. Endpoint tạo yêu cầu role `ADMIN` và chỉ tạo thông báo web.

| Method | Endpoint trực tiếp | Chức năng |
|---|---|---|
| GET | `/api/notifications/me` | Danh sách thông báo của người đăng nhập |
| GET | `/api/notifications/unread-count` | Đếm thông báo chưa đọc |
| POST | `/api/notifications` | Admin tạo thông báo web |
| PATCH | `/api/notifications/{id}/read` | Đánh dấu đã đọc |
| PATCH | `/api/notifications/read-all` | Đánh dấu tất cả đã đọc |
| DELETE | `/api/notifications/{id}` | Xóa thông báo web |

Gateway công khai đường dẫn `/api/v1/notifications/...` và chuyển tiếp sang
`/api/notifications/...` của service này.

Gọi lại thao tác đánh dấu đã đọc giữ nguyên `readAt` ban đầu. Thao tác đọc tất cả
trả về số mục vừa cập nhật. Đánh dấu hoặc xóa ID không có trong hộp thư của người gọi
trả về `404`.

## Nhận sự kiện và chống trùng

Exchange `farm.events` loại topic. Queue mặc định `notification.events`, durable.
Hỗ trợ envelope version 1 trong `contracts/events`, gồm `eventId`, `eventType`,
`version` và `payload`. `eventId` phải là UUID khác rỗng và được giữ nguyên khi gửi lại.

- `alert.created` tạo thông báo từ loại, mức độ và nội dung cảnh báo.
  Noti cũng nhận mã cảm biến từ bản Alert cũ như `AIR_TEMP`, chuẩn hóa thành
  `OUT_OF_RANGE` và giữ mã cảm biến trên tiêu đề.
- `mission.status_changed` tạo thông báo cho trạng thái `FAILED` và `PARTIAL`.
- `Notifications:MissionSource=Direct` là mặc định để tương thích luồng đã có.
  Noti nhận lỗi Mission trực tiếp và bỏ qua `MISSION_FAILED` hoặc `COLLECTION_FAILED`
  có `missionId` từ Alert, tránh thông báo hai lần cho cùng sự cố.
- Khi Alert đã chuyển lỗi Mission thành `alert.created`, đặt
  `Notifications:MissionSource=Alert`. Noti xử lý các cảnh báo đó và bỏ qua sự kiện
  Mission trực tiếp. Các instance phải dùng cùng cấu hình nguồn.

Một giao dịch lưu lịch sử `ProcessedNotificationEvents`, toàn bộ thông báo web và
công việc gửi email `NotificationEmails`. Khóa duy nhất trên event ID xử lý cạnh tranh
giữa nhiều consumer. Xóa thông báo web giữ lại lịch sử sự kiện và công việc email.
Danh sách người nhận được chốt tại lần xử lý thành công đầu tiên.

Migration bổ sung lịch sử từ các `SourceEventId` còn tồn tại trong thông báo cũ.
Thông báo đã bị xóa trước migration không có đủ dữ liệu để phục hồi lịch sử chống trùng.
Migration không tạo email cho thông báo lịch sử.

## Lỗi và thử lại

- Sự kiện sai định dạng hoặc version vào `<queue>.dlq` ngay.
- Lỗi Auth, database hoặc xử lý tạm thời được chuyển sang `<queue>.retry`, đợi
  10 giây rồi về queue chính. Tối đa 3 lần xử lý, sau đó chuyển vào DLQ.
- Bản sao retry/DLQ được publish persistent và chờ broker xác nhận trước khi ACK
  bản gốc. Nếu publish thất bại, channel đóng để RabbitMQ giao lại bản chưa ACK.
- Consumer kết nối lại sau 5 giây khi mất kết nối hoặc bị hủy đăng ký.
- Queue retry sử dụng TTL và dead-letter exchange của RabbitMQ. Cần giám sát độ bền
  của broker khi vận hành thực tế, nhất là lúc broker bị sự cố trong quá trình dead-letter.

Sau khi sửa nguyên nhân, có thể publish lại payload trong DLQ vào `farm.events`
với routing key bằng `eventType`, giữ `eventId`, bỏ header `x-notification-attempt`.
Chỉ xóa bản DLQ sau khi xác nhận publish thành công. Theo dõi log `moved to ...dlq`;
payload lỗi được giữ trong queue, log chỉ ghi loại lỗi để hạn chế lộ dữ liệu.

## Cấu hình người nhận

Hai chế độ được chọn tường minh bằng `Notifications:RecipientSource`.

### Configuration

Chế độ mặc định dùng danh sách admin do người vận hành cấu hình.

```json
{
  "Notifications": {
    "RecipientSource": "Configuration",
    "MissionSource": "Direct",
    "Recipients": [
      { "UserId": "<UUID của admin>", "Email": "admin@example.com" }
    ]
  }
}
```

Danh sách `Notifications:AdminUserIds` cũ vẫn hoạt động khi `Recipients` rỗng.
ID rỗng hoặc danh sách cấu hình trống gây thử lại rồi vào DLQ. Người nhận có email
sai định dạng vẫn nhận thông báo web nhưng không tạo công việc email, không chặn
những người nhận khác.

### UserAuth

Đặt `Notifications:RecipientSource=UserAuth`, `UserAuth:BaseUrl` có dấu `/` cuối,
`UserAuth:ClientId=notification-service` và `UserAuth:ClientSecret` qua biến môi trường.
Noti dùng `POST /connect/token` với `grant_type=client_credentials`, sau đó gửi
Bearer service token tới `UserAuth:RecipientsPath`.

Endpoint `GET /internal/v1/users/notification-recipients` đã được triển khai trong
User Auth, chỉ nhận token role SERVICE có `client_id=notification-service`.
Chỉ trả ADMIN/OPERATOR đang ACTIVE, không trả mật khẩu hoặc thông tin xác thực.

```json
{
  "result": [
    { "userId": "<UUID của admin>", "email": "admin@example.com", "role": "ADMIN" }
  ]
}
```

Có thể đổi `UserAuth:RecipientsPath` nếu nhóm thống nhất đường dẫn khác. Chế độ
UserAuth không tự chuyển sang danh sách cấu hình khi Auth lỗi.
ADMIN nhận cảnh báo toàn hệ thống. OPERATOR chỉ nhận khi được ADMIN phân công
trong `FarmNotificationRecipients` cho đúng `farmId` của sự kiện. Đây là phạm vi
nhận thông báo do ADMIN quản lý, không cấp quyền truy cập tài nguyên ở dịch vụ khác.
Sự kiện cũ không có `farmId` chỉ gửi ADMIN; không suy đoán trang trại từ thiết bị.
Auth lỗi không tự fallback để tránh gửi sai người. `Configuration` là chế độ dự
phòng tường minh dành cho người vận hành.

### Sử dụng trên giao diện

1. Đặt `NOTIFICATION_RECIPIENT_SOURCE=UserAuth` và một secret ngẫu nhiên mạnh ở
   `NOTIFICATION_AUTH_CLIENT_SECRET` trong cấu hình triển khai. Compose dùng cùng
   secret cho Auth và Notification; không commit secret.
2. Email nhận thư lấy từ tài khoản người dùng, không phải `NOTIFICATION_SMTP_FROM`.
   ADMIN cần dùng địa chỉ email thật của mình; địa chỉ ví dụ như `admin@farm.vn`
   không tự chuyển đến Gmail cấu hình dự phòng.
3. ADMIN vào **Ngưỡng cảnh báo → Người nhận cảnh báo theo trang trại** để phân công.
4. Người dùng vào **Thông báo** để bật/tắt email, xem kết quả gửi hoặc gửi lại thư lỗi.
   Tắt email không tắt hộp thư web. Thư đang chờ được giữ lại khi tắt và tiếp tục
   khi bật lại; thư đã được SMTP nhận không thể thu hồi.

| API dưới `/api/notifications` | Quyền | Chức năng |
|---|---|---|
| GET/PUT `/email-preference` | ADMIN/OPERATOR | Đọc/đổi `{ "enabled": true }` của chính mình |
| GET `/email-deliveries` | ADMIN/OPERATOR | 100 kết quả gửi gần nhất của chính mình |
| POST `/email-deliveries/{id}/retry` | Chủ thư | Thử lại thư FAILED, không gửi lại thư đã nhận |
| GET `/farms/{farmId}/recipients` | ADMIN | Danh sách UUID được phân công |
| PUT/DELETE `/farms/{farmId}/recipients/{userId}` | ADMIN | Thêm/gỡ người nhận |

### Gửi riêng cho từng bản đo vượt ngưỡng

`ALERT_NOTIFY_EACH_READING=true` là chế độ triển khai mặc định. Mỗi bản đo mới
vượt ngưỡng tạo một cảnh báo, một sự kiện và một email riêng cho từng người nhận,
kể cả trong cùng nhiệm vụ, cùng loại cảm biến hoặc khi cảnh báo trước còn NEW.
Nhiệm vụ tiếp theo không bị cảnh báo của nhiệm vụ cũ chặn. Nội dung kèm UUID
nhiệm vụ (nếu có) và UUID bản đo để đối chiếu. Cùng bản đo được đồng bộ lại vẫn
chỉ gửi một lần. Chỉ gửi khi có bản đo mới, không liên tục lặp lại thư cho một
bản đo đã có. Cấu hình 30 phút không áp dụng trong chế độ này.

Đặt `ALERT_NOTIFY_EACH_READING=false` nếu muốn quay lại chế độ gộp và nhắc lại
được mô tả bên dưới. Thay đổi cấu hình cần tạo lại container Alert; không phát lại
các bản đo đã bị gộp trước khi đổi chế độ.

Alert kèm `farmId` trong sự kiện `alert.created`. Số đo bằng biên không cảnh báo.
Chỉ bản đo hợp lệ mới tham gia so ngưỡng. ADC thô dùng ngưỡng riêng
`SOIL_MOISTURE_ADC`/`WATER_LEVEL_ADC` theo ADC_COUNT, không dùng ngưỡng %/cm.
Chọn các loại “ADC thô” trên trang Ngưỡng cảnh báo và đặt giới hạn dựa trên
hiệu chuẩn thiết bị (12 bit: 0–4095). Không tự suy ra %/cm từ ADC khi chưa hiệu chuẩn.
Simulator lấy farmId từ nhiệm vụ trước khi lưu/đồng bộ; ngưỡng theo trang trại
và phân công người nhận được áp dụng cho mọi loại cảm biến. Dữ liệu cũ thiếu
farmId không bị tự sửa hoặc phát lại.
Trong chế độ gộp, với một cảnh báo đang NEW hoặc
ACKNOWLEDGED, số đo cùng mức bị gộp; tăng mức độ sẽ gửi ngay. Nhắc lại khi nhận
bản đo vượt ngưỡng mới sau `ALERT_REMINDER_SECONDS` (mặc định 1800 giây, tối thiểu
60 giây; đặt 0 để tắt). Không phải lịch gửi tự động khi không có bản đo mới.
Nhắc lại dùng cùng alert ID nhưng event ID mới; phát lại cùng event ID không tạo
công việc email mới. Cảnh báo được đóng qua thao tác Resolve hiện có.

## Email

`Email:Enabled=false` theo mặc định. Khi bật, email được đưa vào outbox cùng giao
dịch tạo thông báo từ sự kiện. Worker gửi email văn bản thuần qua SMTP có cấu hình.
Đặt các giá trị `Email:Host`, `Email:Port`, `Email:From`, `Email:EnableSsl`,
`Email:Username`, `Email:Password`. SSL mặc định bật, port mặc định 587 dùng STARTTLS.
Chỉ tắt SSL khi chạy với SMTP thử nghiệm cục bộ.

Worker dùng lease 2 phút trong database để hai instance không cùng gửi một công
việc đang xử lý. Mỗi lần gửi có timeout 30 giây. Mặc định tối đa 5 lần gửi, chờ
10, 20, 40, 80 giây giữa các lần. `Email:MaxAttempts` cho phép 1–10 và
`Email:RetrySeconds` cho phép 1–300; thời gian chờ tối đa 300 giây.

`SentAt` ghi nhận thành công, `FailedAt` ghi nhận hết số lần thử, `Attempts` và
`LastError` phục vụ kiểm tra. SMTP lỗi không xóa thông báo web. Công việc chưa gửi
tiếp tục sau khi worker khởi động lại. Tắt email không tạo công việc mới và dừng
worker; bật lại sẽ xử lý công việc đang chờ.

SMTP có thể đã nhận thư ngay trước khi ứng dụng dừng mà chưa kịp lưu `SentAt`.
Trường hợp này có thể gửi lại email sau khi lease hết hạn. SMTP không cung cấp
giao dịch chung với database, nên không bảo đảm email đúng một lần khi tiến trình
dừng ở thời điểm đó. Thông báo web và công việc email vẫn chống trùng theo event ID.

## Chạy local

Cấu hình tối thiểu qua biến môi trường trước khi chạy từ thư mục này.

```powershell
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ConnectionStrings__Default = '<connection string notification_db>'
$env:Jwt__MetadataAddress = 'http://localhost:15081/.well-known/openid-configuration'
$env:RabbitMq__Enabled = 'true'
$env:RabbitMq__Host = 'localhost'
$env:RabbitMq__User = '<rabbit user>'
$env:RabbitMq__Password = '<rabbit password>'
$env:Notifications__Recipients__0__UserId = '<admin UUID>'
$env:Notifications__Recipients__0__Email = 'admin@example.com'
dotnet run --project NotificationService.Api --no-launch-profile --urls http://localhost:15086
```

`RabbitMq:Port` mặc định 5672, `VirtualHost` mặc định `/`, `Queue` mặc định
`notification.events`. Bật email sau khi cung cấp SMTP và email người nhận.
Các bí mật đặt qua biến môi trường hoặc secret store của môi trường triển khai.

## Kiểm thử tích hợp

Từ thư mục frontend, chạy `node --test tests/firebase-messaging-sw.test.mjs`
để kiểm tra service worker với payload mô phỏng. Các ca này chạy được khi chưa
cấu hình Firebase.

`tests/integration.mjs` dùng Node.js 22+, Docker CLI, SQL Server và RabbitMQ có
management API. Test tự tạo database và virtual host tên ngẫu nhiên, xóa chúng
sau khi chạy. Auth và SMTP là server giả lập bind loopback, không gửi email ra ngoài.
Test kiểm tra cả nâng cấp schema cũ và database mới.

```powershell
dotnet build NotificationService.Api
$env:NOTI_TEST_SQL_CONTAINER = 'noti-local-sql'
$env:NOTI_TEST_SQL_ADDRESS = 'localhost,14331'
$env:NOTI_TEST_SQL_PASSWORD = '<mật khẩu SQL thử nghiệm>'
$env:NOTI_TEST_RABBIT_URL = 'http://localhost:15672'
$env:NOTI_TEST_RABBIT_USER = '<rabbit user>'
$env:NOTI_TEST_RABBIT_PASSWORD = '<rabbit password>'
node tests/integration.mjs
```

Test bao gồm service token, nhiều người nhận, hai consumer/worker, nhận lại sự kiện
sau khi xóa thông báo, dữ liệu sai, Auth lỗi rồi phục hồi, hết số lần thử, SMTP lỗi,
khởi động lại worker, hai chế độ nguồn Mission và kết nối lại RabbitMQ.
Test bổ sung kiểm tra phân công trang trại, tắt email, quyền xem lịch sử gửi,
email sai định dạng không chặn người khác và thử lại thư lỗi chỉ bởi chủ thư.
Test Auth giả lập xác nhận client của noti theo hợp đồng ở trên. Khi triển khai,
kiểm tra token SERVICE có `client_id=notification-service`, API người nhận trả
200 cho client này và 403 cho client khác.

Nếu không có .NET SDK trên máy, có thể dùng image đã build qua
`NOTI_TEST_DOCKER_IMAGE=farm-monitoring-notification-service:latest`. Khi đó đặt
`NOTI_TEST_SQL_ADDRESS=host.docker.internal,14330` theo port SQL của máy và
`NOTI_TEST_PREVIOUS_MIGRATION_SCRIPT` thành đường dẫn file SQL sinh bởi
`dotnet ef migrations script 0 20261116150000_AddSourceEventId`. Auth/SMTP giả lập
bind địa chỉ máy để Docker Desktop truy cập qua `host.docker.internal`. Các thư
thử nghiệm vẫn chỉ nằm trong bộ nhớ, không dùng Gmail SMTP.

## Nội dung email cảnh báo

Email vượt ngưỡng có cả bản văn bản và HTML: cảm biến và giá trị đo được in đậm,
nội dung tiếng Việt, không hiển thị ngưỡng, thời gian kỹ thuật hay UUID. Tên nhiệm vụ
được tra qua `Mission:BaseUrl` + `internal/v1/notification-missions/{id}` (chỉ client
SERVICE `notification-service`); tên trang trại qua `FarmDevice:BaseUrl` +
`api/v1/farms/{id}`. Cả hai dùng service token từ UserAuth.
Lỗi tạm thời khi tra tên dùng cơ chế retry sự kiện; đối tượng đã xóa (404) dùng câu
“Không còn thông tin ...”, không hiện UUID. Không đổi nội dung notification lưu cho web.

`NOTIFICATION_PUBLIC_APP_URL` trong cấu hình deploy là URL frontend công khai, ví dụ
`https://farm.example.com`; liên kết email tự nối `/alerts`. Thay biến này rồi cập nhật
container notification-service. Email đã gửi hoặc đã xếp hàng trước thay đổi giữ nội dung cũ.
Không phát lại cảnh báo cũ. Tên từ dữ liệu được HTML-encode trước khi hiển thị.

## Phần phối hợp với các service khác

User Auth cung cấp endpoint tài khoản ACTIVE nhận thông báo. Alert phát `alert.created` kèm `farmId` sau
khi lưu cảnh báo và bảo đảm gửi lại khi broker lỗi. Mission đã có mã phát
`mission.status_changed`; cần kiểm thử sự kiện phát từ thao tác nghiệp vụ thật.
Thay đổi luồng này có ở Auth, Alert, Notification và giao diện; cần triển khai
đồng bộ các service. Không tự phát lại DLQ hoặc tạo email cho sự kiện lịch sử.
