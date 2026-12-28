import { z } from 'zod';

/**
 * Splits a comma, semicolon, whitespace, or newline-delimited list of domains
 * into normalized lowercase unique domain strings (stripping leading '@').
 */
export function parseDomainsInput(raw?: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const cleaned = part.trim().toLowerCase().replace(/^@+/, '');
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result;
}

/**
 * Splits a comma, semicolon, whitespace, or newline-delimited list of emails
 * into normalized lowercase unique email strings.
 */
export function parseEmailsInput(raw?: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const cleaned = part.trim().toLowerCase();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result;
}

const DOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Reusable ISO date string validator that accepts null, undefined, or valid date string.
 */
const optionalIsoDateTime = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val || val === '') return true;
      return !isNaN(Date.parse(val));
    },
    { message: 'Please enter a valid date and time' }
  )
  .nullable()
  .optional();

// =================================================================
// 1. Survey Metadata Creation Schema
// Corresponds to SurveyCreateUpdateSerializer (serializers.py:144-181)
// =================================================================

export const createSurveySchema = z
  .object({
    /**
     * Optional EventProject association (UUID, empty string, or null for standalone surveys).
     */
    project: z
      .union([z.string().uuid('Please select a valid Event Project'), z.literal(''), z.null()])
      .optional(),
    title: z
      .string()
      .trim()
      .min(3, 'Survey title must be at least 3 characters')
      .max(255, 'Survey title cannot exceed 255 characters'),
    description: z
      .string()
      .max(2000, 'Description cannot exceed 2000 characters')
      .optional()
      .default(''),
    visibility: z.enum(['public', 'private']),
    private_access_mode: z
      .enum(['registered_users', 'passcode', 'email_list'])
      .optional()
      .default('registered_users'),
    access_passcode: z
      .string()
      .max(32, 'Passcode cannot exceed 32 characters')
      .optional()
      .default(''),
    allowed_email_domains_input: z
      .string()
      .max(2000, 'Allowed domains list is too long')
      .optional()
      .default(''),
    allowed_emails_input: z
      .string()
      .max(5000, 'Invited emails list is too long')
      .optional()
      .default(''),
    allow_anonymous: z.boolean(),
    duplicate_rule: z.enum(['allow_multiple', 'one_per_user', 'one_per_ip']),
    start_date: optionalIsoDateTime,
    end_date: optionalIsoDateTime,
  })
  .superRefine((data, ctx) => {
    if (data.visibility === 'private') {
      const accessMode = data.private_access_mode ?? 'registered_users';
      if (accessMode === 'passcode') {
        const code = (data.access_passcode ?? '').trim();
        if (code.length < 4 || code.length > 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Enter a passcode between 4 and 32 characters.',
            path: ['access_passcode'],
          });
        }
      } else if (accessMode === 'email_list') {
        const domains = parseDomainsInput(data.allowed_email_domains_input);
        const emails = parseEmailsInput(data.allowed_emails_input);

        if (domains.length === 0 && emails.length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message:
              'Enter at least one allowed email domain (e.g. company.com) or invited guest email.',
            path: ['allowed_email_domains_input'],
          });
        }

        const invalidDomain = domains.find((d) => !DOMAIN_PATTERN.test(d));
        if (invalidDomain) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Invalid email domain: "${invalidDomain}". Use a format like company.com`,
            path: ['allowed_email_domains_input'],
          });
        }

        const invalidEmail = emails.find((e) => !EMAIL_PATTERN.test(e));
        if (invalidEmail) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Invalid email address: "${invalidEmail}".`,
            path: ['allowed_emails_input'],
          });
        }
      }
    }

    if (data.start_date) {
      const startTime = new Date(data.start_date).getTime();
      // Allow 2-minute buffer for form fill time
      if (!isNaN(startTime) && startTime < Date.now() - 120 * 1000) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Start date and time cannot be in the past',
          path: ['start_date'],
        });
      }
    }

    if (data.start_date && data.end_date) {
      const start = new Date(data.start_date).getTime();
      const end = new Date(data.end_date).getTime();
      if (!isNaN(start) && !isNaN(end) && end < start) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End date cannot be earlier than start date',
          path: ['end_date'],
        });
      }
    }
  });

