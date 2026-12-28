# TVH planner

App quản lý công việc, lịch, học tập, ghi chú và tài chính cá nhân. Dữ liệu lưu trên Netlify Blobs, đăng nhập ở máy nào cũng thấy.

## Cập nhật lên web

1. Mở web cũ, vào **Quản trị & đồng bộ**, bấm **Xuất sao lưu JSON**.
2. Trên GitHub, tạo repo mới (nên chọn **Private**), chọn **Add file > Upload files**, thả đủ 5 tệp rồi bấm **Commit changes**. Các tệp phải nằm ngay ngoài cùng, không để trong thư mục con.
3. Trong đúng project Netlify đang dùng, vào **Project configuration > Build & deploy > Continuous deployment**, nối sang repo mới. Đừng tạo project mới: địa chỉ web đổi thì dữ liệu đang lưu trong trình duyệt không đi theo.
4. Đợi Netlify báo **Published**, mở web trên máy có dữ liệu cần giữ, đăng nhập bằng mật khẩu cũ và đặt mật khẩu mới. Làm ngay sau khi deploy.

Kiểm tra: mở `<địa chỉ web>/api/planner?a=ping`, thấy `{"ok":true}` là máy chủ đã chạy.

## Các tệp

- `index.html`: giao diện, gồm biểu tượng và biểu đồ tự vẽ
- `planner.mjs`: máy chủ đăng nhập và lưu dữ liệu
- `netlify.toml`, `package.json`: cấu hình để Netlify dựng web

Quên mật khẩu: vào Netlify, mở **Blobs**, kho `tvh-planner`, xóa mục `account`, rồi đăng nhập bằng mật khẩu ban đầu và đặt lại. Dữ liệu nằm ở mục `data`, đừng xóa.
