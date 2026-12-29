create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null, email text not null, company text, phone text,
  service text not null, budget text, country text, message text not null,
  created_at timestamptz not null default now(),
  email_status text not null default 'pending' check (email_status in ('pending','sent','failed')),
  status text not null default 'pending' check (status in ('pending','contacted','completed')),
  ip_hash text
);
create index on public.inquiries (ip_hash, created_at);
-- RLS on with no policies: public keys get nothing; only the server secret key has access.
alter table public.inquiries enable row level security;
revoke all on public.inquiries from anon, authenticated;
grant select, insert, update, delete on public.inquiries to service_role;