export type CreateSurveyFormValues = z.infer<typeof createSurveySchema>;

// =================================================================
// 2. Survey Metadata Update Schema
// Partial updates handled by SurveyDetailView.patch() (views.py:165)
// =================================================================

export const updateSurveySchema = z
  .object({
    project: z
      .union([z.string().uuid('Please select a valid Event Project'), z.literal(''), z.null()])
      .optional(),
    title: z
      .string()
      .trim()
      .min(3, 'Survey title must be at least 3 characters')
      .max(255, 'Survey title cannot exceed 255 characters')
      .optional(),
    description: z.string().max(2000, 'Description cannot exceed 2000 characters').optional(),
    status: z.enum(['draft', 'published', 'closed']).optional(),
    visibility: z.enum(['public', 'private']).optional(),
    allow_anonymous: z.boolean().optional(),
    duplicate_rule: z.enum(['allow_multiple', 'one_per_user', 'one_per_ip']).optional(),
    start_date: optionalIsoDateTime,
    end_date: optionalIsoDateTime,
  })
  .superRefine((data, ctx) => {
    if (data.start_date && data.end_date) {
      const start = new Date(data.start_date).getTime();
      const end = new Date(data.end_date).getTime();
      if (!isNaN(start) && !isNaN(end) && end < start) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End date cannot be earlier than start date',
          path: ['end_date'],
        });
      }
    }
  });

export type UpdateSurveyFormValues = z.infer<typeof updateSurveySchema>;

// =================================================================
// 3. Question Creation Schema
// Corresponds to QuestionCreateSerializer (serializers.py:37-72)
// =================================================================

export const createQuestionSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(2, 'Question text must be at least 2 characters')
      .max(500, 'Question text cannot exceed 500 characters'),
    question_type: z.enum(['text', 'number', 'single', 'multiple', 'boolean', 'date']),
    is_required: z.boolean(),
    is_rating: z.boolean().optional(),
    min_rating: z.number().int().optional().nullable(),
    max_rating: z.number().int().optional().nullable(),
    order: z.number().int('Order must be an integer').min(0, 'Order cannot be negative'),
    choices: z.array(z.string().trim().min(1, 'Choice text cannot be empty')).optional(),
  })
  .superRefine((data, ctx) => {
    if (['single', 'multiple'].includes(data.question_type)) {
      if (!data.choices || data.choices.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Single and multiple choice questions require at least 2 options',
          path: ['choices'],
        });
      } else {
        const lowerChoices = data.choices.map((c) => c.toLowerCase());
        const hasDuplicates = new Set(lowerChoices).size !== lowerChoices.length;
        if (hasDuplicates) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Choice options must be unique (no duplicate choices allowed)',
            path: ['choices'],
          });
        }
      }
    }

    if (data.question_type === 'number' && data.is_rating) {
      const minR = data.min_rating ?? 1;
      const maxR = data.max_rating ?? 10;
      if (minR >= maxR) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Minimum rating (${minR}) must be less than maximum rating (${maxR})`,
          path: ['min_rating'],
        });
      }
    }
  });

export type CreateQuestionFormValues = z.infer<typeof createQuestionSchema>;

// =================================================================
// 4. Question Update Schema
// Partial updates handled by QuestionDetailView.patch() (views.py:375)
// Note: question_type is excluded to prevent data corruption.
// =================================================================

export const updateQuestionSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(2, 'Question text must be at least 2 characters')
      .max(500, 'Question text cannot exceed 500 characters')
      .optional(),
    is_required: z.boolean().optional(),
    is_rating: z.boolean().optional(),
    min_rating: z.number().int().optional().nullable(),
    max_rating: z.number().int().optional().nullable(),
    order: z.number().int('Order must be an integer').min(0, 'Order cannot be negative').optional(),
  })
  .superRefine((data, ctx) => {
    if (data.is_rating) {
      const minR = data.min_rating ?? 1;
      const maxR = data.max_rating ?? 10;
      if (minR >= maxR) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Minimum rating (${minR}) must be less than maximum rating (${maxR})`,
          path: ['min_rating'],
        });
      }
    }
  });

export type UpdateQuestionFormValues = z.infer<typeof updateQuestionSchema>;
