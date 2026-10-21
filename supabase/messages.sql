create table if not exists public.messages (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  turn_index integer not null,
  model text,
  estimated_cost numeric,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);

alter table public.messages enable row level security;
