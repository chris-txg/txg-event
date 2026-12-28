/**
 * Centralized Endpoints & URL Registry
 *
 * Single source of truth for all URLs across the application.
 * If any backend endpoint, internal route, or third-party script URL changes,
 * modify it ONLY in this file.
 */

// =================================================================
// 0. Base Configuration
// =================================================================

export const DJANGO_BASE_URL =
  process.env.DJANGO_API_URL || 'http://localhost:8000';

// =================================================================
// 1. Django REST API Endpoints (Server-Side BFF -> Django Backend)
// All Django routes enforce strict trailing slashes.
// =================================================================

export const DJANGO_ENDPOINTS = {
  EVENT_MARKETPLACE: '/api/event-marketplace/',
  EVENT_MARKETPLACE_DETAIL: (id: string) => `/api/event-marketplace/${encodeURIComponent(id)}/`,
  EVENT_MARKETPLACE_QUOTA: '/api/event-marketplace/quota/',
  EVENT_MARKETPLACE_ENQUIRIES: (id: string) => `/api/event-marketplace/${encodeURIComponent(id)}/enquiries/`,
  PRICING: '/api/pricing/',
  HOST_EVENT_CREDIT_ORDERS: '/api/host-event-credits/orders/',
  HOST_EVENT_CREDIT_ORDER_VERIFY: (id: string) =>
    `/api/host-event-credits/orders/${encodeURIComponent(id)}/verify/`,
  SIGNUP_OPTIONS: '/api/signup-options/',
  PARTNER_SUBSCRIPTIONS: {
    SELECT: '/api/partner-subscriptions/',
    ACTION: (id: string, action: 'sync' | 'cancel' | 'verify' | 'activate') => `/api/partner-subscriptions/${id}/${action}/`,
  },
  ADMIN_PORTAL: {
    ROOT: '/api/admin-portal/',
  },
  AUTH: {
    LOGIN: '/api/auth/login/',
    REGISTER: '/api/auth/register/',
    VERIFY_EMAIL: '/api/auth/verify-email/',
    RESEND_VERIFICATION: '/api/auth/resend-verification/',
    LOGOUT: '/api/auth/logout/',
    ME: '/api/auth/me/',
    TOKEN_REFRESH: '/api/auth/token/refresh/',
    PASSWORD_RESET: '/api/auth/password/reset/',
    PASSWORD_RESET_CONFIRM: '/api/auth/password/reset/confirm/',
    PASSWORD_CHANGE: '/api/auth/password/change/',
    PROFILE_CUSTOMER: '/api/auth/me/customer-profile/',
    PROFILE_VENDOR: '/api/auth/me/vendor-profile/',
    PROFILE_EVENT_MANAGER: '/api/auth/me/event-manager-profile/',
  },
  SURVEYS: {
    LIST_CREATE: '/api/surveys/',
    PRICING_OPTIONS: '/api/surveys/pricing-options/',
    MY_SUBMISSIONS: '/api/surveys/my-submissions/',
    DETAIL: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/`,
    PUBLISH: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/publish/`,
    CLOSE: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/close/`,
    PAYMENT_ORDER: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/payment/order/`,
    PAYMENT_VERIFY: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/payment/verify/`,
    COUPON_VALIDATE: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/coupons/validate/`,
    ANALYTICS: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/analytics/`,
    RESPONSES: (surveyId: string, queryString?: string) =>
      `/api/surveys/${encodeURIComponent(surveyId.trim())}/responses/${queryString ? `?${queryString}` : ''}`,
    REPORT_DOWNLOAD: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/report/download/`,
    QUESTIONS: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/questions/`,
    QUESTIONS_TEMPLATE: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/questions/template/`,
    QUESTIONS_BULK_UPLOAD: (surveyId: string, queryString?: string) =>
      `/api/surveys/${encodeURIComponent(surveyId.trim())}/questions/bulk-upload/${queryString ? `?${queryString}` : ''}`,
  },
  PUBLIC_SURVEYS: {
    DETAIL: (surveyId: string) => `/api/public/surveys/${encodeURIComponent(surveyId.trim())}/`,
    SUBMIT: (surveyId: string) => `/api/public/surveys/${encodeURIComponent(surveyId.trim())}/submit/`,
    UNLOCK: (surveyId: string) => `/api/public/surveys/${encodeURIComponent(surveyId.trim())}/unlock/`,
  },
  QUESTIONS: {
    DETAIL: (questionId: string) => `/api/questions/${encodeURIComponent(questionId.trim())}/`,
    CHOICES: (questionId: string) => `/api/questions/${encodeURIComponent(questionId.trim())}/choices/`,
  },
  CHOICES: {
    DETAIL: (choiceId: string) => `/api/choices/${encodeURIComponent(choiceId.trim())}/`,
  },
  PROJECTS: {
    LIST_CREATE: '/api/projects/',
    PENDING_REVIEWS: '/api/projects/pending-reviews/',
    DETAIL: (projectId: string) => `/api/projects/${encodeURIComponent(projectId.trim())}/`,
    LIFECYCLE: (projectId: string) => `/api/projects/${encodeURIComponent(projectId.trim())}/lifecycle/`,
    SURVEYS: (projectId: string, queryString?: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/surveys/${queryString ? `?${queryString}` : ''}`,
    DOCUMENT: (projectId: string, documentId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/documents/${encodeURIComponent(documentId.trim())}/`,
    VENDORS: (projectId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/vendors/`,
    VENDOR_DETAIL: (projectId: string, assignmentId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/vendors/${encodeURIComponent(assignmentId.trim())}/`,
    VENDOR_BUDGET_SUMMARY: (projectId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/vendors/budget-summary/`,
    REVIEWS: (projectId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/reviews/`,
    REVIEW_DETAIL: (projectId: string, reviewId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/reviews/${encodeURIComponent(reviewId.trim())}/`,
  },
  CHATBOT: {
    CHAT: (surveyId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/chat/`,
    SESSIONS: (surveyId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/sessions/`,
    SESSION_DETAIL: (surveyId: string, sessionId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/sessions/${encodeURIComponent(sessionId.trim())}/`,
    INSIGHTS: (surveyId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/insights/`,
  },
  VENDORS: {
    LIST: (queryString?: string) =>
      `/api/vendors/${queryString ? `?${queryString}` : ''}`,
    EVENT_MANAGERS: (queryString?: string) =>
      `/api/vendors/event-managers/${queryString ? `?${queryString}` : ''}`,
    DETAIL: (vendorId: string) =>
      `/api/vendors/${encodeURIComponent(vendorId.trim())}/`,
    REVIEWS: (vendorId: string, queryString?: string) =>
      `/api/vendors/${encodeURIComponent(vendorId.trim())}/reviews/${queryString ? `?${queryString}` : ''}`,
    INQUIRE: (vendorId: string) =>
      `/api/vendors/${encodeURIComponent(vendorId.trim())}/inquire/`,
    INQUIRIES: (queryString?: string) =>
      `/api/vendors/inquiries/${queryString ? `?${queryString}` : ''}`,
    INQUIRY_SOCKET_TICKET: '/api/vendors/inquiries/socket-ticket/',
    INQUIRY_DETAIL: (inquiryId: string) =>
      `/api/vendors/inquiries/${encodeURIComponent(inquiryId.trim())}/`,
    INQUIRY_REPLY: (inquiryId: string) =>
      `/api/vendors/inquiries/${encodeURIComponent(inquiryId.trim())}/reply/`,
    INQUIRY_QUOTATION_ACTION: (inquiryId: string, replyId: string) =>
      `/api/vendors/inquiries/${encodeURIComponent(inquiryId.trim())}/quotations/${encodeURIComponent(replyId.trim())}/`,
    ASSIGNMENTS: (queryString?: string) =>
      `/api/vendors/assignments/${queryString ? `?${queryString}` : ''}`,
    ASSIGNMENT_DETAIL: (assignmentId: string) =>
      `/api/vendors/assignments/${encodeURIComponent(assignmentId.trim())}/`,
  },
  NOTIFICATIONS: {
    LIST: (queryString?: string) =>
      `/api/notifications/${queryString ? `?${queryString}` : ''}`,
    UNREAD_COUNT: '/api/notifications/unread-count/',
    MARK_READ: (id: string) => `/api/notifications/${encodeURIComponent(id.trim())}/read/`,
    MARK_ALL_READ: '/api/notifications/mark-all-read/',
  },
} as const;

// =================================================================
// 2. Next.js BFF Endpoints (Browser Client Services -> Next.js BFF)
// Client requests to /api/* routes handled by Next.js app router.
// =================================================================

const MARKETPLACE_SETUP = 'marketplace-setup';
export const PORTAL_RECORD_ID_PATTERN = '(?:[1-9][0-9]{0,18}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})';

export const ADMIN_MARKETPLACE_SETUP_API = {
  ROOT: MARKETPLACE_SETUP,
  HOST_PRICING: `${MARKETPLACE_SETUP}/host-pricing`,
  PARTNER_PLANS: `${MARKETPLACE_SETUP}/partner-plans`,
  PARTNER_PLAN: (id: string) => `${MARKETPLACE_SETUP}/partner-plans/${id}`,
  SERVICES_AND_SPECIALTIES: `${MARKETPLACE_SETUP}/services-and-specialties`,
  SERVICE_OR_SPECIALTY: (id: string) => `${MARKETPLACE_SETUP}/services-and-specialties/${id}`,
} as const;

export const BFF_ENDPOINTS = {
  EVENT_MARKETPLACE: '/api/event-marketplace',
  EVENT_MARKETPLACE_DETAIL: (id: string) => `/api/event-marketplace/${encodeURIComponent(id)}`,
  EVENT_MARKETPLACE_QUOTA: '/api/event-marketplace/quota',
  EVENT_MARKETPLACE_ENQUIRIES: (id: string) => `/api/event-marketplace/${encodeURIComponent(id)}/enquiries`,
  PRICING: '/api/pricing',
  HOST_EVENT_CREDIT_ORDERS: '/api/host-event-credits/orders',
  HOST_EVENT_CREDIT_ORDER_VERIFY: (id: string) =>
    `/api/host-event-credits/orders/${encodeURIComponent(id)}/verify`,
  SIGNUP_OPTIONS: '/api/signup-options',
  PARTNER_SUBSCRIPTIONS: {
    SELECT: '/api/partner-subscriptions',
    ACTION: (id: string, action: 'sync' | 'cancel' | 'verify' | 'activate') => `/api/partner-subscriptions/${id}/${action}`,
  },
  ADMIN_PORTAL: {
    ROOT: '/api/admin-portal',
  },
  AUTH: {
    LOGIN: '/api/auth/login',
    REGISTER: '/api/auth/register',
    VERIFY_EMAIL: '/api/auth/verify-email',
    RESEND_VERIFICATION: '/api/auth/resend-verification',
    LOGOUT: '/api/auth/logout',
    ME: '/api/auth/me',
    TOKEN_REFRESH: '/api/auth/refresh',
    PASSWORD_RESET: '/api/auth/password/reset',
    PASSWORD_RESET_CONFIRM: '/api/auth/password/confirm',
    PASSWORD_CHANGE: '/api/auth/password/change',
    PROFILE_CUSTOMER: '/api/auth/profile/customer',
    PROFILE_VENDOR: '/api/auth/profile/vendor',
    PROFILE_EVENT_MANAGER: '/api/auth/profile/event-manager',
  },
  SURVEYS: {
    LIST: '/api/surveys',
    PRICING_OPTIONS: '/api/surveys/pricing-options',
    DETAIL: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}`,
    PUBLISH: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/publish`,
    CLOSE: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/close`,
    PAYMENT_ORDER: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/payment/order`,
    PAYMENT_VERIFY: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/payment/verify`,
    COUPON_VALIDATE: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/coupons/validate`,
    ANALYTICS: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/analytics`,
    RESPONSES: (surveyId: string, queryString?: string) =>
      `/api/surveys/${encodeURIComponent(surveyId.trim())}/responses${queryString ? `?${queryString}` : ''}`,
    REPORT_DOWNLOAD: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/report/download`,
    QUESTIONS: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/questions`,
    QUESTIONS_TEMPLATE: (surveyId: string) => `/api/surveys/${encodeURIComponent(surveyId.trim())}/questions/template`,
    QUESTIONS_BULK_UPLOAD: (surveyId: string, queryString?: string) =>
      `/api/surveys/${encodeURIComponent(surveyId.trim())}/questions/bulk-upload${queryString ? `?${queryString}` : ''}`,
  },
  PUBLIC_SURVEYS: {
    DETAIL: (surveyId: string) => `/api/public/surveys/${encodeURIComponent(surveyId.trim())}`,
    SUBMIT: (surveyId: string) => `/api/public/surveys/${encodeURIComponent(surveyId.trim())}/submit`,
    UNLOCK: (surveyId: string) => `/api/public/surveys/${encodeURIComponent(surveyId.trim())}/unlock`,
  },
  QUESTIONS: {
    DETAIL: (questionId: string) => `/api/questions/${encodeURIComponent(questionId.trim())}`,
    CHOICES: (questionId: string) => `/api/questions/${encodeURIComponent(questionId.trim())}/choices`,
  },
  CHOICES: {
    DETAIL: (choiceId: string) => `/api/choices/${encodeURIComponent(choiceId.trim())}`,
  },
  PROJECTS: {
    LIST: '/api/projects',
    PENDING_REVIEWS: '/api/projects/pending-reviews',
    DETAIL: (projectId: string) => `/api/projects/${encodeURIComponent(projectId.trim())}`,
    SURVEYS: (projectId: string, queryString?: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/surveys${queryString ? `?${queryString}` : ''}`,
    DOCUMENT: (projectId: string, documentId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/documents/${encodeURIComponent(documentId.trim())}`,
    VENDORS: (projectId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/vendors`,
    VENDOR_DETAIL: (projectId: string, assignmentId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/vendors/${encodeURIComponent(assignmentId.trim())}`,
    VENDOR_BUDGET_SUMMARY: (projectId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/vendors/budget-summary`,
    REVIEWS: (projectId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/reviews`,
    REVIEW_DETAIL: (projectId: string, reviewId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/reviews/${encodeURIComponent(reviewId.trim())}`,
    LIFECYCLE: (projectId: string) =>
      `/api/projects/${encodeURIComponent(projectId.trim())}/lifecycle`,
  },
  CHATBOT: {
    CHAT: (surveyId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/chat`,
    SESSIONS: (surveyId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/sessions`,
    SESSION_DETAIL: (surveyId: string, sessionId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/sessions/${encodeURIComponent(sessionId.trim())}`,
    INSIGHTS: (surveyId: string) =>
      `/api/chatbot/surveys/${encodeURIComponent(surveyId.trim())}/insights`,
  },
  VENDORS: {
    LIST: (queryString?: string) =>
      `/api/vendors${queryString ? `?${queryString}` : ''}`,
    EVENT_MANAGERS: (queryString?: string) =>
      `/api/vendors/event-managers${queryString ? `?${queryString}` : ''}`,
    DETAIL: (vendorId: string) =>
      `/api/vendors/${encodeURIComponent(vendorId.trim())}`,
    REVIEWS: (vendorId: string, queryString?: string) =>
      `/api/vendors/${encodeURIComponent(vendorId.trim())}/reviews${queryString ? `?${queryString}` : ''}`,
    INQUIRE: (vendorId: string) =>
      `/api/vendors/${encodeURIComponent(vendorId.trim())}/inquire`,
    INQUIRIES: (queryString?: string) =>
      `/api/vendors/inquiries${queryString ? `?${queryString}` : ''}`,
    INQUIRY_SOCKET_TICKET: '/api/vendors/inquiries/socket-ticket',
    INQUIRY_SOCKET: '/ws/inquiries/',
    INQUIRY_DETAIL: (inquiryId: string) =>
      `/api/vendors/inquiries/${encodeURIComponent(inquiryId.trim())}`,
    INQUIRY_REPLY: (inquiryId: string) =>
      `/api/vendors/inquiries/${encodeURIComponent(inquiryId.trim())}/reply`,
    INQUIRY_QUOTATION_ACTION: (inquiryId: string, replyId: string) =>
      `/api/vendors/inquiries/${encodeURIComponent(inquiryId.trim())}/quotations/${encodeURIComponent(replyId.trim())}`,
    ASSIGNMENTS: (queryString?: string) =>
      `/api/vendors/assignments${queryString ? `?${queryString}` : ''}`,
    ASSIGNMENT_DETAIL: (assignmentId: string) =>
      `/api/vendors/assignments/${encodeURIComponent(assignmentId.trim())}`,
  },
  NOTIFICATIONS: {
    LIST: (queryString?: string) =>
      `/api/notifications${queryString ? `?${queryString}` : ''}`,
    UNREAD_COUNT: '/api/notifications/unread-count',
    MARK_READ: (id: string) => `/api/notifications/${encodeURIComponent(id.trim())}/read`,
    MARK_ALL_READ: '/api/notifications/mark-all-read',
  },
} as const;

// =================================================================
// 3. Application UI Navigation Routes (Pages, Links, Redirects)
// =================================================================

export const APP_ROUTES = {
  ADMIN_PORTAL: '/portal',
  ADMIN_PORTAL_LOGIN: '/portal/login',
  ADMIN_PORTAL_HOST_PRICING: '/portal/host-pricing',
  ADMIN_PORTAL_PARTNER_PLANS: '/portal/partner-plans',
  ADMIN_PORTAL_SERVICES_AND_SPECIALTIES: '/portal/services-and-specialties',
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  REGISTER_HOST: '/register/customer',
  REGISTER_EVENT_MANAGER: '/register/event-manager',
  REGISTER_SERVICE_PROVIDER: '/register/vendor',
  REGISTER_CUSTOMER: '/register/customer',
  REGISTER_VENDOR: '/register/vendor',
  FORGOT_PASSWORD: '/forgot-password',
  RESET_PASSWORD: '/reset-password',
  VERIFY_EMAIL: '/verify-email',
  RESEND_VERIFICATION: '/resend-verification',
  PROFILE: '/profile',
  SERVICES: '/services',
  RESEARCH_SURVEYS: '/services/research-surveys',
  PROJECTS: '/projects',
  PRICING: '/pricing',
  CHOOSE_PLAN: '/choose-plan',
  PROJECT_NEW: '/projects/new',
  PROJECT_DETAIL: (id: string) => `/projects/${encodeURIComponent(id.trim())}`,
  PROJECT_EDIT: (id: string) => `/projects/${encodeURIComponent(id.trim())}/edit`,
  SURVEYS: '/surveys',
  ANALYTICS: '/analytics',
  SURVEY_NEW: (projectId?: string) =>
    projectId ? `/surveys/new?project=${encodeURIComponent(projectId.trim())}` : '/surveys/new',
  SURVEY_DETAIL: (id: string) => `/surveys/${encodeURIComponent(id.trim())}`,
  SURVEY_EDIT: (id: string) => `/surveys/${encodeURIComponent(id.trim())}/edit`,
  RESPONDENT_SURVEY: (surveyId: string) => `/s/${encodeURIComponent(surveyId.trim())}`,
  VENDORS: '/vendors',
  VENDOR_DETAIL: (id: string) => `/vendors/${encodeURIComponent(id.trim())}`,
  INQUIRIES: '/inquiries',
  NOTIFICATIONS: '/notifications',
  VENDOR_PROJECTS: '/vendor-projects',
  EVENT_MARKETPLACE: '/event-marketplace',
  EVENT_MARKETPLACE_DETAIL: (id: string) => `/event-marketplace/${encodeURIComponent(id)}`,
  VENDOR_PROJECT_DETAIL: (assignmentId: string) =>
    `/vendor-projects/${encodeURIComponent(assignmentId.trim())}`,
} as const;

// =================================================================
// 4. External Scripts & Third-Party CDNs
// =================================================================

export const EXTERNAL_SCRIPTS = {
  RAZORPAY_CHECKOUT: 'https://checkout.razorpay.com/v1/checkout.js',
} as const;
