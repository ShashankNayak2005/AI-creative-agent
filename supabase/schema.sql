-- Creativa AI — Supabase PostgreSQL Schema
-- Run this script in your Supabase project's SQL Editor.

create extension if not exists "pgcrypto";

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  fal_conversation_id text unique,
  title text not null default 'New creative session',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conversations_updated_at
  on public.conversations (updated_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  operations jsonb not null default '[]'::jsonb,
  activities jsonb not null default '[]'::jsonb,
  plan jsonb,
  pending_inputs jsonb not null default '[]'::jsonb,
  fal_response_id text,
  status text,
  error jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_created
  on public.messages (conversation_id, created_at asc);

create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  fal_response_id text,
  fal_artifact_id text not null,
  kind text not null,
  media_type text,
  url text not null,
  mime_type text not null,
  status text not null default 'completed',
  is_final boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (conversation_id, fal_artifact_id, url)
);

create index if not exists idx_generations_conversation_created
  on public.generations (conversation_id, created_at asc);

create index if not exists idx_generations_message_id
  on public.generations (message_id);

-- Grant table privileges for server-side Supabase secret / service_role keys
grant usage on schema public to service_role;
grant all privileges on table public.conversations, public.messages, public.generations to service_role;
