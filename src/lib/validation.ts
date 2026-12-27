import { z } from 'zod';

const optionalText = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null));

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
    message: 'Enter a valid email address',
  })
  .transform((val) => (val && val.length > 0 ? val : null));

export const doctorSchema = z.object({
  name: z.string().trim().min(2, 'Doctor name is required (at least 2 characters)'),
  specialty: optionalText,
  qualification: optionalText,
  registration_number: optionalText,
  phone: optionalText,
  alternate_phone: optionalText,
  email: optionalEmail,
  clinic_name: optionalText,
  primary_hospital_id: optionalText,
  area: optionalText,
  city: optionalText,
  district: optionalText,
  state: optionalText,
  pin_code: optionalText,
  notes: optionalText,
  is_active: z.boolean().default(true),
  pharmacy_ids: z.array(z.string()).default([]),
  hospital_ids: z.array(z.string()).default([]),
  product_ids: z.array(z.string()).default([]),
  camp_ids: z.array(z.string()).default([]),
});

export type DoctorFormValues = z.input<typeof doctorSchema>;

export const pharmacySchema = z.object({
  name: z.string().trim().min(2, 'Pharmacy name is required'),
  contact_person: optionalText,
  phone: optionalText,
  alternate_phone: optionalText,
  email: optionalEmail,
  area: optionalText,
  city: optionalText,
  district: optionalText,
  state: optionalText,
  pin_code: optionalText,
  notes: optionalText,
  is_active: z.boolean().default(true),
  doctor_ids: z.array(z.string()).default([]),
});

export type PharmacyFormValues = z.input<typeof pharmacySchema>;

export const hospitalSchema = z.object({
  name: z.string().trim().min(2, 'Hospital name is required'),
  phone: optionalText,
  alternate_phone: optionalText,
  email: optionalEmail,
  area: optionalText,
  city: optionalText,
  district: optionalText,
  state: optionalText,
  pin_code: optionalText,
  notes: optionalText,
  is_active: z.boolean().default(true),
  doctor_ids: z.array(z.string()).default([]),
});

export type HospitalFormValues = z.input<typeof hospitalSchema>;

const optionalPrice = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine(
    (val) => {
      if (!val) return true;
      const cleaned = val.replace(/[₹,\s]/g, '');
      if (!cleaned) return true;
      const num = Number(cleaned);
      return Number.isFinite(num) && num >= 0;
    },
    { message: 'Enter a valid non-negative amount' }
  )
  .transform((val) => {
    const cleaned = val?.replace(/[₹,\s]/g, '').trim() ?? '';
    return cleaned.length > 0 ? cleaned : null;
  });

const optionalQty = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine(
    (val) => {
      if (!val) return true;
      const num = Number(val);
      return Number.isFinite(num) && num >= 0;
    },
    { message: 'Enter a valid qty' }
  )
  .transform((val) => {
    const cleaned = val?.trim() ?? '';
    return cleaned.length > 0 ? cleaned : null;
  });

export const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Product name is required'),
    brand_name: optionalText,
    category: optionalText,
    mrp: optionalPrice,
    ptr: optionalPrice,
    pts: optionalPrice,
    scheme_paid: optionalQty,
    scheme_offer: optionalQty,
    pack_qty: optionalText,
    pack_unit: optionalText,
    dosage_form: optionalText,
    gst: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((val) => {
        const cleaned = (val ?? '').replace(/%+$/g, '').trim();
        return cleaned;
      })
      .refine(
        (val) => {
          if (!val) return true;
          if (!/^\d+(?:\.\d{1,2})?$/.test(val)) return false;
          const n = Number(val);
          return Number.isFinite(n) && n >= 0 && n <= 100;
        },
        { message: 'Enter a valid GST % (0–100)' }
      )
      .transform((val) => (!val ? '5%' : `${val}%`)),
    hsn_code: optionalText,
    specialties: z.array(z.string()).default([]),
    description: optionalText,
    is_active: z.boolean().default(true),
    doctor_ids: z.array(z.string()).default([]),
  })
  .superRefine((data, ctx) => {
    const hasPaid = Boolean(data.scheme_paid);
    const hasOffer = Boolean(data.scheme_offer);
    if (hasPaid && !hasOffer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheme_offer'],
        message: 'Enter offer qty',
      });
    } else if (!hasPaid && hasOffer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheme_paid'],
        message: 'Enter paid qty',
      });
    }
  });

export type ProductFormValues = z.input<typeof productSchema>;

export const campSchema = z.object({
  name: z.string().trim().min(2, 'Camp name is required'),
  camp_date: optionalText,
  venue: optionalText,
  area: optionalText,
  city: optionalText,
  description: optionalText,
  status: z.enum(['planned', 'ongoing', 'completed', 'cancelled']).default('planned'),
  doctor_ids: z.array(z.string()).default([]),
});

export type CampFormValues = z.input<typeof campSchema>;

export const visitSchema = z.object({
  doctor_id: z.string().min(1, 'Please select a doctor'),
  visited_at: z.string().min(1, 'Visit date and time is required'),
  notes: z.string().trim().min(1, 'Add a brief visit note'),
  follow_up_date: optionalText,
  follow_up_status: z.enum(['none', 'pending', 'completed', 'missed']).default('none'),
  product_ids: z.array(z.string()).default([]),
});

export type VisitFormValues = z.input<typeof visitSchema>;
