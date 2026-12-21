-- Preferences follow the person, not the browser.
-- scope "nav" is the sidebar. A project id scopes that building's debt filters.

create table if not exists hub_preferences (
  user_id text not null,
  scope text not null,
  key text not null,
  value text not null,
  primary key (user_id, scope, key)
);

alter table hub_preferences enable row level security;

notify pgrst, 'reload schema';
