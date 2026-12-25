import type { CrmRepository } from './repository';
import {
  listSyncQueue,
  removeSyncQueueItem,
  updateSyncQueueItem,
} from '../offline/db';
import type {
  CampInput,
  DoctorInput,
  HospitalInput,
  PharmacyInput,
  ProductInput,
  VisitInput,
} from '../../types/crm';

export interface SyncRunResult {
  synced: number;
  failed: number;
  remaining: number;
}

export async function replaySyncQueue(repo: CrmRepository): Promise<SyncRunResult> {
  if (repo.mode !== 'supabase') {
    return { synced: 0, failed: 0, remaining: 0 };
  }
  const items = await listSyncQueue();
  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      if (item.entity === 'doctor') {
        if (item.action === 'create') {
          await repo.createDoctor(item.organizationId, item.payload as DoctorInput);
        } else if (item.action === 'update' && item.recordId) {
          await repo.updateDoctor(item.organizationId, item.recordId, item.payload as DoctorInput);
        } else if (item.action === 'delete' && item.recordId) {
          await repo.deleteDoctor(item.organizationId, item.recordId);
        }
      } else if (item.entity === 'pharmacy') {
        if (item.action === 'create') await repo.createPharmacy(item.organizationId, item.payload as PharmacyInput);
        else if (item.action === 'update' && item.recordId) await repo.updatePharmacy(item.organizationId, item.recordId, item.payload as PharmacyInput);
      } else if (item.entity === 'hospital') {
        if (item.action === 'create') await repo.createHospital(item.organizationId, item.payload as HospitalInput);
        else if (item.action === 'update' && item.recordId) await repo.updateHospital(item.organizationId, item.recordId, item.payload as HospitalInput);
      } else if (item.entity === 'product') {
        if (item.action === 'create') await repo.createProduct(item.organizationId, item.payload as ProductInput);
        else if (item.action === 'update' && item.recordId) await repo.updateProduct(item.organizationId, item.recordId, item.payload as ProductInput);
      } else if (item.entity === 'camp') {
        if (item.action === 'create') await repo.createCamp(item.organizationId, item.payload as CampInput);
        else if (item.action === 'update' && item.recordId) await repo.updateCamp(item.organizationId, item.recordId, item.payload as CampInput);
      } else if (item.entity === 'visit') {
        if (item.action === 'create') await repo.createVisit(item.organizationId, item.payload as VisitInput);
      }

      await removeSyncQueueItem(item.id);
      synced += 1;
    } catch (err) {
      failed += 1;
      await updateSyncQueueItem({
        ...item,
        status: 'failed',
        retryCount: item.retryCount + 1,
        errorMessage: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  }

  const after = await listSyncQueue();
  return { synced, failed, remaining: after.length };
}
