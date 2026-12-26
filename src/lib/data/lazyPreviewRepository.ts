import type {
  Camp,
  CampInput,
  Doctor,
  DoctorDetail,
  DoctorFilters,
  DoctorInput,
  DoctorListItem,
  Hospital,
  HospitalInput,
  ImportBatchSummary,
  PaginatedResult,
  Pharmacy,
  PharmacyInput,
  Product,
  ProductInput,
  VisitInput,
  VisitItem,
} from '../../types/crm';
import type { CrmRepository } from './repository';

let instancePromise: Promise<CrmRepository> | null = null;

export function preloadPreviewRepository(): Promise<CrmRepository> {
  if (!instancePromise) {
    instancePromise = import('./previewRepository')
      .then((m) => new m.PreviewIndexedDbRepository())
      .catch((err) => {
        instancePromise = null;
        throw err;
      });
  }
  return instancePromise;
}

/**
 * Lightweight proxy around PreviewIndexedDbRepository so the 1,300+ line
 * preview repository and seed data are only downloaded in preview mode.
 */
export class LazyPreviewRepository implements CrmRepository {
  readonly mode = 'preview' as const;

  private getRepo(): Promise<CrmRepository> {
    return preloadPreviewRepository();
  }

  async listDoctors(orgId: string, filters: DoctorFilters): Promise<PaginatedResult<DoctorListItem>> {
    return (await this.getRepo()).listDoctors(orgId, filters);
  }

  async listAllDoctorsSlim(orgId: string) {
    return (await this.getRepo()).listAllDoctorsSlim(orgId);
  }

  async getDoctorDetail(orgId: string, doctorId: string): Promise<DoctorDetail | null> {
    return (await this.getRepo()).getDoctorDetail(orgId, doctorId);
  }

  async createDoctor(orgId: string, input: DoctorInput): Promise<Doctor> {
    return (await this.getRepo()).createDoctor(orgId, input);
  }

  async updateDoctor(orgId: string, doctorId: string, input: DoctorInput): Promise<Doctor> {
    return (await this.getRepo()).updateDoctor(orgId, doctorId, input);
  }

  async deleteDoctor(orgId: string, doctorId: string): Promise<void> {
    return (await this.getRepo()).deleteDoctor(orgId, doctorId);
  }

  async listPharmacies(orgId: string, search?: string): Promise<Pharmacy[]> {
    return (await this.getRepo()).listPharmacies(orgId, search);
  }

  async getPharmacyDoctors(orgId: string, pharmacyId: string): Promise<Doctor[]> {
    return (await this.getRepo()).getPharmacyDoctors(orgId, pharmacyId);
  }

  async createPharmacy(orgId: string, input: PharmacyInput): Promise<Pharmacy> {
    return (await this.getRepo()).createPharmacy(orgId, input);
  }

  async updatePharmacy(orgId: string, pharmacyId: string, input: PharmacyInput): Promise<Pharmacy> {
    return (await this.getRepo()).updatePharmacy(orgId, pharmacyId, input);
  }

  async deletePharmacy(orgId: string, pharmacyId: string): Promise<void> {
    return (await this.getRepo()).deletePharmacy(orgId, pharmacyId);
  }

  async listHospitals(orgId: string, search?: string): Promise<Hospital[]> {
    return (await this.getRepo()).listHospitals(orgId, search);
  }

  async getHospitalDoctors(orgId: string, hospitalId: string): Promise<Doctor[]> {
    return (await this.getRepo()).getHospitalDoctors(orgId, hospitalId);
  }

  async createHospital(orgId: string, input: HospitalInput): Promise<Hospital> {
    return (await this.getRepo()).createHospital(orgId, input);
  }

  async updateHospital(orgId: string, hospitalId: string, input: HospitalInput): Promise<Hospital> {
    return (await this.getRepo()).updateHospital(orgId, hospitalId, input);
  }

  async deleteHospital(orgId: string, hospitalId: string): Promise<void> {
    return (await this.getRepo()).deleteHospital(orgId, hospitalId);
  }

  async listProducts(orgId: string, search?: string, includeArchived?: boolean): Promise<Product[]> {
    return (await this.getRepo()).listProducts(orgId, search, includeArchived);
  }

  async getProductDoctors(orgId: string, productId: string): Promise<Doctor[]> {
    return (await this.getRepo()).getProductDoctors(orgId, productId);
  }

  async createProduct(orgId: string, input: ProductInput): Promise<Product> {
    return (await this.getRepo()).createProduct(orgId, input);
  }

  async updateProduct(orgId: string, productId: string, input: ProductInput): Promise<Product> {
    return (await this.getRepo()).updateProduct(orgId, productId, input);
  }

  async archiveProduct(orgId: string, productId: string, archived: boolean): Promise<Product> {
    return (await this.getRepo()).archiveProduct(orgId, productId, archived);
  }

  async deleteProducts(orgId: string, productIds: string[]): Promise<void> {
    return (await this.getRepo()).deleteProducts(orgId, productIds);
  }

  async listCamps(orgId: string, search?: string, status?: string): Promise<Camp[]> {
    return (await this.getRepo()).listCamps(orgId, search, status);
  }

  async getCampDoctors(orgId: string, campId: string): Promise<Doctor[]> {
    return (await this.getRepo()).getCampDoctors(orgId, campId);
  }

  async createCamp(orgId: string, input: CampInput): Promise<Camp> {
    return (await this.getRepo()).createCamp(orgId, input);
  }

  async updateCamp(orgId: string, campId: string, input: CampInput): Promise<Camp> {
    return (await this.getRepo()).updateCamp(orgId, campId, input);
  }

  async deleteCamp(orgId: string, campId: string): Promise<void> {
    return (await this.getRepo()).deleteCamp(orgId, campId);
  }

  async listVisits(
    orgId: string,
    opts?: { search?: string; followUpStatus?: string; doctorId?: string }
  ): Promise<VisitItem[]> {
    return (await this.getRepo()).listVisits(orgId, opts);
  }

  async createVisit(orgId: string, input: VisitInput): Promise<VisitItem> {
    return (await this.getRepo()).createVisit(orgId, input);
  }

  async updateVisitFollowUp(
    orgId: string,
    visitId: string,
    status: VisitItem['follow_up_status']
  ): Promise<void> {
    return (await this.getRepo()).updateVisitFollowUp(orgId, visitId, status);
  }

  async deleteVisit(orgId: string, visitId: string): Promise<void> {
    return (await this.getRepo()).deleteVisit(orgId, visitId);
  }

  async recordImportBatch(
    orgId: string,
    batch: Omit<ImportBatchSummary, 'id' | 'created_at'>
  ): Promise<ImportBatchSummary> {
    return (await this.getRepo()).recordImportBatch(orgId, batch);
  }

  async listImportBatches(orgId: string): Promise<ImportBatchSummary[]> {
    return (await this.getRepo()).listImportBatches(orgId);
  }
}
