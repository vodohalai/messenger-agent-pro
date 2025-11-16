# Hướng dẫn cài đặt và sử dụng (Cloudflare Worker + Messenger + OpenAI + R2 + Telegram)

## Tổng quan

- Worker xử lý webhook Facebook Messenger, tích hợp OpenAI (Chat/Vision/Embedding), lưu ảnh trên R2, tìm ảnh theo ngữ nghĩa, UI admin upload/ingest, và cảnh báo Telegram khi người dùng yêu cầu hỗ trợ trực tiếp.

## Yêu cầu

- Tài khoản Cloudflare có quyền tạo Workers, KV, R2.
- OpenAI API Key.
- Facebook Page, App, Page Access Token, App Secret, Verify Token.
- Telegram Bot và Channel/Supergroup (bot phải là admin, có quyền gửi).
- R2 bucket với public domain (ví dụ: `https://pub-...r2.dev`).

## Cài đặt dự án

- Clone mã nguồn và cài dependencies:
  - `git clone <repo>`
  - `cd Messenger Agent Pro`
  - `npm install`
- (Khuyến nghị) Nâng cấp Wrangler:
  - `npm i -D wrangler@4`
  - Chạy lệnh với `npx wrangler ...`

## Tạo tài nguyên Cloudflare

- R2 Bucket: tạo bucket (ví dụ `messenger-agent-pro-assets`).
- KV Namespaces:
  - `KV_SESSIONS`: lưu lịch sử/tóm tắt chat
  - `KV_CONFIG`: lưu metadata ảnh, index, logs hỗ trợ
- Lấy `id` của KV và đặt vào `wrangler.toml` tương ứng.

## Cấu hình `wrangler.toml`

- Biến môi trường trong `[vars]` (ví dụ):
  - `OPENAI_MODEL = "gpt-4o-mini"`
  - `EMBEDDING_MODEL = "text-embedding-3-small"`
  - `FB_VERIFY_TOKEN = "verify-token-dev"`
  - `HISTORY_LIMIT = "10"`
  - `ASSETS_PUBLIC_BASE_URL = "https://pub-xxxxxxxxxxxxxxxx.r2.dev"`
  - `TELEGRAM_BOT_TOKEN = "<bot_token>"`
  - `TELEGRAM_SUPPORT_CHAT_ID = "-100xxxxxxxxxx"` (Channel/Supergroup dùng `-100...`)
  - `SUPPORT_SUPPRESS_MINUTES = "1440"` (im lặng 24h)
  - Tùy chọn `FB_PAGE_USERNAME = "<page_username>"` để tạo link `https://m.me/<page_username>`
- Bindings:
  - `[[r2_buckets]]` → `R2_BUCKET` trỏ tới bucket
  - `[[kv_namespaces]]` → `KV_SESSIONS`, `KV_CONFIG` đặt `id`

## Secrets (không commit vào repo)

- Đặt secrets trong Cloudflare:
  - `npx wrangler secret put OPENAI_API_KEY`
  - `npx wrangler secret put FB_PAGE_ACCESS_TOKEN`
  - `npx wrangler secret put FB_APP_SECRET`

## Deploy

- `npx wrangler deploy`
- Ghi nhận URL Worker: `https://<service>.<account>.workers.dev`

## Kết nối Facebook Webhook

- Verify (GET): `https://<worker>/webhook/facebook`
  - Dùng `FB_VERIFY_TOKEN` đối chiếu với `hub.verify_token`
- Sự kiện (POST): `https://<worker>/webhook/facebook`
  - Worker xác thực chữ ký HMAC bằng `FB_APP_SECRET` (`X-Hub-Signature-256`)
- Cấu hình trên Facebook Developer:
  - Webhook URL: `https://<worker>/webhook/facebook`
  - Verify Token: trùng `FB_VERIFY_TOKEN`
  - Subscribe các `Page` events (messages,...)

## UI Admin và API

- UI: `GET /admin`
  - Upload ảnh: chọn `prefix` + `files` → `POST /admin/upload`
  - Danh sách ảnh: nhập `prefix` → `GET /admin/list?prefix=<prefix>`
  - Ingest batch: `POST /ingest/batch` (từ UI) để phân tích và index ngữ nghĩa
