export function getInitials(name: string): string {
  const cleaned = name
    .replace(/^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?)\s+/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatPhoneHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const normalized = phone.replace(/[^\d+]/g, '');
  if (normalized.length < 5) return null;
  return `tel:${normalized}`;
}

export function formatMapHref(parts: {
  clinic_name?: string | null;
  address?: string | null;
  area?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pin_code?: string | null;
}): string | null {
  const segments = [
    parts.clinic_name,
    parts.address,
    parts.area,
    parts.city,
    parts.district,
    parts.state,
    parts.pin_code,
  ]
    .map((s) => s?.trim())
    .filter((s): s is string => Boolean(s));

  if (segments.length === 0) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(segments.join(', '))}`;
}

export function joinLocation(
  area?: string | null,
  city?: string | null,
  district?: string | null
): string {
  const parts = [area, city || district].map((s) => s?.trim()).filter(Boolean);
  return Array.from(new Set(parts)).join(', ');
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function normalizeText(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePhoneDigits(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export function stripDoctorTitle(name: string): string {
  return name.replace(/^(dr\.?|doctor|prof\.?)\s+/i, '').trim();
}
