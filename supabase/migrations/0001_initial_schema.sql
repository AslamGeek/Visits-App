-- CuraField Medical Representative CRM
-- Migration 0001: Core normalized PostgreSQL schema, constraints, triggers, and indexes

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ============================================================================
-- Helper: updated_at trigger
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ============================================================================
-- Organizations & Multi-Rep Workspace Membership
-- ============================================================================
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  territory text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  phone text,
  default_organization_id uuid references public.organizations(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default timezone('utc', now()),
  unique (organization_id, user_id)
);

create index if not exists idx_org_members_user on public.organization_members(user_id);
create index if not exists idx_org_members_org on public.organization_members(organization_id);

-- ============================================================================
-- Hospitals
-- ============================================================================
create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text,
  alternate_phone text,
  email text,
  address text,
  area text,
  city text,
  district text,
  state text,
  pin_code text,
  notes text,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  client_mutation_id uuid unique,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_hospitals_unique_name_city
  on public.hospitals (organization_id, lower(trim(name)), coalesce(lower(trim(city)), ''))
  where archived_at is null;
create index if not exists idx_hospitals_org_active on public.hospitals(organization_id, is_active);
create index if not exists idx_hospitals_name_trgm on public.hospitals using gin (name gin_trgm_ops);
create index if not exists idx_hospitals_city_trgm on public.hospitals using gin (coalesce(city, '') gin_trgm_ops);
create index if not exists idx_hospitals_area_trgm on public.hospitals using gin (coalesce(area, '') gin_trgm_ops);

create trigger trg_hospitals_updated_at
  before update on public.hospitals
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Pharmacies
-- ============================================================================
create table if not exists public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  contact_person text,
  phone text,
  alternate_phone text,
  email text,
  address text,
  area text,
  city text,
  district text,
  state text,
  pin_code text,
  notes text,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  client_mutation_id uuid unique,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_pharmacies_unique_name_city
  on public.pharmacies (organization_id, lower(trim(name)), coalesce(lower(trim(city)), ''))
  where archived_at is null;
create index if not exists idx_pharmacies_org_active on public.pharmacies(organization_id, is_active);
create index if not exists idx_pharmacies_name_trgm on public.pharmacies using gin (name gin_trgm_ops);
create index if not exists idx_pharmacies_area_trgm on public.pharmacies using gin (coalesce(area, '') gin_trgm_ops);
create index if not exists idx_pharmacies_city_trgm on public.pharmacies using gin (coalesce(city, '') gin_trgm_ops);

create trigger trg_pharmacies_updated_at
  before update on public.pharmacies
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Products
-- ============================================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  brand_name text,
  category text,
  description text,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  client_mutation_id uuid unique,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_products_unique_name_brand
  on public.products (organization_id, lower(trim(name)), coalesce(lower(trim(brand_name)), ''))
  where archived_at is null;
create index if not exists idx_products_org_active on public.products(organization_id, is_active);
create index if not exists idx_products_category on public.products(organization_id, category);
create index if not exists idx_products_name_trgm on public.products using gin (name gin_trgm_ops);

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Camps
-- ============================================================================
create table if not exists public.camps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  camp_date date,
  venue text,
  area text,
  city text,
  description text,
  status text not null default 'planned' check (status in ('planned', 'ongoing', 'completed', 'cancelled')),
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  client_mutation_id uuid unique,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_camps_org_date on public.camps(organization_id, camp_date desc nulls last);
create index if not exists idx_camps_org_status on public.camps(organization_id, status);
create index if not exists idx_camps_name_trgm on public.camps using gin (name gin_trgm_ops);

create trigger trg_camps_updated_at
  before update on public.camps
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Doctors (Primary Entity)
-- ============================================================================
create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  specialty text,
  qualification text,
  registration_number text,
  phone text,
  alternate_phone text,
  email text,
  clinic_name text,
  primary_hospital_id uuid references public.hospitals(id) on delete set null,
  address text,
  area text,
  city text,
  district text,
  state text,
  pin_code text,
  notes text,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  client_mutation_id uuid unique,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Guard against obvious duplicate doctors within the same organization
create unique index if not exists idx_doctors_unique_reg_no
  on public.doctors (organization_id, lower(trim(registration_number)))
  where registration_number is not null and trim(registration_number) <> '' and archived_at is null;

