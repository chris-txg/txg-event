import { z } from 'zod';
import { validateCountryPhone } from '@/lib/utils/phoneValidation';
import { getTodayDateString } from '@/lib/utils/formValidation';

const SENDER_NAME_REGEX = /^[A-Za-z][A-Za-z\s.'-]*$/;

export const vendorInquirySchema = z.object({
  project_id: z.string().optional().nullable(),
  sender_name: z
    .string()
    .trim()
    .min(1, 'Your name is required')
    .max(150, 'Name must be at most 150 characters')
    .regex(SENDER_NAME_REGEX, 'Name must contain only letters and valid punctuation'),
  sender_email: z
    .string()
    .trim()
    .min(1, 'Email address is required')
    .email('Please enter a valid email address'),
  sender_phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required')
    .superRefine((val, ctx) => {
      const res = validateCountryPhone(val);
      if (!res.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: res.message || 'Please enter a valid phone number',
        });
      }
    }),
  event_date: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || val >= getTodayDateString(), {
      message: 'Event date cannot be in the past',
    }),
  estimated_guests: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        const n = Number(val);
        return Number.isInteger(n) && n > 0;
      },
      { message: 'Estimated guests must be a whole number greater than 0' }
    ),
  estimated_budget: z
    .string()
    .trim()
    .max(100, 'Budget must be at most 100 characters')
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        const digits = val.replace(/[^0-9.]/g, '');
        if (!digits) return false;
        const num = Number(digits);
        return !isNaN(num) && num > 0;
      },
      { message: 'Enter a valid budget greater than 0 (e.g. INR 1,50,000)' }
    ),
  message: z
    .string()
    .trim()
    .min(10, 'Message must be at least 10 characters')
    .max(2000, 'Message must be at most 2000 characters'),
});
