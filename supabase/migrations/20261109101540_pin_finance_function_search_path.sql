-- These invoker functions read public finance tables. Pin the schema order
-- so a caller cannot change the names resolved by their SQL bodies.
ALTER FUNCTION public.hub_m3_debt_overview(text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.hub_m3_debt_overview_kpi(text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.hub_m3_debt_overview_open(text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.hub_m3_debt_unit(text, text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.hub_m3_debt_units(text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.hub_m3_ops_debt(text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.hub_m3_ops_debt_open(text, text) SET search_path = pg_catalog, public, pg_temp;
