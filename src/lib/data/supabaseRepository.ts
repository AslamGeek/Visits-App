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
  Organization,
  PaginatedResult,
  Pharmacy,
  PharmacyInput,
  Product,
  ProductInput,
  VisitInput,
  VisitItem,
} from '../../types/crm';
import { getSupabaseClientAsync } from '../supabase/client';
import { createUuid, enqueueSyncMutation, getOfflineDb } from '../offline/db';
import { parseDoctorMeta, sanitizeDoctorNotesForProducts } from '../doctors/doctorMeta';
import type { CrmRepository } from './repository';

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError && /fetch|network|failed/i.test(err.message)) return true;
  return false;
}

function escapePostgrestFilter(value: string): string {
  // Neutralize PostgREST filter delimiters (, ( ) %) while preserving readable search
  return value.replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
}

function toReadableError(error: { code?: string; message?: string; details?: string | null; hint?: string | null }, fallback: string): Error {
  const code = error.code ?? '';
  const msg = error.message?.trim() ?? '';
  if (
    code === 'PGRST202' ||
    code === '42883' ||
    /create_workspace_for_user/i.test(msg)
  ) {
    return new Error(
      'Database setup is incomplete: run both 0001_initial_schema.sql and 0002_rls_policies.sql in Supabase SQL Editor, then try again.'
    );
  }
  if (code === 'PGRST205' || code === '42P01' || /relation .* does not exist/i.test(msg)) {
    return new Error(
      'Database tables are missing: run 0001_initial_schema.sql and 0002_rls_policies.sql in Supabase SQL Editor, then try again.'
    );
  }
  const detail = error.hint?.trim() || error.details?.trim() || '';
  return new Error(msg ? (detail ? `${msg} (${detail})` : msg) : fallback);
}

export class SupabaseRepository implements CrmRepository {
  readonly mode = 'supabase' as const;

