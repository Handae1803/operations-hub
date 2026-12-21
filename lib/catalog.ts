import type { HubModule, ModuleGroupId } from "./types";

export const GROUPS: { id: ModuleGroupId; title: string; subtitle: string }[] = [
  { id: "internal", title: "Công việc", subtitle: "Việc giao trong công ty" },
  { id: "patrol", title: "Hiện trường", subtitle: "Tuần tra, lịch vận hành và ghi nhận hiện trường" },
  { id: "finance", title: "Tài chính", subtitle: "Công nợ, ngân sách, tờ trình" },
];

export const BUILTIN_MODULES: HubModule[] = [
  {
    id:"onoff",name:"Lịch ON/OFF",subtitle:"Danh mục bật/tắt thiết bị, chiếu sáng theo PL1 và duyệt theo phân cấp",group:"patrol",audience:"guard",status:"open",experimental:true,sortOrder:25,monogram:"VH",builtin:true,
    areas:[{id:"list",title:"Danh mục dự án",body:"Rà soát 90 hạng mục PL1, điều chỉnh giờ, thêm hạng mục riêng."},{id:"approval",title:"Duyệt & phiên bản",body:"Trưởng BQL, Trưởng phòng duyệt theo Memo 5.1.2; cài timer rồi áp dụng."},{id:"preview",title:"Xem trước lượt",body:"Danh sách TT1, TT2, TT3, PM và việc tuần/tháng."}],
  },
  {
    id: "patrol-admin",
    name: "Tuần tra",
    subtitle: "Quản trị điểm, ca và độ phủ",
    group: "patrol",
    audience: "staff",
    status: "open",
    sortOrder: 20,
    monogram: "QR",
    builtin: true,
    areas: [
      { id: "diem", title: "Điểm QR", body: "Điểm theo khu, khối, tầng. Mã đã phát không bị nhập đè." },
      { id: "phu", title: "Độ phủ ca", body: "Điểm phải đi, điểm đã có ảnh, điểm bỏ. Quét trùng không tính hai lần." },
      { id: "ton", title: "Tồn đọng", body: "Phiếu hành lang và vệ sinh còn mở: người nhận, hạn, lúc đóng." },
    ],
  },
  {
    id: "patrol-field",
    name: "Quét tuần tra",
    subtitle: "Quét QR trên điện thoại",
    group: "patrol",
    audience: "guard",
    status: "open",
    sortOrder: 30,
    monogram: "HT",
    builtin: true,
    areas: [
      { id: "quet", title: "Quét và ảnh", body: "Chọn ca, quét tem bằng nút trong trang rồi chụp ảnh tại điểm. Ảnh trong thư viện không được nhận." },
      { id: "gui", title: "Gửi lại", body: "Mất mạng rồi gửi lại cùng một mã lần gửi thì còn một dòng." },
    ],
  },
  {
    id: "finance",
    name: "Ngân sách và công nợ",
    subtitle: "Công nợ, ngân sách và đề nghị chi",
    group: "finance",
    audience: "finance",
    status: "open",
    sortOrder: 60,
    monogram: "TC",
    builtin: true,
    areas: [
      { id: "no", title: "Công nợ", body: "Phải thu, đã thu, còn phải thu theo căn và tháng. So các tòa. Lệch tổng file thì không ra báo cáo." },
      { id: "ns", title: "Ngân sách", body: "Kế hoạch theo tháng, yêu cầu sử dụng, duyệt. Chi vượt phải có lý do." },
      { id: "tt", title: "Tờ trình", body: "Xuất từ số đã duyệt, theo mẫu đang dùng trên Apps Script." },
    ],
  },
  {
    id: "totrinh",
    name: "Lập tờ trình",
    subtitle: "Chọn mẫu, điền theo mẫu 01A / 01B / 02, xuất PDF",
    group: "finance",
    audience: "staff",
    status: "open",
    experimental: true,
    sortOrder: 62,
    monogram: "TT",
    builtin: true,
    areas: [
      { id: "chon", title: "Chọn mẫu", body: "Trả lời các câu hỏi theo Mẫu 00 để ra đúng mẫu và kênh trình." },
      { id: "dien", title: "Điền và xem trước", body: "Điền theo từng mục, bảng tự tính, xem trước ngay bên cạnh." },
      { id: "pdf", title: "In / lưu PDF", body: "Tờ trình đã duyệt in khổ A4 đúng bố cục mẫu." },
    ],
  },
  {
    id: "tasks",
    name: "Giao việc",
    subtitle: "Việc, hạn, trao đổi",
    group: "internal",
    audience: "staff",
    status: "open",
    sortOrder: 70,
    monogram: "GV",
    builtin: true,
    areas: [
      { id: "viec", title: "Việc của tôi", body: "Việc được giao, tiến độ, hạn. Quá hạn không tính việc đã xong hoặc đã hủy." },
      { id: "giao", title: "Giao việc", body: "Tạo việc và việc con. Quyền xem theo mã A–E như hệ đang chạy." },
    ],
  },
];
