import { z } from 'zod';
import { validateCountryPhone } from '@/lib/utils/phoneValidation';

const baseUserFields = {
  email: z
    .string()
    .trim()
    .min(1, 'Email address is required')
    .email('Please enter a valid email address')
    .toLowerCase(),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(150, 'Username must be at most 150 characters')
    .regex(/^[\w.@+-]+$/, 'Letters, digits and @/./+/-/_ only'),
  first_name: z
    .string()
    .trim()
    .min(1, 'First name is required')
    .max(150)
    .regex(/^[A-Za-z]+$/, 'First name must contain only alphabets'),
  last_name: z
    .string()
    .trim()
    .min(1, 'Last name is required')
    .max(150)
    .regex(/^[A-Za-z]+$/, 'Last name must contain only alphabets'),
  phone: z
    .string()
    .trim()
    .optional()
    .superRefine((val, ctx) => {
      if (!val) return;
      const result = validateCountryPhone(val);
      if (!result.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: result.message || 'Please enter a valid phone number',
        });
      }
    }),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters'),
  password_confirm: z.string().min(1, 'Please confirm your password'),
};

export const hostRegisterSchema = z
  .object({
    ...baseUserFields,
    city: z.string().trim().max(100).optional(),
  })
  .refine((data) => data.password === data.password_confirm, {
    message: 'Passwords do not match',
    path: ['password_confirm'],
  });

export type HostRegisterFormData = z.infer<typeof hostRegisterSchema>;
