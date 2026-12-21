-- Allow work emails as sign-in names (name@example.com), still lowercase, up to 100 characters.
alter table public.hub_managed_accounts drop constraint if exists hub_managed_account_format;
alter table public.hub_managed_accounts add constraint hub_managed_account_format check (account ~ '^[a-z0-9][a-z0-9._@+-]{2,99}$');
