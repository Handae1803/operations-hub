-- Dự án Demo: ngân sách đã duyệt, số tròn, để xem lưới và báo cáo dòng tiền.
-- Cùng một bộ số cho 2026 và 2027.
-- Tháng thường: thu 170 triệu, chi vận hành 104 triệu, dòng tiền thuần +66 triệu.
-- Tháng 2: lương gồm thưởng Tết, chi vận hành 236 triệu, dòng tiền thuần -66 triệu.
-- Tháng 3: thêm mua thiết bị 20 triệu. Tháng 12: thêm sự kiện 12 triệu.
-- ERF1 thuộc quỹ bảo trì, không đi vào dòng tiền tài khoản vận hành.

insert into projects (id, name, code) values
  ('demo', 'Dự án Demo', 'DEMO')
on conflict (id) do update set name = excluded.name, code = excluded.code;

insert into hub_budgets (
  id, project_id, code, name, month, planned, spent, note, status,
  created_at, created_by, created_name,
  t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12,
  carry, budget_type, sheet_project
)
select
  'demo-' || years.y || '-' || lines.code,
  'demo',
  lines.code,
  lines.name,
  years.y,
  lines.t1 + lines.t2 + lines.t3 + lines.t4 + lines.t5 + lines.t6 + lines.t7 + lines.t8 + lines.t9 + lines.t10 + lines.t11 + lines.t12,
  0,
  lines.note,
  'approved',
  timestamptz '2026-12-07 09:00:00+07',
  'demo',
  'Dữ liệu demo',
  lines.t1, lines.t2, lines.t3, lines.t4, lines.t5, lines.t6, lines.t7, lines.t8, lines.t9, lines.t10, lines.t11, lines.t12,
  0,
  'Monthly',
  'Dự án Demo'
from (values
  ('RM.AP', 'Phí quản lý thu từ Căn hộ', 'Ngân sách demo đã duyệt.', 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric, 120000000::numeric),
  ('RM.OT', 'Phí quản lý thu từ Officetel', 'Ngân sách demo đã duyệt.', 30000000, 30000000, 30000000, 30000000, 30000000, 30000000, 30000000, 30000000, 30000000, 30000000, 30000000, 30000000),
  ('RPa1', 'Tiền thu từ gắn máy tháng', 'Ngân sách demo đã duyệt.', 18000000, 18000000, 18000000, 18000000, 18000000, 18000000, 18000000, 18000000, 18000000, 18000000, 18000000, 18000000),
  ('RO2', 'Lãi tiền gửi', 'Ngân sách demo đã duyệt.', 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000),
  ('EMH2', 'Phí lương gộp', 'Tháng 2 gồm lương tháng và thưởng Tết.', 48000000, 180000000, 48000000, 48000000, 48000000, 48000000, 48000000, 48000000, 48000000, 48000000, 48000000, 48000000),
  ('EMH1', 'Phí quản lý cố định của Demo Property', 'Ngân sách demo đã duyệt.', 25000000, 25000000, 25000000, 25000000, 25000000, 25000000, 25000000, 25000000, 25000000, 25000000, 25000000, 25000000),
  ('ESS1', 'Dịch vụ bảo vệ', 'Ngân sách demo đã duyệt.', 20000000, 20000000, 20000000, 20000000, 20000000, 20000000, 20000000, 20000000, 20000000, 20000000, 20000000, 20000000),
  ('EEW.C', 'Nước công cộng khu vực chung', 'Ngân sách demo đã duyệt.', 8000000, 8000000, 8000000, 8000000, 8000000, 8000000, 8000000, 8000000, 8000000, 8000000, 8000000, 8000000),
  ('EMA1', 'Chi phí điện thoại và internet', 'Ngân sách demo đã duyệt.', 3000000, 3000000, 3000000, 3000000, 3000000, 3000000, 3000000, 3000000, 3000000, 3000000, 3000000, 3000000),
  ('ESC1', 'Tổ chức sự kiện', 'Chỉ tháng 12, sự kiện cuối năm.', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12000000),
  ('EN1', 'Mua trang thiết bị mới cho văn phòng ban quản lý', 'Chỉ tháng 3, mua thiết bị một lần.', 0, 0, 20000000, 0, 0, 0, 0, 0, 0, 0, 0, 0),
  ('ERF1', 'Hợp đồng bảo trì hệ thống PCCC (báo cháy, sprinkler, máy bơm chữa cháy)', 'Quỹ bảo trì, không đi qua tài khoản vận hành.', 6000000, 6000000, 6000000, 6000000, 6000000, 6000000, 6000000, 6000000, 6000000, 6000000, 6000000, 6000000)
) as lines(code, name, note, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12)
cross join (values ('2026'), ('2027')) as years(y)
on conflict (id) do update set
  name = excluded.name,
  planned = excluded.planned,
  spent = excluded.spent,
  note = excluded.note,
  status = excluded.status,
  t1 = excluded.t1, t2 = excluded.t2, t3 = excluded.t3, t4 = excluded.t4,
  t5 = excluded.t5, t6 = excluded.t6, t7 = excluded.t7, t8 = excluded.t8,
  t9 = excluded.t9, t10 = excluded.t10, t11 = excluded.t11, t12 = excluded.t12,
  carry = excluded.carry,
  budget_type = excluded.budget_type,
  sheet_project = excluded.sheet_project;
