export type CampStatus = 'planned' | 'ongoing' | 'completed' | 'cancelled';
export type FollowUpStatus = 'none' | 'pending' | 'completed' | 'missed';
export type AppSection =
  | 'doctors'
  | 'pharmacies'
  | 'hospitals'
  | 'products'
  | 'camps'
  | 'visits'
  | 'reports'
  | 'import'
  | 'setup';

export interface Organization {
  id: string;
  name: string;
  territory: string | null;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  default_organization_id: string | null;
}

export interface Hospital {
  id: string;
  organization_id: string;
  name: string;
  phone: string | null;
  alternate_phone: string | null;
  email: string | null;
  address: string | null;
  area: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pin_code: string | null;
  notes: string | null;
  is_active: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  doctor_count?: number;
}

export interface Pharmacy {
  id: string;
  organization_id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  alternate_phone: string | null;
  email: string | null;
  address: string | null;
  area: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pin_code: string | null;
  notes: string | null;
  is_active: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  doctor_count?: number;
}

export interface Product {
  id: string;
  organization_id: string;
  name: string;
  brand_name: string | null;
  category: string | null;
  description: string | null;
  is_active: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  doctor_count?: number;
}

export interface Camp {
  id: string;
  organization_id: string;
  name: string;
  camp_date: string | null;
  venue: string | null;
  area: string | null;
  city: string | null;
  description: string | null;
  status: CampStatus;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  doctor_count?: number;
}

export interface Doctor {
  id: string;
  organization_id: string;
  name: string;
  specialty: string | null;
  qualification: string | null;
  registration_number: string | null;
  phone: string | null;
  alternate_phone: string | null;
  email: string | null;
  clinic_name: string | null;
  primary_hospital_id: string | null;
  address: string | null;
  area: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pin_code: string | null;
  notes: string | null;
  is_active: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DoctorListItem extends Doctor {
  primary_hospital_name: string | null;
  linked_pharmacy_count: number;
  linked_pharmacy_names: string[];
  linked_product_count: number;
  linked_product_names: string[];
  linked_camp_count: number;
  linked_hospital_count: number;
  linked_hospital_ids?: string[];
  linked_pharmacy_ids?: string[];
  linked_product_ids?: string[];
  linked_camp_ids?: string[];
  last_visit_at: string | null;
}

export interface DoctorDetail extends Doctor {
  primary_hospital: Hospital | null;
  hospitals: Hospital[];
  pharmacies: Pharmacy[];
  products: Product[];
  camps: Camp[];
  visits: VisitItem[];
}

export interface VisitItem {
  id: string;
  organization_id: string;
  doctor_id: string;
  doctor_name?: string;
  doctor_specialty?: string | null;
  visited_at: string;
  notes: string;
  follow_up_date: string | null;
  follow_up_status: FollowUpStatus;
  product_ids: string[];
  product_names?: string[];
  created_at: string;
  updated_at: string;
}

export interface DashboardCounts {
  doctors: number;
  pharmacies: number;
  hospitals: number;
}

export type DoctorSortOption = 'name_asc' | 'name_desc' | 'updated_desc' | 'created_desc' | 'rx_first';

export interface DoctorFilters {
  search: string;
  specialties: string[];
  areas: string[];
  hospitalIds: string[];
  pharmacyIds: string[];
  productIds: string[];
  campIds: string[];
  status: 'all' | 'active' | 'inactive';
  sort: DoctorSortOption;
  page: number;
  pageSize: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface DoctorFacetOptions {
  specialties: string[];
  areas: string[];
}

export interface DoctorInput {
  name: string;
  specialty?: string | null;
  qualification?: string | null;
  registration_number?: string | null;
  phone?: string | null;
  alternate_phone?: string | null;
  email?: string | null;
  clinic_name?: string | null;
  primary_hospital_id?: string | null;
  address?: string | null;
  area?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pin_code?: string | null;
  notes?: string | null;
  is_active: boolean;
  pharmacy_ids?: string[];
  hospital_ids?: string[];
  product_ids?: string[];
  camp_ids?: string[];
  client_mutation_id?: string;
}

export interface PharmacyInput {
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  alternate_phone?: string | null;
  email?: string | null;
  address?: string | null;
  area?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pin_code?: string | null;
  notes?: string | null;
  is_active: boolean;
  doctor_ids?: string[];
  client_mutation_id?: string;
}

export interface HospitalInput {
  name: string;
  phone?: string | null;
  alternate_phone?: string | null;
  email?: string | null;
  address?: string | null;
  area?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pin_code?: string | null;
  notes?: string | null;
  is_active: boolean;
  doctor_ids?: string[];
  client_mutation_id?: string;
}

export interface ProductInput {
  name: string;
  brand_name?: string | null;
  category?: string | null;
  description?: string | null;
  is_active: boolean;
  doctor_ids?: string[];
  client_mutation_id?: string;
}

export interface CampInput {
  name: string;
  camp_date?: string | null;
  venue?: string | null;
  area?: string | null;
  city?: string | null;
  description?: string | null;
  status: CampStatus;
  doctor_ids?: string[];
  client_mutation_id?: string;
}

export interface VisitInput {
  doctor_id: string;
  visited_at: string;
  notes: string;
  follow_up_date?: string | null;
  follow_up_status: FollowUpStatus;
  product_ids?: string[];
  client_mutation_id?: string;
}

export interface SyncQueueItem {
  id: string;
  entity: 'doctor' | 'pharmacy' | 'hospital' | 'product' | 'camp' | 'visit';
  action: 'create' | 'update' | 'delete';
  recordId?: string;
  payload: unknown;
  organizationId: string;
  createdAt: string;
  status: 'pending' | 'failed';
  errorMessage?: string;
  retryCount: number;
}

export interface ImportBatchSummary {
  id: string;
  file_name: string;
  target_entity: string;
  total_rows: number;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  error_count: number;
  created_at: string;
}
