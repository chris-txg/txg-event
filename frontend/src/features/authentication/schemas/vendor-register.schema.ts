import { z } from 'zod';
import { validateCountryPhone } from '@/lib/utils/phoneValidation';

export const PARTNER_DESCRIPTION_NUMBER_PATTERN = /\p{N}/u;
export const PARTNER_DESCRIPTION_NUMBER_ERROR = 'Numbers are not allowed in the description. Please remove any phone numbers or other numeric characters.';

const partnerRegistrationFields = z
  .object({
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
    business_name: z
      .string()
      .trim()
      .min(2, 'Business name is required (at least 2 characters)')
      .max(255),
    description: z.string().trim().refine(value => !PARTNER_DESCRIPTION_NUMBER_PATTERN.test(value), PARTNER_DESCRIPTION_NUMBER_ERROR).optional(),
    city: z
      .string()
      .trim()
      .min(2, 'City is required (at least 2 characters)')
      .max(100),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    password_confirm: z.string().min(1, 'Please confirm your password'),
  });

const matchingPasswords = (data: { password: string; password_confirm: string }) => data.password === data.password_confirm;
const passwordMismatch = {
  message: 'Passwords do not match',
  path: ['password_confirm'],
};

export const partnerSignupSchema = partnerRegistrationFields.extend({
  category_ids: z.array(z.string().uuid()).min(1, 'Choose at least one category.'),
}).refine(matchingPasswords, passwordMismatch);

export type PartnerSignupData = z.infer<typeof partnerSignupSchema>;
