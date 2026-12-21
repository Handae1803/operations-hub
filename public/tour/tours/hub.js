/*
 * Hướng dẫn từng bước cho các trang của Hub. Văn bản gốc tiếng Việt; bản dịch EN/KO ở /tour/i18n.json.
 * Số bước của mỗi tour phải khớp lib/tour-manifest.ts (scripts/test-tour.cjs kiểm tra).
 * Chỉ dùng hook "click:" cho nút chuyển tab và "open:" cho khung mở rộng; không bao giờ bấm nút lưu, gửi hoặc xóa.
 */
(function () {
  var tour = window.apTour;
  if (!tour) return;
  var HELP = { target: '[data-tour="page-help"]', title: "Xem lại hướng dẫn bất cứ lúc nào", body: "Bấm nút ? ở góc trên để chạy lại hướng dẫn này hoặc đọc hướng dẫn chi tiết bằng chữ.", placement: "bottom" };
  var MODULE = function (title, body) { return { target: '[data-tour="module-header"]', title: title, body: body, placement: "bottom" }; };
  var PROJECT = { target: '[data-tour="project-picker"]', title: "Kiểm tra dự án đang xem", body: "Mọi số liệu trên trang thuộc dự án chọn ở đây. Nếu bạn phụ trách nhiều tòa, đổi dự án trước khi thao tác.", placement: "bottom" };
  var TABS = '[data-tour="module-tabs"], [data-tour="module-tabs-picker"]';
  var fn = function (id) { return '[data-tour="fn-' + id + '"], [data-tour="module-tabs-picker"]'; };

  tour.register("hub:home", [
    { title: "Chào mừng đến Demo Property", body: "Hướng dẫn 1 phút này chỉ cho bạn cách tìm và mở chức năng. Dùng phím ← → để chuyển bước, Esc để thoát." },
    { target: ".topnav-menus, .mobile-menu", title: "Menu theo nhóm nghiệp vụ", body: "Bấm tên nhóm như Công việc, Hiện trường, Tài chính để xem các phân hệ bên trong. Trên điện thoại, menu nằm ở nút ba gạch góc trái.", placement: "bottom" },
    { target: ".topnav-search", optional: true, title: "Tìm phân hệ thật nhanh", body: "Gõ tên chức năng rồi nhấn Enter để mở kết quả đầu tiên. Có thể gõ không dấu.", hint: "Nhấn phím / rồi gõ “cong no”.", placement: "bottom" },
    { target: ".home-domains", title: "Phân hệ theo nhóm", body: "Mỗi thẻ là một nhóm nghiệp vụ, chỉ gồm các phân hệ bạn được cấp quyền.", placement: "top" },
    { target: ".home-domain", title: "Mở một phân hệ", body: "Bấm vào tên phân hệ để mở. Dòng chữ nhỏ cho biết phân hệ dùng để làm gì; nhãn Thử nghiệm nghĩa là đang chạy thử.", placement: "right" },
    { target: ".quick-access", optional: true, title: "Phân hệ đã ghim", body: "Các phân hệ bạn ghim hiện ở đây để mở nhanh. Bấm Sắp xếp để đổi thứ tự.", placement: "bottom" },
    { target: '.home-domains a[href="/modules"]', title: "Danh mục đầy đủ và ghim", body: "Mở danh mục đầy đủ để tìm theo chức năng và bấm biểu tượng ghim cạnh phân hệ hay dùng.", placement: "bottom" },
    { target: '.notification-link, .tabbar a[href="/notifications"]', title: "Thông báo", body: "Số đỏ là việc đã trễ hạn, số vàng là việc sắp đến hạn. Bấm chuông để xem chi tiết.", placement: "bottom" },
    { target: '.topnav-user, .tabbar a[href="/me"]', title: "Tài khoản và cài đặt", body: "Mở mục tài khoản để đổi ngôn ngữ, cỡ chữ, giao diện sáng tối hoặc đăng xuất.", placement: "bottom" },
    HELP
  ], { title: "Trang chính" });

  tour.register("hub:notifications", [
    { title: "Trang Thông báo", body: "Nơi gom việc cần chú ý và hoạt động mới của dự án đang chọn. Nên xem đầu mỗi ca làm việc." },
    PROJECT,
    { target: 'section[aria-labelledby="task-attention"]', optional: true, title: "Việc cần chú ý", body: "Liệt kê việc đã trễ hạn hoặc đến hạn trong 2 ngày tới. Việc đã xong và việc đã hủy không tính.", placement: "top" },
    { target: ".attention-stats", optional: true, title: "Con số tổng hợp", body: "Tổng số việc, số đã xong, số trễ hạn và sắp đến hạn. Ưu tiên xử lý cột Trễ hạn trước.", placement: "bottom" },
    { target: ".attention-people", optional: true, title: "Lọc theo người phụ trách", body: "Bấm tên một người để chỉ xem việc trễ của người đó. Bấm lại để bỏ lọc.", placement: "bottom" },
    { target: ".attention-group", optional: true, title: "Mở thẳng công việc", body: "Bấm một việc để mở ngay trong Giao việc. Liên kết Bảng việc mở toàn bộ việc của người đó.", placement: "top" },
    { target: ".notice-activity", title: "Hoạt động mới", body: "30 thay đổi gần nhất trong các phân hệ bạn được mở. Bấm một dòng để mở phân hệ liên quan.", placement: "top" },
    { target: '.notification-link, .tabbar a[href="/notifications"]', title: "Quay lại đây nhanh", body: "Chuông ở thanh trên luôn mở trang này. Con số trên chuông cho biết còn bao nhiêu việc trễ.", placement: "bottom" }
  ], { title: "Thông báo" });

  tour.register("hub:activity", [
    { title: "Lịch sử hoạt động", body: "Trang này ghi lại ai đã làm gì, lúc nào trong Hub. Dùng khi cần kiểm tra lại một lần cập nhật." },
    PROJECT,
    { target: "main .list .it, main .list .empty-state", title: "Mỗi dòng là một thao tác", body: "Dòng đậm là nội dung thay đổi. Dòng nhỏ ghi thời điểm, phân hệ, chi tiết và người thực hiện.", placement: "bottom" },
    { target: "main .list a.it", optional: true, title: "Mở phân hệ liên quan", body: "Bấm vào dòng để mở phân hệ nơi thao tác diễn ra, rồi tìm hồ sơ để đối chiếu.", placement: "bottom" },
    { target: "main .list", title: "Đối chiếu khi có thắc mắc", body: "So người thực hiện và thời điểm ở đây với lịch sử phiên bản trong hồ sơ trước khi kết luận.", placement: "top" },
    HELP
  ], { title: "Lịch sử hoạt động" });

  tour.register("hub:me", [
    { target: ".me-page .profile", title: "Hồ sơ của bạn", body: "Tên và vai trò hiện tại của tài khoản. Vai trò quyết định bạn thấy những phân hệ nào.", placement: "bottom" },
    { target: ".me-page .list", title: "Thông tin đăng nhập", body: "Tên tài khoản và tòa đang chọn. Khi báo lỗi cho quản trị, hãy gửi kèm tên tài khoản này.", placement: "bottom" },
    { target: ".me-page .list .lang-switch", title: "Đổi ngôn ngữ giao diện", body: "Chọn Tiếng Việt, English hoặc 한국어. Lựa chọn được nhớ trên máy này.", hint: "Bấm EN để xem thử, bấm VI để quay lại.", placement: "left" },
    { target: ".me-page .hint-line", title: "Quyền tại dự án", body: "Cho biết bạn được mở bao nhiêu phân hệ ở dự án đang chọn.", placement: "bottom" },
    { target: ".me-page .hint-line + .list", title: "Phân hệ được mở", body: "Mỗi dòng ghi Được mở hoặc Không mở được. Nếu thiếu chức năng cần dùng, liên hệ quản trị để được cấp quyền.", placement: "top" },
    { target: ".me-page .out", title: "Đăng xuất an toàn", body: "Khi dùng máy chung, bấm Đăng xuất sau khi làm xong. Bản nháp giữ trong tab sẽ được xóa.", placement: "top" }
  ], { title: "Tài khoản" });

  tour.register("hub:onoff", [
    MODULE("Lịch ON/OFF thiết bị", "Quản lý giờ bật, tắt thiết bị chung của tòa theo bộ chuẩn 90 hạng mục của công ty."),
    PROJECT,
    { target: ".onoff-workflow", title: "Tiến trình danh mục", body: "5 bước: soạn, gửi duyệt, duyệt theo phân cấp, cài timer hoặc BMS, rồi áp dụng. Bước đang làm được tô đậm.", placement: "bottom" },
    { target: ".onoff-tabs", title: "Các chức năng", body: "Hôm nay để chạy lượt kiểm tra, Phiếu hư hỏng để báo lỗi, Danh mục dự án để rà soát, Duyệt & phiên bản để duyệt.", placement: "bottom" },
    { before: 'click:[data-tour="onoff-tab-list"]', target: ".onoff-progress", title: "Tiến độ rà soát", body: "Số hạng mục đã rà soát trên 90, số áp dụng, không áp dụng và khác chuẩn cần duyệt.", placement: "bottom" },
    { target: '.onoff-toolbar [role="group"]', title: "Lọc nhanh", body: "Chọn Chưa rà soát để làm tiếp phần còn lại, hoặc Khác chuẩn để xem mục cần người duyệt.", placement: "bottom" },
    { target: "#onoff-search", title: "Tìm hạng mục", body: "Gõ mã, tên thiết bị hoặc vị trí. Ô Nhóm hệ thống bên cạnh lọc theo 12 nhóm.", hint: "Gõ “bơm” để tìm các bơm.", placement: "bottom" },
    { target: '.onoff-table [role="rowgroup"]', title: "Mở từng hạng mục", body: "Bấm một dòng để chọn Áp dụng hoặc Không áp dụng, ghi vị trí và đổi giờ nếu cần (HH:MM, kèm lý do). Hạng mục An toàn không đổi được giờ.", placement: "top" },
    { target: ".onoff-actions", optional: true, title: "Lưu và gửi duyệt", body: "Bấm Lưu bản soạn thường xuyên. Nút Gửi duyệt chỉ mở khi đã rà soát hết hạng mục và không còn thay đổi chưa lưu.", placement: "top" },
    { target: '[data-tour="onoff-tab-approval"]', title: "Duyệt và áp dụng", body: "Lệch ≤ 30 phút do Trưởng BQL duyệt, lớn hơn do Trưởng phòng duyệt. Sau đó Kỹ sư trưởng cài timer và bấm Xác nhận đã cài đặt.", placement: "bottom" }
  ], { title: "Lịch ON/OFF" });

  tour.register("hub:incidents", [
    MODULE("Báo cáo sự cố", "Lập hồ sơ sự cố theo Mẫu 01, gửi duyệt và theo dõi hành động khắc phục của dự án."),
    PROJECT,
    { target: ".incident-toolbar .incident-primary", optional: true, title: "Tạo hồ sơ mới", body: "Bấm + Tạo hồ sơ để mở Mẫu 01. Nội dung đang nhập được giữ tạm nếu bạn chuyển trang.", placement: "bottom" },
    { target: ".incident-summary", title: "Tổng quan nhanh", body: "Tổng số hồ sơ, số đang hiện, số chờ duyệt và số cần sửa. Hồ sơ Cần sửa là hồ sơ bị trả lại.", placement: "bottom" },
    { target: ".incident-filters input", title: "Tìm hồ sơ", body: "Tìm theo số hồ sơ, tiêu đề hoặc vị trí xảy ra sự cố.", hint: "Gõ “sảnh” để thử.", placement: "bottom" },
    { target: ".incident-filters select", title: "Lọc theo trạng thái", body: "Chọn Chờ duyệt để xem hồ sơ đang đợi duyệt. Ô bên cạnh lọc hồ sơ có CAPA quá hạn.", placement: "bottom" },
    { target: ".incident-list-rows", title: "Danh sách hồ sơ", body: "Mỗi dòng có số hồ sơ, trạng thái, tiêu đề, mức độ và ngày cập nhật. Bấm một dòng để xem chi tiết.", placement: "right" },
    { target: ".incident-detail", title: "Duyệt và khắc phục", body: "Người duyệt chọn Duyệt hoặc Trả lại kèm lý do. Sau phê duyệt, cập nhật nguyên nhân, hành động khắc phục, người phụ trách và thời hạn.", placement: "left" },
    HELP
  ], { title: "Báo cáo sự cố" });

  tour.register("hub:patrol-field", [
    MODULE("Quét tuần tra", "Ghi nhận lượt đi tuần bằng cách quét tem QR dán tại từng điểm."),
    PROJECT,
    { before: 'click:[data-tour="fn-quet"]', target: ".scan-shift", title: "Chọn ca đang trực", body: "Kiểm tra đúng ca. Ngày được tính tự động theo giờ quét; ca qua nửa đêm thuộc ngày bắt đầu ca.", placement: "bottom" },
    { target: ".patrol-scanner", title: "Bước 1: quét tem tại điểm", body: "Bấm Quét mã QR, cho phép camera rồi đưa toàn bộ tem vào khung. Quét được mã chỉ là chọn điểm, chưa ghi lượt.", placement: "bottom" },
    { target: ".scan-form .file-pick", title: "Bước 2: chụp ảnh khu vực", body: "Chụp ngay tại điểm bằng camera. Ảnh cũ trong thư viện không được nhận.", placement: "top" },
    { target: '.scan-form button[type="submit"]', title: "Gửi lượt quét", body: "Chỉ khi bấm Gửi lượt quét và thấy thông báo Đã ghi lượt quét thì lượt mới được ghi nhận.", placement: "top" },
    { target: ".scan-held", optional: true, title: "Lượt đang giữ trên máy", body: "Khi mất mạng, lượt được giữ trên máy và gửi lại đúng một lần khi có mạng. Lượt bị từ chối cần đọc lý do trước khi thử lại.", placement: "top" },
    { target: fn("phieu"), optional: true, title: "Mở phiếu hiện trường", body: "Gặp hư hỏng hoặc khu vực mất vệ sinh, mở phiếu để ban quản lý xử lý.", placement: "bottom" }
  ], { title: "Quét tuần tra" });

  tour.register("hub:patrol-admin", [
    MODULE("Quản lý tuần tra", "Thiết lập điểm QR, ca, tuyến và theo dõi độ phủ tuần tra của dự án."),
    PROJECT,
    { target: TABS, title: "Menu quản lý", body: "Tổng quan, Cấu hình QR, Quản lý ca, Phân tuyến, Báo cáo, Tồn đọng. Mỗi mục là một bước thiết lập hoặc kiểm tra.", placement: "bottom" },
    { before: 'click:[data-tour="fn-tong"]', target: ".patrol-coverage-filters", title: "Chọn ngày và ca", body: "Chọn ngày nghiệp vụ và ca để xem độ phủ các điểm.", placement: "bottom" },
    { target: ".patrol-coverage-summary", optional: true, title: "Độ phủ tuần tra", body: "Tỷ lệ điểm đã quét, số điểm còn thiếu và phiếu đang mở. Một điểm quét nhiều lần chỉ tính một lần.", placement: "bottom" },
    { target: ".patrol-route-summary", optional: true, title: "Kết quả theo tuyến", body: "Bấm một tuyến để xem điểm nào chưa được quét.", placement: "top" },
    { before: 'click:[data-tour="fn-diem"]', target: ".app-body .form-card", title: "Tạo điểm QR", body: "Nhập mã điểm, tên, khu vực và tầng rồi lưu. Mỗi điểm có một tem QR riêng.", placement: "bottom" },
    { target: ".app-body .list", optional: true, title: "In tem và quản lý điểm", body: "Bấm Mã QR ở mỗi điểm để xem, in tem hoặc tải ảnh. Thay mã làm tem cũ hết hiệu lực; ngưng điểm khi không còn dùng.", placement: "top" },
    { before: 'click:[data-tour="fn-phu"]', target: ".patrol-coverage-actions", optional: true, title: "Báo cáo và xuất file", body: "Xem trước rồi xuất lượt quét hoặc độ phủ ra file để gửi báo cáo.", placement: "bottom" },
    { target: fn("ton"), title: "Tồn đọng và chốt ca", body: "Rà điểm chưa đi và phiếu tồn đọng trước khi chốt ca. Lượt gửi sau khi chốt có thể bị từ chối.", placement: "bottom" }
  ], { title: "Tuần tra" });

  tour.register("hub:cs-admin", [
    MODULE("Chăm sóc cư dân", "Tiếp nhận, phân công và theo dõi yêu cầu của cư dân trong dự án."),
    PROJECT,
    { target: TABS, title: "Các mục", body: "Hàng chờ để xử lý yêu cầu, Nhóm việc để xem theo loại việc, Thời hạn để đặt giờ phản hồi.", placement: "bottom" },
    { before: 'click:[data-tour="fn-hang"]', target: ".ticket-toolbar", title: "Hàng chờ yêu cầu", body: "Cho biết số yêu cầu đang hiện và số chưa phân công. Bấm Tạo yêu cầu khi cư dân báo qua điện thoại hoặc tại quầy.", placement: "bottom" },
    { target: ".ticket-filters", title: "Lọc yêu cầu", body: "Tìm theo mã căn, tiêu đề, người xử lý; lọc theo trạng thái, ưu tiên, nhóm việc hoặc cần chú ý.", hint: "Chọn Trạng thái: Chưa xong.", placement: "bottom" },
    { target: ".ticket-items", optional: true, title: "Danh sách yêu cầu", body: "Mỗi dòng có mã căn và trạng thái. Bấm một yêu cầu để mở chi tiết bên cạnh.", placement: "right" },
    { target: ".ticket-detail, .ticket-items, .ticket-queue", title: "Xử lý yêu cầu", body: "Phân công người xử lý, chọn đúng loại phản hồi và cập nhật trạng thái. Ghi chú nội bộ chỉ nhân viên thấy, không gửi cư dân.", placement: "left" },
    { target: '[data-tour="fn-han"]', optional: true, title: "Thời hạn phản hồi", body: "Người quản lý CSKH đặt số giờ phản hồi đầu tiên và hoàn tất xử lý. Yêu cầu quá hạn được đánh dấu trong hàng chờ.", placement: "bottom" }
  ], { title: "Chăm sóc cư dân" });

  tour.register("hub:cs-resident", [
    MODULE("Cổng cư dân", "Gửi yêu cầu tới ban quản lý và theo dõi phản hồi ngay trên điện thoại."),
    PROJECT,
    { target: TABS, title: "Gửi và theo dõi", body: "Gửi yêu cầu để báo việc mới, Theo dõi để xem phản hồi của ban quản lý.", placement: "bottom" },
    { before: 'click:[data-tour="fn-gui"]', target: ".ticket-form label:first-of-type", title: "Chọn căn hộ", body: "Chỉ hiện các căn đã được cấp cho tài khoản của bạn. Nếu thiếu căn, liên hệ ban quản lý.", placement: "bottom" },
    { target: ".ticket-form label:nth-of-type(2)", title: "Chọn nhóm việc", body: "Kỹ thuật, Vệ sinh, An ninh, Tài chính hoặc Khác. Chọn đúng nhóm để yêu cầu đến đúng người.", placement: "bottom" },
    { target: ".ticket-form .labeled.wide", title: "Tiêu đề và nội dung", body: "Viết ngắn gọn việc cần hỗ trợ, vị trí và thời gian. Nội dung đang nhập được giữ tạm trên tab này.", placement: "top" },
    { target: '.ticket-form button[type="submit"]', title: "Gửi yêu cầu", body: "Bấm Gửi yêu cầu khi đã đủ thông tin. Sau khi gửi, trang chuyển sang mục Theo dõi.", placement: "top" },
    { target: fn("theo"), title: "Theo dõi phản hồi", body: "Mở yêu cầu của bạn để xem trạng thái, đọc phản hồi và trả lời ban quản lý.", placement: "bottom" }
  ], { title: "Cổng cư dân" });

  tour.register("hub:bmb", [
    MODULE("Báo cáo tháng", "Soạn báo cáo vận hành hằng tháng theo từng mục, rồi khóa kỳ khi hoàn tất."),
    PROJECT,
    { target: ".report-open", title: "Chọn tháng báo cáo", body: "Chọn tháng rồi bấm Mở kỳ nếu đã có, hoặc Tạo kỳ báo cáo nếu chưa có.", placement: "bottom" },
    { target: ".report-period-list, .report-period-picker", optional: true, title: "Các kỳ đã mở", body: "Bấm một kỳ để chuyển sang soạn tháng đó. Mỗi kỳ ghi số mục đã hoàn thành.", placement: "bottom" },
    { target: ".report-progress", optional: true, title: "Tiến độ kỳ", body: "Thanh tiến độ cho biết đã hoàn thành bao nhiêu mục trong kỳ đang mở.", placement: "bottom" },
    { target: TABS, title: "Mục báo cáo", body: "Chọn từng mục để soạn. Dấu ✓ trước tên là mục đã đánh dấu hoàn thành.", placement: "bottom" },
    { target: ".report-note-body", optional: true, title: "Soạn nội dung", body: "Nhập nội dung và ghi chú tối đa 500 ký tự. Đánh dấu Hoàn thành khi mục đã đủ nội dung.", placement: "top" },
    { target: ".report-save-row", optional: true, title: "Lưu từng mục", body: "Bấm Lưu mục. Chỉ khi trạng thái hiện Đã lưu thì nội dung mới nằm trên máy chủ.", placement: "top" },
    { target: ".report-lock-area", optional: true, title: "Khóa kỳ", body: "Kiểm tra toàn bộ mục rồi bấm Khóa kỳ. Báo cáo đã khóa chỉ có thể xem.", placement: "top" }
  ], { title: "Báo cáo tháng" });

  tour.register("hub:accounts", [
    { title: "Quản lý tài khoản", body: "Trang dành cho quản trị: tạo tài khoản, khóa quyền đăng nhập và đặt lại mật khẩu." },
    { target: ".account-create", title: "Tạo tài khoản", body: "Bấm tiêu đề Tạo tài khoản để mở hoặc thu gọn biểu mẫu.", placement: "bottom" },
    { before: "open:.account-create", target: ".account-create .form-grid", title: "Điền thông tin", body: "Mỗi người một tên đăng nhập riêng. Chọn nhóm quyền nghiệp vụ và dự án; mật khẩu ban đầu tối thiểu 12 ký tự.", placement: "bottom" },
    { target: '.account-create button[type="submit"]', title: "Tạo và dùng ngay", body: "Kiểm tra lại nhóm quyền và dự án trước khi bấm Tạo tài khoản. Tài khoản dùng được ngay sau khi tạo.", placement: "top" },
    { target: ".account-search", title: "Tìm tài khoản", body: "Tìm theo tên, tên đăng nhập hoặc dự án.", hint: "Gõ một phần tên người cần tìm.", placement: "bottom" },
    { target: ".account-manager .list .it", title: "Mỗi dòng một tài khoản", body: "Dòng nhỏ ghi tên đăng nhập, nhóm quyền, dự án và nguồn tạo. Nhãn bên phải cho biết Đang hoạt động hay Đã khóa.", placement: "bottom" },
    { target: ".account-actions button", optional: true, title: "Ngừng truy cập khi cần", body: "Đăng xuất mọi thiết bị để thu hồi phiên. Khóa và đặt lại mật khẩu chỉ áp dụng cho tài khoản tạo trên web.", placement: "left" },
    { target: ".account-audit-row, .account-manager > section:last-of-type", title: "Lịch sử thay đổi", body: "50 thay đổi gần nhất: ai đổi, đổi gì, lúc nào. Nhật ký không lưu mật khẩu.", placement: "top" },
    { title: "Kiểm tra sau khi thay đổi", body: "Sau khi tạo hoặc đổi quyền, mở Phân quyền để xem quyền hiệu lực, và Vai trò để gán cấp ADMIN, R3, R2, R1." }
  ], { title: "Quản lý tài khoản" });

  tour.register("hub:permissions", [
    { title: "Phân quyền", body: "Trang gồm hai phần: chỉnh quyền cho tài khoản tạo trên web, và tra cứu quyền hiệu lực của mọi tài khoản." },
    { target: ".permission-editor", optional: true, title: "Chỉnh quyền tài khoản web", body: "Phần này chỉ hiện khi đã có tài khoản tạo trên web.", placement: "bottom" },
    { target: ".permission-editor-pickers", optional: true, title: "Chọn người và dự án", body: "Chọn tài khoản cần chỉnh và dự án áp dụng. Quyền được cấp riêng cho từng dự án.", placement: "bottom" },
    { target: ".permission-editor-role", optional: true, title: "Nhóm quyền tại dự án", body: "Chọn nhóm quyền mẫu như Kế toán hay Quản lý dự án. ADMIN và R3 đã có toàn quyền theo cấp vai trò.", placement: "bottom" },
    { target: ".permission-editor-search", optional: true, title: "Quyền ngoại lệ", body: "Tìm quyền cụ thể rồi cho phép hoặc từ chối. Quyền bị từ chối ghi đè quyền được cho phép từ vai trò khác.", placement: "bottom" },
    { target: ".permission-editor-save", optional: true, title: "Lưu và kiểm tra", body: "Bấm Lưu phân quyền, sau đó bấm Xem quyền hiệu lực để kiểm tra kết quả.", placement: "top" },
    { target: ".access-summary", title: "Tổng quan quyền", body: "Số tài khoản đang hoạt động, số nhóm quyền mẫu, số quyền hành động và số quyền được cho phép.", placement: "bottom" },
    { target: ".access-filters", title: "Tra quyền hiệu lực", body: "Chọn tài khoản và dự án, rồi tìm quyền như công nợ hoặc phê duyệt.", hint: "Gõ “duyệt” vào ô Tìm quyền.", placement: "bottom" },
    { target: ".access-table-wrap", title: "Bảng quyền", body: "Mỗi dòng là một quyền: xem, tạo, sửa, duyệt, xóa, nhập, xuất. Cột trạng thái cho biết đang được phép hay bị chặn.", placement: "top" },
    { target: ".access-role", optional: true, title: "Tra cứu vai trò mẫu", body: "Xem mỗi nhóm quyền mẫu gồm những mã quyền nào trước khi gán cho người dùng.", placement: "top" }
  ], { title: "Phân quyền" });

  tour.register("hub:modules", [
    { target: ".overview-heading", title: "Danh mục phân hệ", body: "Tất cả phân hệ bạn được cấp, xếp theo nhóm nghiệp vụ. Mỗi phân hệ liệt kê các chức năng bên trong.", placement: "bottom" },
    { target: "#hub-function-search", title: "Tìm theo chức năng", body: "Gõ việc cần làm như công nợ, tuần tra hoặc báo cáo. Có thể gõ không dấu.", hint: "Gõ “tuan tra”.", placement: "bottom" },
    { target: ".directory-tabs, .hub-group-select", title: "Lọc theo nhóm", body: "Chọn một nhóm như Công việc hay Tài chính để chỉ xem phân hệ của nhóm đó.", placement: "bottom" },
    { target: ".module-row", title: "Mỗi thẻ là một phân hệ", body: "Bấm tên để mở. Dòng mô tả và danh sách chức năng giúp bạn chọn đúng phân hệ.", placement: "bottom" },
    { target: ".pin-button", title: "Ghim phân hệ hay dùng", body: "Bấm biểu tượng ghim để đưa phân hệ lên Trang chính. Có thể ghim tối đa 5 phân hệ.", placement: "left" },
    { target: ".recent-section", optional: true, title: "Mở gần đây", body: "Các phân hệ bạn vừa mở được nhớ trên máy này. Bấm Xóa lịch sử trên máy khi dùng máy chung.", placement: "top" },
    HELP
  ], { title: "Danh mục phân hệ" });

  tour.register("hub:admin", [
    { title: "Cấu hình phân hệ", body: "Trang dành cho quản trị: thêm phân hệ, đổi tên, chọn ai được thấy và ẩn phân hệ chưa dùng." },
    { target: ".composer", title: "Thêm phân hệ", body: "Nhập tên, mô tả và nhóm để thêm một phân hệ mới vào danh mục.", placement: "bottom" },
    { target: ".editor-board", title: "Phân hệ trong Hub", body: "Mỗi thẻ là một phân hệ đang có. Phân hệ có sẵn không xóa được, chỉ đổi thông tin hoặc ẩn.", placement: "top" },
    { target: ".editor-card .editor-fields", title: "Sửa thông tin trên thẻ", body: "Đổi tên, mô tả, nhóm; chọn Ai được thấy và Trạng thái Đang mở, Sắp có hoặc Ẩn.", placement: "bottom" },
    { target: ".editor-card .editor-actions", title: "Lưu từng thẻ", body: "Bấm Lưu trên đúng thẻ vừa sửa. Nút Xóa chỉ có ở phân hệ tự thêm.", placement: "top" },
    { title: "Kiểm tra sau khi đổi", body: "Đăng nhập bằng tài khoản có vai trò tương ứng để xem danh mục hiển thị đúng như mong muốn." }
  ], { title: "Cấu hình phân hệ" });

  tour.register("hub:residents", [
    { target: ".resident-access > .form-grid", title: "Chọn dự án và cư dân", body: "Chọn dự án rồi chọn tài khoản cư dân cần gán căn.", placement: "bottom" },
    { target: ".resident-access section:nth-of-type(1)", title: "Thêm căn cho tài khoản", body: "Tìm căn theo mã, chọn đúng căn trong danh sách phù hợp rồi bấm Cấp căn.", placement: "bottom" },
    { target: '.resident-access section:nth-of-type(1) input[type="search"]', title: "Tìm căn", body: "Gõ mã căn để thu hẹp danh sách. Hệ thống hiện tối đa 40 căn khớp.", hint: "Gõ một phần mã căn.", placement: "bottom" },
    { target: ".resident-access section:nth-of-type(1) .primary", title: "Cấp căn", body: "Kiểm tra mã căn trước khi bấm Cấp căn. Cư dân dùng được ngay ở Cổng cư dân.", placement: "top" },
    { target: ".resident-access section:nth-of-type(2)", title: "Căn đã cấp", body: "Danh sách căn tài khoản đang được dùng. Bấm Gỡ quyền khi cư dân chuyển đi.", placement: "top" },
    { title: "Cư dân chỉ thấy căn được cấp", body: "Cư dân chỉ gửi và xem yêu cầu của những căn đã cấp. Khi họ báo thiếu căn, kiểm tra lại ở trang này." }
  ], { title: "Gán căn hộ" });

  tour.register("hub:cashflow", [
    { target: '[data-tour="cashflow-job"]', title: "Việc trên Dòng tiền", body: "Một việc: tải mẫu, điền ô vàng, rồi nạp file. Không cần mở dấu ? sang Ngân sách.", placement: "bottom" },
    { target: '[data-tour="cashflow-toolbar"]', title: "Chọn kỳ báo cáo", body: "Từ tháng và Số tháng quyết định cửa sổ báo cáo. Ô Năm trên thanh menu không đổi Dòng tiền.", placement: "bottom" },
    { target: '[data-tour="cashflow-template"], [data-tour="cashflow-toolbar"]', title: "Tải mẫu dự thu / dự chi", body: "Đây là mẫu dự kiến thu chi (ô vàng). Khác hẳn Tải mẫu nhập ngân sách trong menu Thêm trên tab Ngân sách.", placement: "bottom" },
    { target: '[data-tour="cashflow-upload"]', title: "Nạp file đã điền", body: "Chọn file Excel vừa điền. Các tháng trên file ghi đè số dự kiến cũ; bảng hiện Ngân sách, Dự kiến và Lệch.", placement: "bottom" },
    { title: "Đọc cột Lệch", body: "Lệch = ngân sách tháng trừ dự kiến. Tab Chênh lệch là ngân sách trừ chi đã duyệt — khác cột này." }
  ], { title: "Dòng tiền: tải mẫu và nạp dự kiến" });

  tour.register("hub:roles", [
    { target: ".role-definitions", title: "Bốn cấp vai trò", body: "ADMIN quản trị hệ thống; R3 là Ban giám đốc; R2 là nhân viên công ty; R1 là nhân viên tại dự án.", placement: "bottom" },
    { target: ".role-model", title: "Vai trò khác nhóm quyền", body: "Cấp vai trò xác định phạm vi. Quyền nghiệp vụ như Kế toán được cấp riêng ở trang Phân quyền.", placement: "bottom" },
    { target: ".role-filters", title: "Tìm tài khoản", body: "Tìm theo tên hoặc tài khoản, hoặc lọc theo cấp vai trò hiện tại.", placement: "bottom" },
    { target: ".role-account-list", title: "Danh sách tài khoản", body: "Mỗi thẻ ghi tên, tài khoản và cấp vai trò đang có.", placement: "top" },
    { target: ".role-account-list .labeled", title: "Chọn cấp mới", body: "Chọn cấp vai trò mới tại dòng của người dùng. Bạn không thể tự hạ cấp ADMIN của chính mình.", placement: "bottom" },
    { target: ".role-account-list button.secondary", title: "Xem thay đổi rồi lưu", body: "Bấm Xem thay đổi, đọc kỹ cấp mới và phạm vi, rồi bấm Lưu vai trò. Người dùng cần đăng nhập lại.", placement: "bottom" },
    { target: ".role-history", title: "Lịch sử thay đổi vai trò", body: "Ghi tài khoản được đổi, cấp cũ, cấp mới, người thực hiện và thời gian.", placement: "top" },
    { title: "Sau khi gán vai trò", body: "Gán vai trò không sửa quyền nghiệp vụ đã cấp. Vào Phân quyền để kiểm tra quyền tại từng dự án." }
  ], { title: "Vai trò" });
})();