- Phát trực tiếp ảnh: `GET /assets/<key>` (fallback nếu không dùng public R2)

## Luồng ảnh và tìm kiếm

- Ingest ảnh:
  - Vision tạo `caption` từ nội dung ảnh; nếu rỗng sẽ dùng tên file đã chuẩn hóa.
  - Embedding từ `caption` → lưu KV `meta:<key>` và thêm `key` vào `meta:index`.
- Tìm ảnh theo ngữ nghĩa:
  - Tính embedding từ câu hỏi → so sánh cosine với embedding ảnh → chọn top-1.
  - Fallback theo tên file (chuẩn hóa không dấu, bỏ stopwords).
- Gửi ảnh vào Messenger:
  - Dùng URL từ `ASSETS_PUBLIC_BASE_URL/<key>`.

## Phát hiện ý định hỗ trợ trực tiếp

- Quyết định bằng AI model:
  - Bot gọi model với chỉ thị: chỉ trả `human_support` hoặc `none`.
  - Khi kết quả là `human_support`: ghi log, gửi thông báo Telegram, đặt im lặng 24h cho user và không phản hồi.

## Thông báo Telegram (Channel/Supergroup)

- Yêu cầu:
  - Bot là admin Channel/Supergroup và có quyền gửi (`can_post_messages`).
  - `chat_id` chuẩn dạng `-100...` (khác với ID hiển thị trên Web Telegram `-...`).
- Cách lấy `chat_id` chuẩn:
  - Đăng một tin trong Channel/Supergroup.
  - Gọi `GET /admin/telegram/getUpdates` → tìm `channel_post.chat.id` hoặc `my_chat_member.chat.id`.
  - (Hoặc) `GET /admin/telegram/getChat?id=@ChannelUsername` để xác thực.
- Kiểm thử gửi:
  - `POST /admin/test-telegram` với nội dung bất kỳ.

## Endpoints hỗ trợ vận hành

- `GET /admin/support-logs?limit=50`: xem log hỗ trợ (phát hiện ý định, gửi Telegram, phản hồi API Telegram).
- `GET /admin/telegram/getUpdates`: lấy updates Telegram của bot.
- `GET /admin/telegram/getChat?id=<id|@username>`: kiểm tra chat.
- `POST /admin/test-telegram`: gửi thử tin vào Channel/Supergroup.

## Kiểm thử

- Admin:
  - Mở `https://<worker>/admin` → upload, ingest, danh sách ảnh.
- Messenger:
  - Gửi “gửi ảnh [mô tả]” → bot gửi đúng ảnh.
  - Gửi “bạn có phải AI không” → bot im lặng, Channel nhận thông báo.
- Telegram:
  - `POST /admin/test-telegram` → xác nhận tin đến Channel/Supergroup.

## Xử lý sự cố

- Webhook 404: kiểm tra `main` trong `wrangler.toml` và deploy.
- Ảnh không gửi:
  - Chưa ingest → chạy `POST /ingest/batch`.
  - `ASSETS_PUBLIC_BASE_URL` sai → mở URL kiểm tra trực tiếp.
- Telegram “chat not found”:
  - Dùng `-100...` cho Channel/Supergroup.
  - Bot có quyền gửi và không bị chặn.
  - Xác nhận `chat_id` bằng `getUpdates`/`getChat`.
- TypeScript lỗi: `npm run typecheck` và sửa theo báo lỗi.

## Checklist chuyển giao sang tài khoản Cloudflare khác

- Tạo KV (`KV_SESSIONS`, `KV_CONFIG`) và điền `id` vào `wrangler.toml`.
- Tạo R2 bucket và cập nhật `bucket_name`, `ASSETS_PUBLIC_BASE_URL`.
- Đặt secrets: `OPENAI_API_KEY`, `FB_PAGE_ACCESS_TOKEN`, `FB_APP_SECRET`.
- Cập nhật `TELEGRAM_BOT_TOKEN`, `TELEGRAM_SUPPORT_CHAT_ID` chuẩn `-100...`.
- Deploy (`npx wrangler deploy`) và cấu hình Facebook Webhook trỏ URL mới.
