-- This event trigger is used by database DDL, not by web clients.
-- Remove invocation rights inherited from PUBLIC and explicit client grants.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