create index if not exists idx_doctors_org_active_name on public.doctors(organization_id, is_active, name);
create index if not exists idx_doctors_org_specialty on public.doctors(organization_id, specialty);
create index if not exists idx_doctors_org_city on public.doctors(organization_id, city);
create index if not exists idx_doctors_org_area on public.doctors(organization_id, area);
create index if not exists idx_doctors_primary_hospital on public.doctors(primary_hospital_id);
create index if not exists idx_doctors_org_updated on public.doctors(organization_id, updated_at desc);

-- Trigram indexes for fast ILIKE search across thousands of doctors
create index if not exists idx_doctors_name_trgm on public.doctors using gin (name gin_trgm_ops);
create index if not exists idx_doctors_specialty_trgm on public.doctors using gin (coalesce(specialty, '') gin_trgm_ops);
create index if not exists idx_doctors_phone_trgm on public.doctors using gin (coalesce(phone, '') gin_trgm_ops);
create index if not exists idx_doctors_clinic_trgm on public.doctors using gin (coalesce(clinic_name, '') gin_trgm_ops);
create index if not exists idx_doctors_area_trgm on public.doctors using gin (coalesce(area, '') gin_trgm_ops);
create index if not exists idx_doctors_city_trgm on public.doctors using gin (coalesce(city, '') gin_trgm_ops);

create trigger trg_doctors_updated_at
  before update on public.doctors
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Many-to-Many Relationship Tables
-- ============================================================================
create table if not exists public.doctor_pharmacies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (doctor_id, pharmacy_id)
);
create index if not exists idx_doc_pharm_org on public.doctor_pharmacies(organization_id);
create index if not exists idx_doc_pharm_doc on public.doctor_pharmacies(doctor_id);
create index if not exists idx_doc_pharm_pharm on public.doctor_pharmacies(pharmacy_id);

create table if not exists public.doctor_hospitals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  department text,
  is_primary boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  unique (doctor_id, hospital_id)
);
create index if not exists idx_doc_hosp_org on public.doctor_hospitals(organization_id);
create index if not exists idx_doc_hosp_doc on public.doctor_hospitals(doctor_id);
create index if not exists idx_doc_hosp_hosp on public.doctor_hospitals(hospital_id);

create table if not exists public.doctor_products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (doctor_id, product_id)
);
create index if not exists idx_doc_prod_org on public.doctor_products(organization_id);
create index if not exists idx_doc_prod_doc on public.doctor_products(doctor_id);
create index if not exists idx_doc_prod_prod on public.doctor_products(product_id);

create table if not exists public.doctor_camps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  camp_id uuid not null references public.camps(id) on delete cascade,
  role text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (doctor_id, camp_id)
);
create index if not exists idx_doc_camp_org on public.doctor_camps(organization_id);
create index if not exists idx_doc_camp_doc on public.doctor_camps(doctor_id);
create index if not exists idx_doc_camp_camp on public.doctor_camps(camp_id);

-- ============================================================================
-- Visits / Activity History
-- ============================================================================
create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  visited_at timestamptz not null default timezone('utc', now()),
  notes text not null default '',
  follow_up_date date,
  follow_up_status text not null default 'none' check (follow_up_status in ('none', 'pending', 'completed', 'missed')),
  created_by uuid references auth.users(id) on delete set null,
  client_mutation_id uuid unique,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_visits_org_visited on public.visits(organization_id, visited_at desc);
create index if not exists idx_visits_doc_visited on public.visits(doctor_id, visited_at desc);
create index if not exists idx_visits_follow_up on public.visits(organization_id, follow_up_status, follow_up_date);

create trigger trg_visits_updated_at
  before update on public.visits
  for each row execute function public.set_updated_at();

create table if not exists public.visit_products (
  visit_id uuid not null references public.visits(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  primary key (visit_id, product_id)
);
create index if not exists idx_visit_products_org on public.visit_products(organization_id);

-- ============================================================================
-- Import Batches (Audit trail for spreadsheet migrations)
-- ============================================================================
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  file_name text not null,
  target_entity text not null,
  total_rows integer not null default 0,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  skipped_count integer not null default 0,
  error_count integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_import_batches_org on public.import_batches(organization_id, created_at desc);
