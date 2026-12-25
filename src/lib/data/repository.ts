import type {
  Camp,
  CampInput,
  DashboardCounts,
  Doctor,
  DoctorDetail,
  DoctorFacetOptions,
  DoctorFilters,
  DoctorInput,
  DoctorListItem,
  Hospital,
  HospitalInput,
  ImportBatchSummary,
  Organization,
  PaginatedResult,
  Pharmacy,
  PharmacyInput,
  Product,
  ProductInput,
  VisitInput,
  VisitItem,
} from '../../types/crm';

export interface CrmRepository {
  readonly mode: 'supabase' | 'preview';

  // Counts & Facets
  getDashboardCounts(orgId: string): Promise<DashboardCounts>;
  getDoctorFacets(orgId: string): Promise<DoctorFacetOptions>;

  // Doctors
  listDoctors(orgId: string, filters: DoctorFilters): Promise<PaginatedResult<DoctorListItem>>;
  listAllDoctorsSlim(orgId: string): Promise<Pick<Doctor, 'id' | 'name' | 'specialty' | 'city' | 'area' | 'phone' | 'registration_number' | 'clinic_name' | 'is_active' | 'notes'>[]>;
  getDoctorDetail(orgId: string, doctorId: string): Promise<DoctorDetail | null>;
  createDoctor(orgId: string, input: DoctorInput): Promise<Doctor>;
  updateDoctor(orgId: string, doctorId: string, input: DoctorInput): Promise<Doctor>;
  deleteDoctor(orgId: string, doctorId: string): Promise<void>;
  linkDoctorEntities(
    orgId: string,
    doctorId: string,
    type: 'pharmacy' | 'hospital' | 'product' | 'camp',
    entityId: string
  ): Promise<void>;
  unlinkDoctorEntities(
    orgId: string,
    doctorId: string,
    type: 'pharmacy' | 'hospital' | 'product' | 'camp',
    entityId: string
  ): Promise<void>;

  // Pharmacies
  listPharmacies(orgId: string, search?: string): Promise<Pharmacy[]>;
  getPharmacyDoctors(orgId: string, pharmacyId: string): Promise<Doctor[]>;
  createPharmacy(orgId: string, input: PharmacyInput): Promise<Pharmacy>;
  updatePharmacy(orgId: string, pharmacyId: string, input: PharmacyInput): Promise<Pharmacy>;
  deletePharmacy(orgId: string, pharmacyId: string): Promise<void>;

  // Hospitals
  listHospitals(orgId: string, search?: string): Promise<Hospital[]>;
  getHospitalDoctors(orgId: string, hospitalId: string): Promise<Doctor[]>;
  createHospital(orgId: string, input: HospitalInput): Promise<Hospital>;
  updateHospital(orgId: string, hospitalId: string, input: HospitalInput): Promise<Hospital>;
  deleteHospital(orgId: string, hospitalId: string): Promise<void>;

  // Products
  listProducts(orgId: string, search?: string, includeArchived?: boolean): Promise<Product[]>;
  getProductDoctors(orgId: string, productId: string): Promise<Doctor[]>;
  createProduct(orgId: string, input: ProductInput): Promise<Product>;
  updateProduct(orgId: string, productId: string, input: ProductInput): Promise<Product>;
  archiveProduct(orgId: string, productId: string, archived: boolean): Promise<Product>;

  // Camps
  listCamps(orgId: string, search?: string, status?: string): Promise<Camp[]>;
  getCampDoctors(orgId: string, campId: string): Promise<Doctor[]>;
  createCamp(orgId: string, input: CampInput): Promise<Camp>;
  updateCamp(orgId: string, campId: string, input: CampInput): Promise<Camp>;
  deleteCamp(orgId: string, campId: string): Promise<void>;

  // Visits
  listVisits(orgId: string, opts?: { search?: string; followUpStatus?: string; doctorId?: string }): Promise<VisitItem[]>;
  createVisit(orgId: string, input: VisitInput): Promise<VisitItem>;
  updateVisitFollowUp(orgId: string, visitId: string, status: VisitItem['follow_up_status']): Promise<void>;
  deleteVisit(orgId: string, visitId: string): Promise<void>;

  // Workspaces (Supabase)
  listOrganizations?(): Promise<Organization[]>;
  createOrganization?(name: string, territory?: string): Promise<Organization>;

  // Import batches
  recordImportBatch(orgId: string, batch: Omit<ImportBatchSummary, 'id' | 'created_at'>): Promise<ImportBatchSummary>;
  listImportBatches(orgId: string): Promise<ImportBatchSummary[]>;
}