  async listOrganizations(): Promise<Organization[]> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('organizations')
      .select('id, name, territory, created_at')
      .order('created_at', { ascending: true });
    if (error) throw toReadableError(error, 'Could not load workspaces.');
    return (data ?? []) as Organization[];
  }

  async createOrganization(name: string, territory?: string): Promise<Organization> {
    const client = await getSupabaseClientAsync();
    const { data: orgId, error } = await client.rpc('create_workspace_for_user', {
      workspace_name: name,
      territory_name: territory ?? null,
    });
    if (error) throw toReadableError(error, 'Could not create workspace.');
    const { data: org, error: fetchErr } = await client
      .from('organizations')
      .select('id, name, territory, created_at')
      .eq('id', orgId)
      .single();
    if (fetchErr) throw toReadableError(fetchErr, 'Workspace was created, but could not be loaded.');
    return org as Organization;
  }

  private async resolveMatchingDoctorIds(orgId: string, filters: DoctorFilters): Promise<string[] | null> {
    const client = await getSupabaseClientAsync();
    const tasks: Promise<string[]>[] = [];

    if (filters.pharmacyIds.length > 0) {
      tasks.push((async () => {
        const { data, error } = await client
          .from('doctor_pharmacies')
          .select('doctor_id')
          .eq('organization_id', orgId)
          .in('pharmacy_id', filters.pharmacyIds);
        if (error) throw error;
        return (data ?? []).map((r) => r.doctor_id as string);
      })());
    }
    if (filters.productIds.length > 0) {
      tasks.push((async () => {
        const { data, error } = await client
          .from('doctor_products')
          .select('doctor_id')
          .eq('organization_id', orgId)
          .in('product_id', filters.productIds);
        if (error) throw error;
        return (data ?? []).map((r) => r.doctor_id as string);
      })());
    }
    if (filters.campIds.length > 0) {
      tasks.push((async () => {
        const { data, error } = await client
          .from('doctor_camps')
          .select('doctor_id')
          .eq('organization_id', orgId)
          .in('camp_id', filters.campIds);
        if (error) throw error;
        return (data ?? []).map((r) => r.doctor_id as string);
      })());
    }
    if (filters.hospitalIds.length > 0) {
      tasks.push((async () => {
        const [primaryRes, joinRes] = await Promise.all([
          client
            .from('doctors')
            .select('id')
            .eq('organization_id', orgId)
            .in('primary_hospital_id', filters.hospitalIds),
          client
            .from('doctor_hospitals')
            .select('doctor_id')
            .eq('organization_id', orgId)
            .in('hospital_id', filters.hospitalIds),
        ]);
        if (primaryRes.error) throw primaryRes.error;
        if (joinRes.error) throw joinRes.error;
        const merged = new Set<string>([
          ...(primaryRes.data ?? []).map((r) => r.id as string),
          ...(joinRes.data ?? []).map((r) => r.doctor_id as string),
        ]);
        return Array.from(merged);
      })());
    }

    if (tasks.length === 0) return null;
    const sets = await Promise.all(tasks);
    return sets.reduce((acc, current) => {
      const currentSet = new Set(current);
      return acc.filter((id) => currentSet.has(id));
    });
  }

  private async fetchAllOrgRows<T>(
    table: string,
    selectCols: string,
    orgId: string,
    extra?: { archivedNull?: boolean; orderNameAsc?: boolean }
  ): Promise<T[]> {
    const client = await getSupabaseClientAsync();
    const PAGE = 1000;
    const all: T[] = [];
    for (let offset = 0; ; offset += PAGE) {
      let q = client.from(table).select(selectCols).eq('organization_id', orgId);
      if (extra?.archivedNull) q = q.is('archived_at', null);
      if (extra?.orderNameAsc) q = q.order('name', { ascending: true });
      const { data, error } = await q.range(offset, offset + PAGE - 1);
      if (error) throw error;
      const batch = (data ?? []) as T[];
      all.push(...batch);
      if (batch.length < PAGE) break;
    }
    return all;
  }

  async listDoctors(orgId: string, filters: DoctorFilters): Promise<PaginatedResult<DoctorListItem>> {
    const client = await getSupabaseClientAsync();

    // Fast directory mode: fetch all org doctors + joins in ONE parallel burst
    // with zero .in('doctor_id', ...) URI bloat and zero visits scan.
    const isDirectoryMode =
      filters.page === 1 &&
      filters.pageSize >= 500 &&
      !filters.search.trim() &&
      filters.specialties.length === 0 &&
      filters.areas.length === 0 &&
      filters.hospitalIds.length === 0 &&
      filters.pharmacyIds.length === 0 &&
      filters.productIds.length === 0 &&
      filters.campIds.length === 0 &&
      filters.status === 'all';

    if (isDirectoryMode) {
      const [doctors, hospitals, pharmJoins, prodJoins, campJoins, hospJoins] = await Promise.all([
        this.fetchAllOrgRows<Doctor>('doctors', '*', orgId, { archivedNull: true, orderNameAsc: true }),
        this.fetchAllOrgRows<{ id: string; name: string }>('hospitals', 'id, name', orgId),
        this.fetchAllOrgRows<{ doctor_id: string; pharmacy_id: string; pharmacies: { name?: string } | null }>(
          'doctor_pharmacies',
          'doctor_id, pharmacy_id, pharmacies(name)',
          orgId
        ),
        this.fetchAllOrgRows<{ doctor_id: string; product_id: string; products: { name?: string } | null }>(
          'doctor_products',
          'doctor_id, product_id, products(name)',
          orgId
        ),
        this.fetchAllOrgRows<{ doctor_id: string; camp_id: string }>(
          'doctor_camps',
          'doctor_id, camp_id',
          orgId
        ),
        this.fetchAllOrgRows<{ doctor_id: string; hospital_id: string }>(
          'doctor_hospitals',
          'doctor_id, hospital_id',
          orgId
        ),
      ]);

      const hospMap = new Map<string, string>();
      for (const h of hospitals) hospMap.set(h.id, h.name);

      const pharmIds = new Map<string, string[]>();
      const pharmNames = new Map<string, string[]>();
      for (const row of pharmJoins) {
        const ids = pharmIds.get(row.doctor_id) ?? [];
        if (!ids.includes(row.pharmacy_id)) ids.push(row.pharmacy_id);
        pharmIds.set(row.doctor_id, ids);
        const name = row.pharmacies?.name;
        if (name) {
          const names = pharmNames.get(row.doctor_id) ?? [];
          if (!names.includes(name)) names.push(name);
          pharmNames.set(row.doctor_id, names);
        }
      }

      const prodIds = new Map<string, string[]>();
      const prodNames = new Map<string, string[]>();
      for (const row of prodJoins) {
        const ids = prodIds.get(row.doctor_id) ?? [];
        if (!ids.includes(row.product_id)) ids.push(row.product_id);
        prodIds.set(row.doctor_id, ids);
        const name = row.products?.name;
        if (name) {
          const names = prodNames.get(row.doctor_id) ?? [];
          if (!names.includes(name)) names.push(name);
          prodNames.set(row.doctor_id, names);
        }
      }

      const campIds = new Map<string, string[]>();
      for (const row of campJoins) {
        const ids = campIds.get(row.doctor_id) ?? [];
        if (!ids.includes(row.camp_id)) ids.push(row.camp_id);
        campIds.set(row.doctor_id, ids);
      }

      const hospIds = new Map<string, string[]>();
      const hospFallbackName = new Map<string, string>();
      for (const row of hospJoins) {
        const ids = hospIds.get(row.doctor_id) ?? [];
        if (!ids.includes(row.hospital_id)) ids.push(row.hospital_id);
        hospIds.set(row.doctor_id, ids);
        if (!hospFallbackName.has(row.doctor_id)) {
          const name = hospMap.get(row.hospital_id);
          if (name) hospFallbackName.set(row.doctor_id, name);
        }
      }

      // Non-blocking background IndexedDB cache write
      void getOfflineDb()
        .then((db) => {
          const tx = db.transaction('doctors', 'readwrite');
          for (const d of doctors) void tx.store.put(d);
          return tx.done;
        })
        .catch(() => undefined);

      const items: DoctorListItem[] = doctors.map((d) => {
        const pIds = pharmIds.get(d.id) ?? [];
        const prIds = prodIds.get(d.id) ?? [];
        const cIds = campIds.get(d.id) ?? [];
        const hIds = hospIds.get(d.id) ?? (d.primary_hospital_id ? [d.primary_hospital_id] : []);
        return {
          ...d,
          primary_hospital_name:
            (d.primary_hospital_id ? hospMap.get(d.primary_hospital_id) ?? null : null) ??
            hospFallbackName.get(d.id) ??
            null,
          linked_pharmacy_count: pIds.length,
          linked_pharmacy_names: pharmNames.get(d.id) ?? [],
          linked_product_count: prIds.length,
          linked_product_names: prodNames.get(d.id) ?? [],
          linked_camp_count: cIds.length,
          linked_hospital_count: hIds.length,
          linked_hospital_ids: hIds,
          linked_pharmacy_ids: pIds,
          linked_product_ids: prIds,
          linked_camp_ids: cIds,
          last_visit_at: null,
        };
      });

      return {
        items,
        total: items.length,
        page: 1,
        pageSize: filters.pageSize,
        hasMore: false,
      };
    }

    const restrictedIds = await this.resolveMatchingDoctorIds(orgId, filters);
    if (restrictedIds !== null && restrictedIds.length === 0) {
      return { items: [], total: 0, page: filters.page, pageSize: filters.pageSize, hasMore: false };
    }

    let query = client
      .from('doctors')
      .select('*', { count: 'exact' })
      .eq('organization_id', orgId)
      .is('archived_at', null);

    if (restrictedIds !== null) {
      query = query.in('id', restrictedIds);
    }

    if (filters.status === 'active') query = query.eq('is_active', true);
    if (filters.status === 'inactive') query = query.eq('is_active', false);

    if (filters.specialties.length > 0) {
      query = query.in('specialty', filters.specialties);
    }

    if (filters.areas.length > 0) {
      const clauses = filters.areas
        .map((a) => escapePostgrestFilter(a))
        .filter(Boolean)
        .flatMap((a) => [`area.ilike.%${a}%`, `city.ilike.%${a}%`]);
      if (clauses.length > 0) {
        query = query.or(clauses.join(','));
      }
    }

    if (filters.search.trim()) {
      const term = escapePostgrestFilter(filters.search);
      if (term) {
        // Also search hospital names matching the query
        const { data: matchedHospitals } = await client
          .from('hospitals')
          .select('id')
          .eq('organization_id', orgId)
          .ilike('name', `%${term}%`)
          .limit(50);

        const orParts = [
          `name.ilike.%${term}%`,
          `specialty.ilike.%${term}%`,
          `phone.ilike.%${term}%`,
          `clinic_name.ilike.%${term}%`,
          `area.ilike.%${term}%`,
          `city.ilike.%${term}%`,
          `district.ilike.%${term}%`,
        ];
        if (matchedHospitals && matchedHospitals.length > 0) {
          const ids = matchedHospitals.map((h) => h.id as string).join(',');
          orParts.push(`primary_hospital_id.in.(${ids})`);
        }
        query = query.or(orParts.join(','));
      }
    }

    const from = (filters.page - 1) * filters.pageSize;
    const to = from + filters.pageSize - 1;
    let doctors: Doctor[];
    let count: number | null;

    if (filters.sort === 'rx_first') {
      const { data: rows, error, count: totalCount } = await query.order('name', { ascending: true });
      if (error) throw error;
      const allDocs = (rows ?? []) as Doctor[];
      allDocs.sort((a, b) => {
        const aRx = parseDoctorMeta(a.notes).prescriberStatus.toLowerCase() === 'rx' ? 0 : 1;
        const bRx = parseDoctorMeta(b.notes).prescriberStatus.toLowerCase() === 'rx' ? 0 : 1;
        if (aRx !== bRx) return aRx - bRx;
        return a.name.localeCompare(b.name);
      });
      doctors = allDocs.slice(from, from + filters.pageSize);
      count = totalCount ?? allDocs.length;
    } else {
      switch (filters.sort) {
        case 'name_asc':
          query = query.order('name', { ascending: true });
          break;
        case 'name_desc':
          query = query.order('name', { ascending: false });
          break;
        case 'created_desc':
          query = query.order('created_at', { ascending: false });
          break;
        default:
          query = query.order('updated_at', { ascending: false });
      }
      const { data: rows, error, count: totalCount } = await query.range(from, to);
      if (error) throw error;
      doctors = (rows ?? []) as Doctor[];
      count = totalCount;
    }
    const doctorIds = doctors.map((d) => d.id);
    if (doctorIds.length === 0) {
      return {
        items: [],
        total: count ?? 0,
        page: filters.page,
        pageSize: filters.pageSize,
        hasMore: false,
      };
    }

    const [hospRes, pharmJoinRes, prodJoinRes, campJoinRes, hospJoinRes, visitsRes] = await Promise.all([
      client.from('hospitals').select('id, name').eq('organization_id', orgId),
      client
        .from('doctor_pharmacies')
        .select('doctor_id, pharmacy_id, pharmacies(name)')
        .eq('organization_id', orgId)
        .in('doctor_id', doctorIds),
      client
        .from('doctor_products')
        .select('doctor_id, products(name)')
        .eq('organization_id', orgId)
        .in('doctor_id', doctorIds),
      client
        .from('doctor_camps')
        .select('doctor_id')
        .eq('organization_id', orgId)
        .in('doctor_id', doctorIds),
      client
        .from('doctor_hospitals')
        .select('doctor_id, hospital_id')
        .eq('organization_id', orgId)
        .in('doctor_id', doctorIds),
      client
        .from('visits')
        .select('doctor_id, visited_at')
        .eq('organization_id', orgId)
        .in('doctor_id', doctorIds)
        .order('visited_at', { ascending: false }),
    ]);

    const hospMap = new Map<string, string>();
    for (const h of hospRes.data ?? []) hospMap.set(h.id as string, h.name as string);

    const pharmCount = new Map<string, number>();
    const pharmNames = new Map<string, string[]>();
    for (const row of pharmJoinRes.data ?? []) {
      const did = row.doctor_id as string;
      pharmCount.set(did, (pharmCount.get(did) ?? 0) + 1);
      const p = row.pharmacies as unknown as { name?: string } | null;
      if (p?.name) {
        const list = pharmNames.get(did) ?? [];
        if (!list.includes(p.name)) list.push(p.name);
        pharmNames.set(did, list);
      }
    }

    const prodCount = new Map<string, number>();
    const prodNames = new Map<string, string[]>();
    for (const row of prodJoinRes.data ?? []) {
      const did = row.doctor_id as string;
      prodCount.set(did, (prodCount.get(did) ?? 0) + 1);
      const p = row.products as unknown as { name?: string } | null;
      if (p?.name) {
        const list = prodNames.get(did) ?? [];
        if (!list.includes(p.name)) list.push(p.name);
        prodNames.set(did, list);
      }
    }

    const campCount = new Map<string, number>();
    for (const row of campJoinRes.data ?? []) {
      const did = row.doctor_id as string;
      campCount.set(did, (campCount.get(did) ?? 0) + 1);
    }

    const hospCount = new Map<string, number>();
    const hospFallbackName = new Map<string, string>();
    for (const row of hospJoinRes.data ?? []) {
      const did = row.doctor_id as string;
      hospCount.set(did, (hospCount.get(did) ?? 0) + 1);
      if (!hospFallbackName.has(did)) {
        const name = hospMap.get(row.hospital_id as string);
        if (name) hospFallbackName.set(did, name);
      }
    }

    const lastVisit = new Map<string, string>();
    for (const row of visitsRes.data ?? []) {
      const did = row.doctor_id as string;
      if (!lastVisit.has(did)) lastVisit.set(did, row.visited_at as string);
    }

    // Non-blocking IndexedDB cache write
    void getOfflineDb()
      .then((db) => {
        const tx = db.transaction('doctors', 'readwrite');
        for (const d of doctors) void tx.store.put(d);
        return tx.done;
      })
      .catch(() => undefined);

    const items: DoctorListItem[] = doctors.map((d) => ({
      ...d,
      primary_hospital_name:
        (d.primary_hospital_id ? hospMap.get(d.primary_hospital_id) ?? null : null) ??
        hospFallbackName.get(d.id) ??
        null,
      linked_pharmacy_count: pharmCount.get(d.id) ?? 0,
      linked_pharmacy_names: pharmNames.get(d.id) ?? [],
      linked_product_count: prodCount.get(d.id) ?? 0,
      linked_product_names: prodNames.get(d.id) ?? [],
      linked_camp_count: campCount.get(d.id) ?? 0,
      linked_hospital_count: hospCount.get(d.id) ?? (d.primary_hospital_id ? 1 : 0),
      last_visit_at: lastVisit.get(d.id) ?? null,
    }));

    const total = count ?? 0;
    return {
      items,
      total,
      page: filters.page,
      pageSize: filters.pageSize,
      hasMore: from + items.length < total,
    };
  }

  async listAllDoctorsSlim(orgId: string) {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('doctors')
      .select('id, name, specialty, city, area, phone, registration_number, clinic_name, is_active, notes')
      .eq('organization_id', orgId)
      .is('archived_at', null)
      .order('name', { ascending: true });
    if (error) throw error;
    return (data ?? []) as Pick<
      Doctor,
      'id' | 'name' | 'specialty' | 'city' | 'area' | 'phone' | 'registration_number' | 'clinic_name' | 'is_active' | 'notes'
    >[];
  }

  async getDoctorDetail(orgId: string, doctorId: string): Promise<DoctorDetail | null> {
    const client = await getSupabaseClientAsync();
    // Run ALL 6 queries in a single parallel round trip instead of a sequential waterfall
    const [docRes, hospRes, pharmRes, prodRes, campRes, visitRes] = await Promise.all([
      client
        .from('doctors')
        .select('*')
        .eq('organization_id', orgId)
        .eq('id', doctorId)
        .maybeSingle(),
      client
        .from('doctor_hospitals')
        .select('hospitals(*)')
        .eq('organization_id', orgId)
        .eq('doctor_id', doctorId),
      client
        .from('doctor_pharmacies')
        .select('pharmacies(*)')
        .eq('organization_id', orgId)
        .eq('doctor_id', doctorId),
      client
        .from('doctor_products')
        .select('products(*)')
        .eq('organization_id', orgId)
        .eq('doctor_id', doctorId),
      client
        .from('doctor_camps')
        .select('camps(*)')
        .eq('organization_id', orgId)
        .eq('doctor_id', doctorId),
      client
        .from('visits')
        .select('*, visit_products(product_id, products(name))')
        .eq('organization_id', orgId)
        .eq('doctor_id', doctorId)
        .order('visited_at', { ascending: false }),
    ]);

    if (docRes.error) throw docRes.error;
    const doc = docRes.data;
    if (!doc) return null;

    const hospitals = ((hospRes.data ?? []) as unknown as { hospitals: Hospital | null }[])
      .map((r) => r.hospitals)
      .filter((h): h is Hospital => Boolean(h && !h.archived_at));

    let primaryHospital: Hospital | null = null;
    if (doc.primary_hospital_id) {
      primaryHospital = hospitals.find((h) => h.id === doc.primary_hospital_id) ?? null;
      if (!primaryHospital) {
        const { data: ph } = await client
          .from('hospitals')
          .select('*')
          .eq('id', doc.primary_hospital_id)
          .maybeSingle();
        if (ph) primaryHospital = ph as Hospital;
      }
    }

    const pharmacies = ((pharmRes.data ?? []) as unknown as { pharmacies: Pharmacy | null }[])
      .map((r) => r.pharmacies)
      .filter((p): p is Pharmacy => Boolean(p && !p.archived_at));

    const products = ((prodRes.data ?? []) as unknown as { products: Product | null }[])
      .map((r) => r.products)
      .filter((p): p is Product => Boolean(p && !p.archived_at));

    const camps = ((campRes.data ?? []) as unknown as { camps: Camp | null }[])
      .map((r) => r.camps)
      .filter((c): c is Camp => Boolean(c && !c.archived_at));

    const visits: VisitItem[] = (visitRes.data ?? []).map((v) => {
      const vp = (v.visit_products ?? []) as unknown as {
        product_id: string;
        products?: { name?: string } | null;
      }[];
      return {
        id: v.id as string,
        organization_id: v.organization_id as string,
        doctor_id: v.doctor_id as string,
        visited_at: v.visited_at as string,
        notes: (v.notes as string) ?? '',
        follow_up_date: (v.follow_up_date as string | null) ?? null,
        follow_up_status: v.follow_up_status as VisitItem['follow_up_status'],
        product_ids: vp.map((item) => item.product_id),
        product_names: vp.map((item) => item.products?.name).filter((n): n is string => Boolean(n)),
        created_at: v.created_at as string,
        updated_at: v.updated_at as string,
      };
    });

    return {
      ...(doc as Doctor),
      primary_hospital: primaryHospital,
      hospitals,
      pharmacies,
      products,
      camps,
      visits,
    };
  }

  private async syncDoctorJoins(orgId: string, doctorId: string, input: DoctorInput) {
    const client = await getSupabaseClientAsync();
    const ops: Promise<unknown>[] = [];

    if (input.pharmacy_ids !== undefined) {
      const uniquePharmacyIds = Array.from(new Set(input.pharmacy_ids));
      ops.push(
        (async () => {
          await client.from('doctor_pharmacies').delete().eq('doctor_id', doctorId).eq('organization_id', orgId);
          if (uniquePharmacyIds.length > 0) {
            const { error } = await client.from('doctor_pharmacies').insert(
              uniquePharmacyIds.map((pharmacy_id) => ({
                organization_id: orgId,
                doctor_id: doctorId,
                pharmacy_id,
              }))
            );
            if (error) throw error;
          }
        })()
      );
    }

    if (input.hospital_ids !== undefined || input.primary_hospital_id !== undefined) {
      const mergedHospitalIds = Array.from(
        new Set([
          ...(input.hospital_ids ?? []),
          ...(input.primary_hospital_id ? [input.primary_hospital_id] : []),
        ])
      );
      ops.push(
        (async () => {
          await client.from('doctor_hospitals').delete().eq('doctor_id', doctorId).eq('organization_id', orgId);
          if (mergedHospitalIds.length > 0) {
            const { error } = await client.from('doctor_hospitals').insert(
              mergedHospitalIds.map((hospital_id) => ({
                organization_id: orgId,
                doctor_id: doctorId,
                hospital_id,
                is_primary: hospital_id === input.primary_hospital_id,
              }))
            );
            if (error) throw error;
          }
        })()
      );
    }

    if (input.product_ids !== undefined) {
      const uniqueProductIds = Array.from(new Set(input.product_ids));
      ops.push(
        (async () => {
          await client.from('doctor_products').delete().eq('doctor_id', doctorId).eq('organization_id', orgId);
          if (uniqueProductIds.length > 0) {
            const { error } = await client.from('doctor_products').insert(
              uniqueProductIds.map((product_id) => ({
                organization_id: orgId,
                doctor_id: doctorId,
                product_id,
              }))
            );
            if (error) throw error;
          }
        })()
      );
    }

    if (input.camp_ids !== undefined) {
      const uniqueCampIds = Array.from(new Set(input.camp_ids));
      ops.push(
        (async () => {
          await client.from('doctor_camps').delete().eq('doctor_id', doctorId).eq('organization_id', orgId);
          if (uniqueCampIds.length > 0) {
            const { error } = await client.from('doctor_camps').insert(
              uniqueCampIds.map((camp_id) => ({
                organization_id: orgId,
                doctor_id: doctorId,
                camp_id,
              }))
            );
            if (error) throw error;
          }
        })()
      );
    }

    await Promise.all(ops);
  }

  async createDoctor(orgId: string, input: DoctorInput): Promise<Doctor> {
    const mutationId = input.client_mutation_id ?? createUuid();
    try {
      const client = await getSupabaseClientAsync();
      const { data, error } = await client
        .from('doctors')
        .upsert(
          {
            organization_id: orgId,
            name: input.name,
            specialty: input.specialty ?? null,
            qualification: input.qualification ?? null,
            registration_number: input.registration_number ?? null,
            phone: input.phone ?? null,
            alternate_phone: input.alternate_phone ?? null,
            email: input.email ?? null,
            clinic_name: input.clinic_name ?? null,
            primary_hospital_id: input.primary_hospital_id ?? null,
            address: input.address ?? null,
            area: input.area ?? null,
            city: input.city ?? null,
            district: input.district ?? null,
            state: input.state ?? null,
            pin_code: input.pin_code ?? null,
            notes: sanitizeDoctorNotesForProducts(
              input.notes ?? null,
              (input.product_ids ?? []).length
            ),
            is_active: input.is_active,
            client_mutation_id: mutationId,
          },
          { onConflict: 'client_mutation_id' }
        )
        .select('*')
        .single();
      if (error) throw error;
      const doctor = data as Doctor;
      await this.syncDoctorJoins(orgId, doctor.id, input);
      return doctor;
    } catch (err) {
      if (isNetworkFailure(err)) {
        await enqueueSyncMutation({
          id: mutationId,
          entity: 'doctor',
          action: 'create',
          payload: { ...input, client_mutation_id: mutationId },
          organizationId: orgId,
        });
        throw new Error('Offline: doctor saved to sync queue and will upload once connected.');
      }
      throw err;
    }
  }

  async updateDoctor(orgId: string, doctorId: string, input: DoctorInput): Promise<Doctor> {
    try {
      const client = await getSupabaseClientAsync();
      let nextNotes = input.notes ?? null;
      if (input.product_ids !== undefined) {
        nextNotes = sanitizeDoctorNotesForProducts(nextNotes, new Set(input.product_ids).size);
      }
      const { data, error } = await client
        .from('doctors')
        .update({
          name: input.name,
          specialty: input.specialty ?? null,
          qualification: input.qualification ?? null,
          registration_number: input.registration_number ?? null,
          phone: input.phone ?? null,
          alternate_phone: input.alternate_phone ?? null,
          email: input.email ?? null,
          clinic_name: input.clinic_name ?? null,
          primary_hospital_id: input.primary_hospital_id ?? null,
          address: input.address ?? null,
          area: input.area ?? null,
          city: input.city ?? null,
          district: input.district ?? null,
          state: input.state ?? null,
          pin_code: input.pin_code ?? null,
          notes: nextNotes,
          is_active: input.is_active,
        })
        .eq('organization_id', orgId)
        .eq('id', doctorId)
        .select('*')
        .single();
      if (error) throw error;
      const doctor = data as Doctor;
      await this.syncDoctorJoins(orgId, doctor.id, input);
      return doctor;
    } catch (err) {
      if (isNetworkFailure(err)) {
        await enqueueSyncMutation({
          id: createUuid(),
          entity: 'doctor',
          action: 'update',
          recordId: doctorId,
          payload: input,
          organizationId: orgId,
        });
        throw new Error('Offline: update queued and will sync when back online.');
      }
      throw err;
    }
  }

  async deleteDoctor(orgId: string, doctorId: string): Promise<void> {
    const client = await getSupabaseClientAsync();
    const { error } = await client
      .from('doctors')
      .delete()
      .eq('organization_id', orgId)
      .eq('id', doctorId);
    if (error) throw error;
  }

  // ---- Pharmacies ----
  async listPharmacies(orgId: string, search?: string): Promise<Pharmacy[]> {
    const client = await getSupabaseClientAsync();
    let query = client
      .from('pharmacies')
      .select('*, doctor_pharmacies(count)')
      .eq('organization_id', orgId)
      .is('archived_at', null)
      .order('name', { ascending: true });

    if (search?.trim()) {
      const term = escapePostgrestFilter(search);
      if (term) {
        query = query.or(`name.ilike.%${term}%,area.ilike.%${term}%,city.ilike.%${term}%,phone.ilike.%${term}%`);
      }
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => {
      const rel = row.doctor_pharmacies as unknown as { count: number }[] | undefined;
      return {
        ...(row as Pharmacy),
        doctor_count: rel?.[0]?.count ?? 0,
      };
    });
  }

  async getPharmacyDoctors(orgId: string, pharmacyId: string): Promise<Doctor[]> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('doctor_pharmacies')
      .select('doctors(*)')
      .eq('organization_id', orgId)
      .eq('pharmacy_id', pharmacyId);
    if (error) throw error;
    return ((data ?? []) as unknown as { doctors: Doctor | null }[])
      .map((r) => r.doctors)
      .filter((d): d is Doctor => Boolean(d && !d.archived_at));
  }

  async createPharmacy(orgId: string, input: PharmacyInput): Promise<Pharmacy> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('pharmacies')
      .insert({
        organization_id: orgId,
        name: input.name,
        contact_person: input.contact_person ?? null,
        phone: input.phone ?? null,
        alternate_phone: input.alternate_phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        area: input.area ?? null,
        city: input.city ?? null,
        district: input.district ?? null,
        state: input.state ?? null,
        pin_code: input.pin_code ?? null,
        notes: input.notes ?? null,
        is_active: input.is_active,
        client_mutation_id: input.client_mutation_id ?? createUuid(),
      })
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids?.length) {
      await client.from('doctor_pharmacies').insert(
        input.doctor_ids.map((doctor_id) => ({
          organization_id: orgId,
          doctor_id,
          pharmacy_id: data.id,
        }))
      );
    }
    return { ...(data as Pharmacy), doctor_count: input.doctor_ids?.length ?? 0 };
  }

  async updatePharmacy(orgId: string, pharmacyId: string, input: PharmacyInput): Promise<Pharmacy> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('pharmacies')
      .update({
        name: input.name,
        contact_person: input.contact_person ?? null,
        phone: input.phone ?? null,
        alternate_phone: input.alternate_phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        area: input.area ?? null,
        city: input.city ?? null,
        district: input.district ?? null,
        state: input.state ?? null,
        pin_code: input.pin_code ?? null,
        notes: input.notes ?? null,
        is_active: input.is_active,
      })
      .eq('organization_id', orgId)
      .eq('id', pharmacyId)
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids !== undefined) {
      await client.from('doctor_pharmacies').delete().eq('organization_id', orgId).eq('pharmacy_id', pharmacyId);
      if (input.doctor_ids.length > 0) {
        await client.from('doctor_pharmacies').insert(
          input.doctor_ids.map((doctor_id) => ({
            organization_id: orgId,
            doctor_id,
            pharmacy_id: pharmacyId,
          }))
        );
      }
    }
    return data as Pharmacy;
  }

  async deletePharmacy(orgId: string, pharmacyId: string): Promise<void> {
    const client = await getSupabaseClientAsync();
    const { error } = await client
      .from('pharmacies')
      .update({ archived_at: new Date().toISOString(), is_active: false })
      .eq('organization_id', orgId)
      .eq('id', pharmacyId);
    if (error) throw error;
  }

  // ---- Hospitals ----
  async listHospitals(orgId: string, search?: string): Promise<Hospital[]> {
    const client = await getSupabaseClientAsync();
    let query = client
      .from('hospitals')
      .select('*, doctor_hospitals(count)')
      .eq('organization_id', orgId)
      .is('archived_at', null)
      .order('name', { ascending: true });

    if (search?.trim()) {
      const term = escapePostgrestFilter(search);
      if (term) {
        query = query.or(`name.ilike.%${term}%,area.ilike.%${term}%,city.ilike.%${term}%,phone.ilike.%${term}%`);
      }
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => {
      const rel = row.doctor_hospitals as unknown as { count: number }[] | undefined;
      return { ...(row as Hospital), doctor_count: rel?.[0]?.count ?? 0 };
    });
  }

  async getHospitalDoctors(orgId: string, hospitalId: string): Promise<Doctor[]> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('doctor_hospitals')
      .select('doctors(*)')
      .eq('organization_id', orgId)
      .eq('hospital_id', hospitalId);
    if (error) throw error;
    return ((data ?? []) as unknown as { doctors: Doctor | null }[])
      .map((r) => r.doctors)
      .filter((d): d is Doctor => Boolean(d && !d.archived_at));
  }

  async createHospital(orgId: string, input: HospitalInput): Promise<Hospital> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('hospitals')
      .insert({
        organization_id: orgId,
        name: input.name,
        phone: input.phone ?? null,
        alternate_phone: input.alternate_phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        area: input.area ?? null,
        city: input.city ?? null,
        district: input.district ?? null,
        state: input.state ?? null,
        pin_code: input.pin_code ?? null,
        notes: input.notes ?? null,
        is_active: input.is_active,
        client_mutation_id: input.client_mutation_id ?? createUuid(),
      })
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids?.length) {
      await client.from('doctor_hospitals').insert(
        input.doctor_ids.map((doctor_id) => ({
          organization_id: orgId,
          doctor_id,
          hospital_id: data.id,
        }))
      );
    }
    return { ...(data as Hospital), doctor_count: input.doctor_ids?.length ?? 0 };
  }

  async updateHospital(orgId: string, hospitalId: string, input: HospitalInput): Promise<Hospital> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('hospitals')
      .update({
        name: input.name,
        phone: input.phone ?? null,
        alternate_phone: input.alternate_phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        area: input.area ?? null,
        city: input.city ?? null,
        district: input.district ?? null,
        state: input.state ?? null,
        pin_code: input.pin_code ?? null,
        notes: input.notes ?? null,
        is_active: input.is_active,
      })
      .eq('organization_id', orgId)
      .eq('id', hospitalId)
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids !== undefined) {
      await client.from('doctor_hospitals').delete().eq('organization_id', orgId).eq('hospital_id', hospitalId);
      if (input.doctor_ids.length > 0) {
        await client.from('doctor_hospitals').insert(
          input.doctor_ids.map((doctor_id) => ({
            organization_id: orgId,
            doctor_id,
            hospital_id: hospitalId,
          }))
        );
      }
    }
    return data as Hospital;
  }

  async deleteHospital(orgId: string, hospitalId: string): Promise<void> {
    const client = await getSupabaseClientAsync();
    const { error } = await client
      .from('hospitals')
      .update({ archived_at: new Date().toISOString(), is_active: false })
      .eq('organization_id', orgId)
      .eq('id', hospitalId);
    if (error) throw error;
  }

  // ---- Products ----
  async listProducts(orgId: string, search?: string, includeArchived = true): Promise<Product[]> {
    const client = await getSupabaseClientAsync();
    let query = client
      .from('products')
      .select('*, doctor_products(count)')
      .eq('organization_id', orgId)
      .order('name', { ascending: true });

    if (!includeArchived) query = query.is('archived_at', null);
    if (search?.trim()) {
      const term = escapePostgrestFilter(search);
      if (term) {
        query = query.or(`name.ilike.%${term}%,brand_name.ilike.%${term}%,category.ilike.%${term}%,description.ilike.%${term}%`);
      }
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => {
      const rel = row.doctor_products as unknown as { count: number }[] | undefined;
      return { ...(row as Product), doctor_count: rel?.[0]?.count ?? 0 };
    });
  }

  async getProductDoctors(orgId: string, productId: string): Promise<Doctor[]> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('doctor_products')
      .select('doctors(*)')
      .eq('organization_id', orgId)
      .eq('product_id', productId);
    if (error) throw error;
    return ((data ?? []) as unknown as { doctors: Doctor | null }[])
      .map((r) => r.doctors)
      .filter((d): d is Doctor => Boolean(d && !d.archived_at));
  }

  async createProduct(orgId: string, input: ProductInput): Promise<Product> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('products')
      .insert({
        organization_id: orgId,
        name: input.name,
        brand_name: input.brand_name ?? null,
        category: input.category ?? null,
        description: input.description ?? null,
        is_active: input.is_active,
        client_mutation_id: input.client_mutation_id ?? createUuid(),
      })
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids?.length) {
      await client.from('doctor_products').insert(
        input.doctor_ids.map((doctor_id) => ({
          organization_id: orgId,
          doctor_id,
          product_id: data.id,
        }))
      );
    }
    return { ...(data as Product), doctor_count: input.doctor_ids?.length ?? 0 };
  }

  private async stripRxIfNoActiveProducts(orgId: string, doctorIds: string[]): Promise<void> {
    const uniqueDocIds = Array.from(new Set(doctorIds.filter(Boolean)));
    if (uniqueDocIds.length === 0) return;

    const client = await getSupabaseClientAsync();
    const [{ data: activeJoins }, { data: docs }] = await Promise.all([
      client
        .from('doctor_products')
        .select('doctor_id, products!inner(id, archived_at)')
        .eq('organization_id', orgId)
        .in('doctor_id', uniqueDocIds)
        .is('products.archived_at', null),
      client
        .from('doctors')
        .select('id, notes')
        .eq('organization_id', orgId)
        .in('id', uniqueDocIds),
    ]);

    const docsWithActiveProduct = new Set(
      ((activeJoins ?? []) as Array<{ doctor_id: string }>).map((j) => j.doctor_id)
    );

    const updates = ((docs ?? []) as Array<{ id: string; notes: string | null }>)
      .filter((d) => !docsWithActiveProduct.has(d.id))
      .map((d) => ({
        id: d.id,
        prev: d.notes,
        next: sanitizeDoctorNotesForProducts(d.notes, 0),
      }))
      .filter((u) => u.next !== u.prev);

    await Promise.all(
      updates.map((u) =>
        client
          .from('doctors')
          .update({ notes: u.next })
          .eq('organization_id', orgId)
          .eq('id', u.id)
      )
    );
  }

  async updateProduct(orgId: string, productId: string, input: ProductInput): Promise<Product> {
    const client = await getSupabaseClientAsync();
    let affectedDoctorIds: string[] = [];
    if (input.doctor_ids !== undefined) {
      const { data: prevJoins } = await client
        .from('doctor_products')
        .select('doctor_id')
        .eq('organization_id', orgId)
        .eq('product_id', productId);
      affectedDoctorIds = ((prevJoins ?? []) as Array<{ doctor_id: string }>).map((j) => j.doctor_id);
    }

    const { data, error } = await client
      .from('products')
      .update({
        name: input.name,
        brand_name: input.brand_name ?? null,
        category: input.category ?? null,
        description: input.description ?? null,
        is_active: input.is_active,
      })
      .eq('organization_id', orgId)
      .eq('id', productId)
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids !== undefined) {
      await client.from('doctor_products').delete().eq('organization_id', orgId).eq('product_id', productId);
      if (input.doctor_ids.length > 0) {
        await client.from('doctor_products').insert(
          input.doctor_ids.map((doctor_id) => ({
            organization_id: orgId,
            doctor_id,
            product_id: productId,
          }))
        );
      }
      await this.stripRxIfNoActiveProducts(orgId, affectedDoctorIds);
    }
    return data as Product;
  }

  async archiveProduct(orgId: string, productId: string, archived: boolean): Promise<Product> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('products')
      .update({
        archived_at: archived ? new Date().toISOString() : null,
        is_active: !archived,
      })
      .eq('organization_id', orgId)
      .eq('id', productId)
      .select('*')
      .single();
    if (error) throw error;
    if (archived) {
      const { data: joins } = await client
        .from('doctor_products')
        .select('doctor_id')
        .eq('organization_id', orgId)
        .eq('product_id', productId);
      const affectedDoctorIds = ((joins ?? []) as Array<{ doctor_id: string }>).map((j) => j.doctor_id);
      await this.stripRxIfNoActiveProducts(orgId, affectedDoctorIds);
    }
    return data as Product;
  }

  async deleteProducts(orgId: string, productIds: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const client = await getSupabaseClientAsync();
    const affectedDoctorIds: string[] = [];
    const CHUNK_SIZE = 100;

    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const { data: joins } = await client
        .from('doctor_products')
        .select('doctor_id')
        .eq('organization_id', orgId)
        .in('product_id', chunk);
      for (const j of (joins ?? []) as Array<{ doctor_id: string }>) {
        affectedDoctorIds.push(j.doctor_id);
      }
    }

    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const { error } = await client
        .from('products')
        .delete()
        .eq('organization_id', orgId)
        .in('id', chunk);
      if (error) throw error;
    }

    await this.stripRxIfNoActiveProducts(orgId, affectedDoctorIds);
  }

  // ---- Camps ----
  async listCamps(orgId: string, search?: string, status?: string): Promise<Camp[]> {
    const client = await getSupabaseClientAsync();
    let query = client
      .from('camps')
      .select('*, doctor_camps(count)')
      .eq('organization_id', orgId)
      .is('archived_at', null)
      .order('camp_date', { ascending: false, nullsFirst: false });

    if (status && status !== 'all') query = query.eq('status', status);
    if (search?.trim()) {
      const term = escapePostgrestFilter(search);
      if (term) {
        query = query.or(`name.ilike.%${term}%,venue.ilike.%${term}%,city.ilike.%${term}%,area.ilike.%${term}%`);
      }
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => {
      const rel = row.doctor_camps as unknown as { count: number }[] | undefined;
      return { ...(row as Camp), doctor_count: rel?.[0]?.count ?? 0 };
    });
  }

  async getCampDoctors(orgId: string, campId: string): Promise<Doctor[]> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('doctor_camps')
      .select('doctors(*)')
      .eq('organization_id', orgId)
      .eq('camp_id', campId);
    if (error) throw error;
    return ((data ?? []) as unknown as { doctors: Doctor | null }[])
      .map((r) => r.doctors)
      .filter((d): d is Doctor => Boolean(d && !d.archived_at));
  }

  async createCamp(orgId: string, input: CampInput): Promise<Camp> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('camps')
      .insert({
        organization_id: orgId,
        name: input.name,
        camp_date: input.camp_date ?? null,
        venue: input.venue ?? null,
        area: input.area ?? null,
        city: input.city ?? null,
        description: input.description ?? null,
        status: input.status,
        client_mutation_id: input.client_mutation_id ?? createUuid(),
      })
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids?.length) {
      await client.from('doctor_camps').insert(
        input.doctor_ids.map((doctor_id) => ({
          organization_id: orgId,
          doctor_id,
          camp_id: data.id,
        }))
      );
    }
    return { ...(data as Camp), doctor_count: input.doctor_ids?.length ?? 0 };
  }

  async updateCamp(orgId: string, campId: string, input: CampInput): Promise<Camp> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('camps')
      .update({
        name: input.name,
        camp_date: input.camp_date ?? null,
        venue: input.venue ?? null,
        area: input.area ?? null,
        city: input.city ?? null,
        description: input.description ?? null,
        status: input.status,
      })
      .eq('organization_id', orgId)
      .eq('id', campId)
      .select('*')
      .single();
    if (error) throw error;
    if (input.doctor_ids !== undefined) {
      await client.from('doctor_camps').delete().eq('organization_id', orgId).eq('camp_id', campId);
      if (input.doctor_ids.length > 0) {
        await client.from('doctor_camps').insert(
          input.doctor_ids.map((doctor_id) => ({
            organization_id: orgId,
            doctor_id,
            camp_id: campId,
          }))
        );
      }
    }
    return data as Camp;
  }

  async deleteCamp(orgId: string, campId: string): Promise<void> {
    const client = await getSupabaseClientAsync();
    const { error } = await client
      .from('camps')
      .update({ archived_at: new Date().toISOString() })
      .eq('organization_id', orgId)
      .eq('id', campId);
    if (error) throw error;
  }

  // ---- Visits ----
  async listVisits(
    orgId: string,
    opts?: { search?: string; followUpStatus?: string; doctorId?: string }
  ): Promise<VisitItem[]> {
    const client = await getSupabaseClientAsync();
    let query = client
      .from('visits')
      .select('*, doctors(name, specialty), visit_products(product_id, products(name))')
      .eq('organization_id', orgId)
      .order('visited_at', { ascending: false })
      .limit(200);

    if (opts?.doctorId) query = query.eq('doctor_id', opts.doctorId);
    if (opts?.followUpStatus && opts.followUpStatus !== 'all') {
      query = query.eq('follow_up_status', opts.followUpStatus);
    }

    const { data, error } = await query;
    if (error) throw error;

    const searchTerm = opts?.search?.trim().toLowerCase() ?? '';
    return (data ?? [])
      .map((v) => {
        const doc = v.doctors as unknown as { name?: string; specialty?: string | null } | null;
        const vp = (v.visit_products ?? []) as unknown as {
          product_id: string;
          products?: { name?: string } | null;
        }[];
        return {
          id: v.id as string,
          organization_id: v.organization_id as string,
          doctor_id: v.doctor_id as string,
          doctor_name: doc?.name ?? 'Unknown Doctor',
          doctor_specialty: doc?.specialty ?? null,
          visited_at: v.visited_at as string,
          notes: (v.notes as string) ?? '',
          follow_up_date: (v.follow_up_date as string | null) ?? null,
          follow_up_status: v.follow_up_status as VisitItem['follow_up_status'],
          product_ids: vp.map((item) => item.product_id),
          product_names: vp.map((item) => item.products?.name).filter((n): n is string => Boolean(n)),
          created_at: v.created_at as string,
          updated_at: v.updated_at as string,
        } satisfies VisitItem;
      })
      .filter((v) => {
        if (!searchTerm) return true;
        return (
          v.doctor_name.toLowerCase().includes(searchTerm) ||
          v.notes.toLowerCase().includes(searchTerm) ||
          (v.product_names ?? []).some((n) => n.toLowerCase().includes(searchTerm))
        );
      });
  }

  async createVisit(orgId: string, input: VisitInput): Promise<VisitItem> {
    const mutationId = input.client_mutation_id ?? createUuid();
    try {
      const client = await getSupabaseClientAsync();
      const { data, error } = await client
        .from('visits')
        .upsert(
          {
            organization_id: orgId,
            doctor_id: input.doctor_id,
            visited_at: input.visited_at,
            notes: input.notes,
            follow_up_date: input.follow_up_date ?? null,
            follow_up_status: input.follow_up_status,
            client_mutation_id: mutationId,
          },
          { onConflict: 'client_mutation_id' }
        )
        .select('*, doctors(name, specialty)')
        .single();
      if (error) throw error;

      if (input.product_ids?.length) {
        await client.from('visit_products').insert(
          input.product_ids.map((product_id) => ({
            organization_id: orgId,
            visit_id: data.id,
            product_id,
          }))
        );
      }

      const doc = data.doctors as unknown as { name?: string; specialty?: string | null } | null;
      return {
        id: data.id as string,
        organization_id: orgId,
        doctor_id: data.doctor_id as string,
        doctor_name: doc?.name ?? '',
        doctor_specialty: doc?.specialty ?? null,
        visited_at: data.visited_at as string,
        notes: data.notes as string,
        follow_up_date: data.follow_up_date as string | null,
        follow_up_status: data.follow_up_status as VisitItem['follow_up_status'],
        product_ids: input.product_ids ?? [],
        created_at: data.created_at as string,
        updated_at: data.updated_at as string,
      };
    } catch (err) {
      if (isNetworkFailure(err)) {
        await enqueueSyncMutation({
          id: mutationId,
          entity: 'visit',
          action: 'create',
          payload: { ...input, client_mutation_id: mutationId },
          organizationId: orgId,
        });
        throw new Error('Offline: visit queued and will sync when internet returns.');
      }
      throw err;
    }
  }

  async updateVisitFollowUp(orgId: string, visitId: string, status: VisitItem['follow_up_status']): Promise<void> {
    const client = await getSupabaseClientAsync();
    const { error } = await client
      .from('visits')
      .update({ follow_up_status: status })
      .eq('organization_id', orgId)
      .eq('id', visitId);
    if (error) throw error;
  }

  async deleteVisit(orgId: string, visitId: string): Promise<void> {
    const client = await getSupabaseClientAsync();
    const { error } = await client.from('visits').delete().eq('organization_id', orgId).eq('id', visitId);
    if (error) throw error;
  }

  async recordImportBatch(
    orgId: string,
    batch: Omit<ImportBatchSummary, 'id' | 'created_at'>
  ): Promise<ImportBatchSummary> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('import_batches')
      .insert({
        organization_id: orgId,
        ...batch,
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as ImportBatchSummary;
  }

  async listImportBatches(orgId: string): Promise<ImportBatchSummary[]> {
    const client = await getSupabaseClientAsync();
    const { data, error } = await client
      .from('import_batches')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(25);
    if (error) throw error;
    return (data ?? []) as ImportBatchSummary[];
  }
}
