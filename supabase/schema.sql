-- Apply in the Supabase SQL editor. Workspace and asset access stay server-side.
create table if not exists public.campaigns (
  workspace uuid not null,
  id uuid not null,
  domain text not null,
  stage text not null,
  revision integer not null,
  updated_at timestamptz not null,
  snapshot jsonb not null,
  primary key (workspace, id)
);
create index if not exists campaigns_workspace_updated on public.campaigns (workspace, updated_at desc);

create table if not exists public.brands (
  workspace uuid not null,
  domain text not null,
  kit jsonb not null,
  primary key (workspace, domain)
);
create table if not exists public.products (
  workspace uuid not null,
  domain text not null,
  id text not null,
  product jsonb not null,
  primary key (workspace, domain, id),
  foreign key (workspace, domain) references public.brands (workspace, domain)
);
create table if not exists public.workflow_runs (
  workspace uuid not null,
  campaign_id uuid not null,
  stage text not null,
  status text not null,
  lock_until timestamptz,
  error text,
  primary key (workspace, campaign_id),
  foreign key (workspace, campaign_id) references public.campaigns (workspace, id)
);
create table if not exists public.ads (
  workspace uuid not null,
  campaign_id uuid not null,
  status text not null,
  approved_variant uuid,
  approved_at timestamptz,
  primary key (workspace, campaign_id),
  foreign key (workspace, campaign_id) references public.campaigns (workspace, id)
);
create table if not exists public.variants (
  workspace uuid not null,
  campaign_id uuid not null,
  id uuid not null,
  parent_id uuid,
  created_at timestamptz not null,
  storage_path text not null,
  creative jsonb not null,
  primary key (workspace, campaign_id, id),
  foreign key (workspace, campaign_id) references public.ads (workspace, campaign_id)
);
create table if not exists public.feedback (
  workspace uuid not null,
  campaign_id uuid not null,
  variant_id uuid not null,
  note text not null,
  primary key (workspace, campaign_id, variant_id),
  foreign key (workspace, campaign_id, variant_id) references public.variants (workspace, campaign_id, id)
);
create table if not exists public.assets (
  workspace uuid not null,
  campaign_id uuid not null,
  id text not null,
  kind text not null,
  source_url text not null,
  storage_path text,
  label text not null,
  primary key (workspace, campaign_id, id),
  foreign key (workspace, campaign_id) references public.campaigns (workspace, id)
);

alter table public.campaigns enable row level security;
alter table public.brands enable row level security;
alter table public.products enable row level security;
alter table public.workflow_runs enable row level security;
alter table public.ads enable row level security;
alter table public.variants enable row level security;
alter table public.feedback enable row level security;
alter table public.assets enable row level security;

grant select, insert, update on public.campaigns, public.brands, public.products, public.workflow_runs,
  public.ads, public.variants, public.feedback, public.assets to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-assets', 'studio-assets', false, 10000000, array['image/jpeg', 'image/png', 'text/html'])
on conflict (id) do nothing;

create or replace function public.save_studio_campaign(p_workspace uuid, p_expected integer, p_snapshot jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  campaign uuid := (p_snapshot->>'id')::uuid;
  store_domain text := p_snapshot->>'domain';
  next_stage text := p_snapshot->>'stage';
  next_revision integer := (p_snapshot->>'revision')::integer;
  changed integer;
  entry jsonb;
begin
  if next_revision <> p_expected + 1 then
    raise exception 'Revision must increase by one';
  end if;

  if p_expected = -1 then
    insert into public.campaigns (workspace, id, domain, stage, revision, updated_at, snapshot)
    values (p_workspace, campaign, store_domain, next_stage, next_revision,
      (p_snapshot->>'updatedAt')::timestamptz, p_snapshot)
    on conflict (workspace, id) do nothing;
  else
    update public.campaigns set stage = next_stage, revision = next_revision,
      updated_at = (p_snapshot->>'updatedAt')::timestamptz, snapshot = p_snapshot
    where workspace = p_workspace and id = campaign and revision = p_expected;
  end if;
  get diagnostics changed = ROW_COUNT;
  if changed = 0 then return false; end if;

  insert into public.workflow_runs (workspace, campaign_id, stage, status, lock_until, error)
  values (p_workspace, campaign, next_stage, p_snapshot->>'status',
    to_timestamp((p_snapshot->>'lockUntil')::double precision / 1000), p_snapshot->>'error')
  on conflict (workspace, campaign_id) do update
    set stage=excluded.stage, status=excluded.status, lock_until=excluded.lock_until, error=excluded.error;

  if p_snapshot ? 'brand' and p_snapshot->'brand' <> 'null'::jsonb and (p_snapshot->'brand'->>'productLine') <> '' then
    insert into public.brands (workspace, domain, kit) values (p_workspace, store_domain, p_snapshot->'brand')
    on conflict (workspace, domain) do update set kit=excluded.kit;
    for entry in select value from jsonb_array_elements(p_snapshot->'products') loop
      insert into public.products (workspace, domain, id, product)
      values (p_workspace, store_domain, entry->>'id', entry)
      on conflict (workspace, domain, id) do update set product=excluded.product;
    end loop;
  end if;

  insert into public.ads (workspace, campaign_id, status, approved_variant, approved_at)
  values (p_workspace, campaign,
    case when next_stage = 'approved' then 'approved'
      when jsonb_array_length(p_snapshot->'variants') > 0 then 'draft' else 'pending' end,
    (p_snapshot->>'approvedId')::uuid, (p_snapshot->>'approvedAt')::timestamptz)
  on conflict (workspace, campaign_id) do update set status=excluded.status,
    approved_variant=excluded.approved_variant, approved_at=excluded.approved_at;

  for entry in select value from jsonb_array_elements(p_snapshot->'variants') loop
    insert into public.variants (workspace, campaign_id, id, parent_id, created_at, storage_path, creative)
    values (p_workspace, campaign, (entry->>'id')::uuid, (entry->>'parentId')::uuid,
      (entry->>'createdAt')::timestamptz, entry->>'image', entry)
    on conflict (workspace, campaign_id, id) do nothing;
    if entry ? 'feedback' and entry->>'feedback' is not null then
      insert into public.feedback (workspace, campaign_id, variant_id, note)
      values (p_workspace, campaign, (entry->>'id')::uuid, entry->>'feedback')
      on conflict (workspace, campaign_id, variant_id) do nothing;
    end if;
  end loop;

  for entry in select value from jsonb_array_elements(p_snapshot->'assets') loop
    insert into public.assets (workspace, campaign_id, id, kind, source_url, storage_path, label)
    values (p_workspace, campaign, entry->>'id', entry->>'kind', entry->>'url', entry->>'path', entry->>'label')
    on conflict (workspace, campaign_id, id) do nothing;
  end loop;
  return true;
end;
$$;

revoke all on function public.save_studio_campaign(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.save_studio_campaign(uuid, integer, jsonb) to service_role;
