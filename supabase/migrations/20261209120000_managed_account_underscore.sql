-- Tên đăng nhập được dùng thêm dấu gạch dưới, ví dụ bv_maplecourt_1.
alter table public.hub_managed_accounts drop constraint hub_managed_account_format;
alter table public.hub_managed_accounts add constraint hub_managed_account_format check (account ~ '^[a-z0-9][a-z0-9._@+_-]{2,99}$');
