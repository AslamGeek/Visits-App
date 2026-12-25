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
  address: optionalText,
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
  address: optionalText,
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
  address: optionalText,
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

export const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required'),
  brand_name: optionalText,
  category: optionalText,
  description: optionalText,
  is_active: z.boolean().default(true),
  doctor_ids: z.array(z.string()).default([]),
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
