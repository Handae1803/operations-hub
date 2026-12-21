-- Finance review trail (lib/m3.ts financeTrail): lists read events by module, title and time;
-- save and approve read the events of given lines by the id at the start of detail ("<id> · …").
create index if not exists hub_events_finance_trail_idx
  on public.hub_events (module_id, title, at desc);

create index if not exists hub_events_finance_detail_idx
  on public.hub_events (detail text_pattern_ops)
  where module_id = 'finance';
