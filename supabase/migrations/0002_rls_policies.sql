-- CuraField Medical Representative CRM
-- Migration 0002: Row Level Security (RLS), Workspace Bootstrap RPC, and Auth Triggers

-- ============================================================================
-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
-- ============================================================================
create or replace function public.is_org_member(org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = org_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_org_admin(org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = org_id
      and m.user_id = auth.uid()
      and m.role in ('owner', 'admin')
  );
$$;

-- Automatically create a profile row when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- One-step RPC for first-time users to bootstrap their workspace safely
create or replace function public.create_workspace_for_user(
  workspace_name text,
  territory_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_org_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if char_length(trim(coalesce(workspace_name, ''))) = 0 then
    raise exception 'Workspace name is required';
  end if;

  insert into public.organizations (name, territory, created_by)
  values (trim(workspace_name), nullif(trim(coalesce(territory_name, '')), ''), v_user_id)
  returning id into v_org_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_org_id, v_user_id, 'owner');

  insert into public.profiles (id, default_organization_id, email)
  values (v_user_id, v_org_id, (select email from auth.users where id = v_user_id))
  on conflict (id) do update
    set default_organization_id = excluded.default_organization_id;

  return v_org_id;
end;
$$;

revoke all on function public.create_workspace_for_user(text, text) from public;
grant execute on function public.create_workspace_for_user(text, text) to authenticated;

-- ============================================================================
-- Enable RLS on all tables
-- ============================================================================
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.hospitals enable row level security;
alter table public.pharmacies enable row level security;
alter table public.products enable row level security;
alter table public.camps enable row level security;
alter table public.doctors enable row level security;
alter table public.doctor_pharmacies enable row level security;
alter table public.doctor_hospitals enable row level security;
alter table public.doctor_products enable row level security;
alter table public.doctor_camps enable row level security;
alter table public.visits enable row level security;
alter table public.visit_products enable row level security;
alter table public.import_batches enable row level security;

-- ============================================================================
-- Organizations, Profiles, Members Policies
-- ============================================================================
create policy "Members can view their organizations"
  on public.organizations for select
  using (public.is_org_member(id));

create policy "Admins can update their organizations"
  on public.organizations for update
  using (public.is_org_admin(id))
  with check (public.is_org_admin(id));

create policy "Users can view their own profile"
  on public.profiles for select
  using (id = auth.uid());

create policy "Users can update their own profile"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (id = auth.uid());

create policy "Members can view members of their organizations"
  on public.organization_members for select
  using (public.is_org_member(organization_id));

create policy "Admins can manage organization members"
  on public.organization_members for all
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

-- ============================================================================
-- Macro-equivalent policies for all org-scoped business tables
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'hospitals',
    'pharmacies',
    'products',
    'camps',
    'doctors',
    'doctor_pharmacies',
    'doctor_hospitals',
    'doctor_products',
    'doctor_camps',
    'visits',
    'visit_products',
    'import_batches'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', tbl || '_select_org', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_insert_org', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_update_org', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_delete_org', tbl);

    execute format(
      'create policy %I on public.%I for select using (public.is_org_member(organization_id))',
      tbl || '_select_org', tbl
    );
    execute format(
      'create policy %I on public.%I for insert with check (public.is_org_member(organization_id))',
      tbl || '_insert_org', tbl
    );
    execute format(
      'create policy %I on public.%I for update using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id))',
      tbl || '_update_org', tbl
    );
    execute format(
      'create policy %I on public.%I for delete using (public.is_org_member(organization_id))',
      tbl || '_delete_org', tbl
    );
  end loop;
end;
$$;
