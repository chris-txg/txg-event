'use client';

import React, { useState } from 'react';
import {
  Send,
  Lock,
  CheckCircle2,
  CreditCard,
  Gift,
  Check,
  Ticket,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import {
  SurveyDetail,
  SurveyPaymentOrderResponse,
  SurveyPricingOption,
  CouponValidateResponse,
} from '@/features/surveys/types/survey.types';
import {
  usePublishSurvey,
  useCreateSurveyPaymentOrder,
  useSurveyPricingOptions,
  useValidateCoupon,
  SurveyApiError,
} from '@/features/surveys/hooks/useSurveys';
import { RazorpayPaymentModal } from './RazorpayPaymentModal';
import { CloseSurveyModal } from './CloseSurveyModal';

export interface SurveyPublishSectionProps {
  survey: SurveyDetail;
  onSurveyUpdated?: () => void;
  onNavigateToAnalytics?: () => void;
}

const surveyPaymentsComingSoon = process.env.NEXT_PUBLIC_SURVEY_PAYMENTS_COMING_SOON !== 'false';

export function SurveyPublishSection({
  survey,
  onSurveyUpdated,
  onNavigateToAnalytics,
}: SurveyPublishSectionProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Modals state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [activePaymentOrder, setActivePaymentOrder] = useState<SurveyPaymentOrderResponse | null>(null);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [processingPlanCode, setProcessingPlanCode] = useState<string | null>(null);
  const [pendingPublish, setPendingPublish] = useState<{
    pricingCode?: string;
    couponCode?: string;
    label: string;
  } | null>(null);

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [validatedCoupon, setValidatedCoupon] = useState<CouponValidateResponse | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const { data: pricingOptions, isLoading: isLoadingPricing } = useSurveyPricingOptions({
    enabled: survey.status === 'draft',
  });

  const publishMutation = usePublishSurvey();
  const createOrderMutation = useCreateSurveyPaymentOrder();
  const validateCouponMutation = useValidateCoupon();

  const hasQuestions = survey.questions && survey.questions.length > 0;
  const isDraft = survey.status === 'draft';
  const isPublished = survey.status === 'published';
  const isClosed = survey.status === 'closed';

  // Handle Coupon Validation
  const handleApplyCoupon = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setCouponError(null);
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Please enter a coupon code.');
      return;
    }

    try {
      const res = await validateCouponMutation.mutateAsync({
        surveyId: survey.id,
        payload: { coupon_code: code },
      });
      setValidatedCoupon(res);
      setCouponInput('');
    } catch (err) {
      setValidatedCoupon(null);
      if (err instanceof SurveyApiError) {
        setCouponError(err.message);
      } else {
        setCouponError('Invalid or expired coupon code.');
      }
    }
  };

  const handleRemoveCoupon = () => {
    setValidatedCoupon(null);
    setCouponError(null);
  };

  // Handle Free or Already Paid Publishing
  const handlePublishFreeOrPaid = async (pricingCode?: string, couponCode?: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setProcessingPlanCode(pricingCode || 'free');

    if (!hasQuestions) {
      setErrorMessage('Cannot publish a survey without questions. Please add at least one question below.');
      setProcessingPlanCode(null);
      return;
    }

    try {
      const activeCoupon = couponCode || validatedCoupon?.coupon_code;
      const result = await publishMutation.mutateAsync({
        surveyId: survey.id,
        payload: {
          ...(pricingCode ? { pricing_option_code: pricingCode } : {}),
          ...(activeCoupon ? { coupon_code: activeCoupon } : {}),
        },
      });
      setSuccessMessage(result.message || 'Survey published successfully!');
      if (onSurveyUpdated) onSurveyUpdated();
    } catch (err) {
      if (err instanceof SurveyApiError) {
        // If backend responds with 402 PAYMENT_REQUIRED, redirect to payment flow
        const originalErr = err.originalError as Record<string, unknown> | undefined;
        if (err.status === 402 || (originalErr && originalErr.code === 'PAYMENT_REQUIRED')) {
          await initiatePaymentOrder(pricingCode);
          return;
        }
        setErrorMessage(err.message);
      } else if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Failed to publish survey.');
      }
    } finally {
      setProcessingPlanCode(null);
    }
  };

  // Handle Paid Tier Razorpay Order Creation
  const initiatePaymentOrder = async (pricingCode?: string) => {
    if (surveyPaymentsComingSoon) {
      setErrorMessage('Paid survey publishing is coming soon.');
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setProcessingPlanCode(pricingCode || 'paid');

    if (!hasQuestions) {
      setErrorMessage('Cannot publish a survey without questions. Please add at least one question below.');
      setProcessingPlanCode(null);
      return;
    }

    try {
      const order = await createOrderMutation.mutateAsync({
        surveyId: survey.id,
        payload: {
          ...(pricingCode ? { pricing_option_code: pricingCode } : {}),
          ...(validatedCoupon?.coupon_code ? { coupon_code: validatedCoupon.coupon_code } : {}),
        },
      });
      setActivePaymentOrder(order);
      setIsPaymentModalOpen(true);
    } catch (orderErr) {
      if (orderErr instanceof SurveyApiError) {
        setErrorMessage(orderErr.message);
      } else if (orderErr instanceof Error) {
        setErrorMessage(orderErr.message);
      } else {
        setErrorMessage('Failed to create payment order. Please try again.');
      }
    } finally {
      setProcessingPlanCode(null);
    }
  };

  const handlePaymentSuccessAndPublish = async () => {
    try {
      const planCode = activePaymentOrder?.pricing_option_code;
      const result = await publishMutation.mutateAsync({
        surveyId: survey.id,
        payload: planCode ? { pricing_option_code: planCode } : undefined,
      });
      setSuccessMessage(result.message || 'Payment verified and survey published successfully!');
      if (onSurveyUpdated) onSurveyUpdated();
    } catch (pubErr) {
      if (pubErr instanceof SurveyApiError) {
        setErrorMessage(pubErr.message);
      } else if (pubErr instanceof Error) {
        setErrorMessage(pubErr.message);
      } else {
        setErrorMessage('Payment was verified, but an error occurred while activating publication.');
      }
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return null;
    const d = new Date(isoString);
    return isNaN(d.getTime())
      ? isoString
      : d.toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
  };

  // Sort dynamic plans so featured Paid Standard Plan appears first (7/12) and Free Tier second (5/12)
  const sortedPricingOptions = pricingOptions
    ? [...pricingOptions].sort((a, b) => {
        const aFree = a.is_free || Number(a.price) === 0;
        const bFree = b.is_free || Number(b.price) === 0;
        if (aFree === bFree) return 0;
        return aFree ? 1 : -1;
      })
    : [];

  const scrollToQuestions = () => {
    const el = document.getElementById('survey-questions');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <section className="services-reveal-3 vendor-elevated-surface rounded-3xl overflow-hidden text-left">
      <div className="h-1.5 w-full bg-gradient-to-r from-[#762D46] via-[#D95D52] to-[#E5A93C]" />

      {/* Section Header */}
      <div className="px-6 sm:px-7 py-5 border-b border-[#F2E7EC] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div
            className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 shadow-xs ${
              isPublished
                ? 'bg-gradient-to-br from-[#E9F7F3] to-[#D6F1E9] border-[#BFE6DC] text-[#17725C]'
                : isClosed
                  ? 'bg-[#F5F2F4] border-[#E5DCE1] text-[#68555E]'
                  : 'bg-gradient-to-br from-[#FEF5E2] to-[#FCE9C2] border-[#F2D59B] text-[#A86A14]'
            }`}
          >
            {isPublished ? (
              <Send className="w-5 h-5" />
            ) : isClosed ? (
              <Lock className="w-5 h-5" />
            ) : (
              <Send className="w-5 h-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#24131A] tracking-tight">
              Publishing &amp; Lifecycle
            </h2>
            <p className="text-xs text-[#75666D]">
              Control survey availability, pricing tiers, promo codes, and response collection.
            </p>
          </div>
        </div>

        {/* Status Badge */}
        <div>
          {isPublished && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#E9F7F3] text-[#17725C] border border-[#BFE6DC]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E8E73] animate-pulse" />
              Published &amp; Active
            </span>
          )}
          {isClosed && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#F4F1F3] text-[#68555E] border border-[#E5DCE1]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#9A858F]" />
              Closed
            </span>
          )}
          {isDraft && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#FEF6E6] text-[#9E6514] border border-[#F2D59B]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
              Draft (Unpublished)
            </span>
          )}
        </div>
      </div>

      <div className="p-6 sm:p-7 space-y-5">
        {/* Draft State Card & Pricing Options */}
        {isDraft && (
          <div className="space-y-5">
            {!hasQuestions && (
              <div className="rounded-2xl px-4 py-2.5 bg-gradient-to-r from-[#FFF6F4] via-[#FFF9F7] to-white border border-[#F3CBC1] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 text-[#A6352C] font-semibold">
                  <span className="w-6 h-6 rounded-lg bg-[#FDE7E2] text-[#C2453B] flex items-center justify-center shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                  </span>
                  <span>Add at least one question above to unlock publishing.</span>
                </div>
                <button
                  type="button"
                  onClick={scrollToQuestions}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#C2453B] hover:bg-[#A6352C] text-white font-bold text-[11px] shrink-0 transition-colors cursor-pointer"
                >
                  <span>↑ Add Question</span>
                </button>
              </div>
            )}

            {/* If already paid */}
            {survey.is_paid ? (
              <div className="p-5 rounded-2xl bg-gradient-to-r from-[#ECF9F4] via-[#F2FBF8] to-[#FFFDFB] border border-[#BDE5DA] text-xs text-[#17725C] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="font-extrabold flex items-center gap-1.5 text-sm text-[#125645]">
                    <CheckCircle2 className="w-4 h-4 text-[#1E8E73]" />
                    Publishing Fee Paid
                  </p>
                  <p className="text-[#2B6E5C]">
                    Your publishing activation is confirmed. Click below to make this survey live.
                  </p>
                </div>
                <Button
                  onClick={() =>
                    setPendingPublish({
                      label:
                        'Publish this survey now? Once live, respondents with the share link can submit responses.',
                    })
                  }
                  disabled={!hasQuestions || publishMutation.isPending}
                  isLoading={publishMutation.isPending}
                  className="vendor-cta-primary rounded-xl px-5 shrink-0"
                >
                  <Send className="w-4 h-4 mr-2" />
                  Publish Survey Now
                </Button>
              </div>
            ) : (
              /* Pricing Tier Selection Grid + Bottom Promo Bar */
              <div className="space-y-5">
                {isLoadingPricing ? (
                  <div className="p-8 flex items-center justify-center">
                    <Spinner size="md" />
                    <span className="text-xs text-[#75666D] ml-2">
                      Loading available publishing plans...
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                    {/* Dynamic Pricing Plans from Backend */}
                    {sortedPricingOptions.length > 0 ? (
                      sortedPricingOptions.map((plan: SurveyPricingOption) => {
                        const isFreePlan = plan.is_free || Number(plan.price) === 0;
                        const hasFreeCredit =
                          isFreePlan &&
                          (plan.user_remaining_count === undefined ||
                            plan.user_remaining_count === null ||
                            plan.user_remaining_count > 0);
                        const isProcessingThis = processingPlanCode === plan.code;
                        const basePriceNum = Number(plan.price) || 0;
                        const finalPriceNum = validatedCoupon
                          ? Number(validatedCoupon.final_price)
                          : basePriceNum;
                        const savingsNum = validatedCoupon
                          ? Math.max(0, basePriceNum - finalPriceNum)
                          : 0;
                        const colSpanClass =
                          sortedPricingOptions.length === 2
                            ? isFreePlan
                              ? 'lg:col-span-5'
                              : 'lg:col-span-7'
                            : 'lg:col-span-6';

                        if (!isFreePlan) {
                          return (
                            <div
                              key={plan.id}
                              className={`${colSpanClass} survey-tier-card survey-plan-standard-dark rounded-2xl p-6 text-white flex flex-col justify-between gap-5 relative overflow-hidden`}
                            >
                              <svg
                                aria-hidden="true"
                                className="pointer-events-none absolute -right-8 -bottom-10 w-44 h-44 opacity-20"
                                viewBox="0 0 200 200"
                                fill="none"
                              >
                                <g className="partner-orbit-cw">
                                  <circle
                                    cx="100"
                                    cy="100"
                                    r="82"
                                    stroke="#FFE6B0"
                                    strokeWidth="1.2"
                                    strokeDasharray="5 7"
                                  />
                                  <circle cx="182" cy="100" r="3.5" fill="#FFE6B0" />
                                </g>
                                <g className="partner-orbit-ccw">
                                  <circle
                                    cx="100"
                                    cy="100"
                                    r="52"
                                    stroke="#FFFFFF"
                                    strokeWidth="1"
                                    strokeDasharray="24 10 8 10"
                                  />
                                </g>
                              </svg>

                              <div className="relative space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/14 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-sm">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
                                    <span>{plan.name}</span>
                                  </span>
                                  {validatedCoupon && savingsNum > 0 ? (
                                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#1E8E73] text-white shadow-xs">
                                      Save ₹{savingsNum.toFixed(0)}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-bold text-[#FFE6B0]">
                                      Unlimited Reach
                                    </span>
                                  )}
                                </div>

                                <div>
                                  <div className="flex items-baseline gap-2.5 flex-wrap">
                                    <span className="font-editorial text-4xl font-bold tracking-tight text-white tabular-nums leading-none">
                                      ₹
                                      {validatedCoupon
                                        ? validatedCoupon.final_price
                                        : plan.price}
                                    </span>
                                    <span className="text-xs font-semibold text-[#F4D3DF] uppercase tracking-wider">
                                      {plan.currency || 'INR'} · one-time
                                    </span>
                                    {validatedCoupon && (
                                      <span className="text-xs line-through text-white/45 tabular-nums">
                                        ₹{plan.price}
                                      </span>
                                    )}
                                  </div>
                                  {plan.description && (
                                    <p className="text-xs text-[#FBE6EC]/90 mt-1.5 leading-relaxed">
                                      {plan.description}
                                    </p>
                                  )}
                                </div>

                                {plan.features && plan.features.length > 0 && (
                                  <div className="pt-3 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#FDF2F6]">
                                    {plan.features.map((feat: string, idx: number) => (
                                      <div key={idx} className="flex items-center gap-2">
                                        <span className="w-4 h-4 rounded-full bg-[#E5A93C]/25 text-[#FFE6A3] flex items-center justify-center text-[10px] font-bold shrink-0">
                                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                                        </span>
                                        <span>{feat}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="relative pt-1">
                                {Number(validatedCoupon?.final_price) === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingPublish({
                                        pricingCode: plan.code,
                                        couponCode: validatedCoupon?.coupon_code,
                                        label: `Publish "${survey.title}" for free using coupon "${validatedCoupon?.coupon_code}"?`,
                                      })
                                    }
                                    disabled={!hasQuestions || publishMutation.isPending}
                                    className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 ${
                                      hasQuestions
                                        ? 'survey-cta-gold cursor-pointer shadow-md'
                                        : 'bg-white/12 text-white/65 border border-white/20 cursor-not-allowed'
                                    }`}
                                  >
                                    {isProcessingThis && publishMutation.isPending ? (
                                      <Spinner size="sm" />
                                    ) : !hasQuestions ? (
                                      <Lock className="w-3.5 h-3.5" />
                                    ) : (
                                      <Send className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {!hasQuestions
                                        ? 'Add a Question to Publish Free'
                                        : 'Publish Free with Coupon →'}
                                    </span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => initiatePaymentOrder(plan.code)}
                                    disabled={
                                      surveyPaymentsComingSoon ||
                                      !hasQuestions ||
                                      publishMutation.isPending ||
                                      createOrderMutation.isPending
                                    }
                                    className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 ${
                                      hasQuestions && !surveyPaymentsComingSoon
                                        ? 'survey-cta-gold cursor-pointer shadow-md'
                                        : 'bg-white/12 text-white/65 border border-white/20 cursor-not-allowed'
                                    }`}
                                  >
                                    {isProcessingThis && createOrderMutation.isPending ? (
                                      <Spinner size="sm" />
                                    ) : !hasQuestions || surveyPaymentsComingSoon ? (
                                      <Lock className="w-3.5 h-3.5" />
                                    ) : (
                                      <CreditCard className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {surveyPaymentsComingSoon
                                        ? 'Coming Soon'
                                        : !hasQuestions
                                          ? `Add a Question to Publish · ₹${validatedCoupon ? validatedCoupon.final_price : plan.price}`
                                          : `Pay ₹${validatedCoupon ? validatedCoupon.final_price : plan.price} & Publish →`}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        }

                        // Quiet Pearl-Emerald Free Tier Card
                        return (
                          <div
                            key={plan.id}
                            className={`${colSpanClass} survey-tier-card rounded-2xl border border-[#DCEAE5] bg-gradient-to-b from-[#F7FCFA] to-white p-6 flex flex-col justify-between gap-5`}
                          >
                            <div className="space-y-4">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E6F6F0] text-[#17725C]">
                                  <Gift className="w-3 h-3" />
                                  <span>{plan.name}</span>
                                </span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                    hasFreeCredit
                                      ? 'bg-[#E9F7F3] text-[#17725C] border-[#BFE6DC]'
                                      : 'bg-[#F3EFF1] text-[#7D6A74] border-[#E6DCE1]'
                                  }`}
                                >
                                  {hasFreeCredit
                                    ? `${plan.user_remaining_count ?? 1} Credit Left`
                                    : 'Credits Used'}
                                </span>
                              </div>

                              <div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className="font-editorial text-3xl font-bold text-[#24131A] leading-none">
                                    ₹0
                                  </span>
                                  <span className="text-[11px] font-medium text-[#75666D]">
                                    / starter credit
                                  </span>
                                </div>
                                {plan.description && (
                                  <p className="text-xs text-[#68555E] mt-1.5 leading-relaxed">
                                    {plan.description}
                                  </p>
                                )}
                              </div>

                              {plan.features && plan.features.length > 0 && (
                                <ul className="pt-3 border-t border-[#E8F1EE] space-y-2 text-xs text-[#51635D]">
                                  {plan.features.map((feat: string, idx: number) => (
                                    <li key={idx} className="flex items-center gap-2">
                                      <span className="w-4 h-4 rounded-full bg-[#E6F6F0] text-[#17725C] flex items-center justify-center shrink-0">
                                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                                      </span>
                                      <span>{feat}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setPendingPublish({
                                  pricingCode: plan.code,
                                  label: `Publish "${survey.title}" using your free publishing credit? Once live, the survey link becomes active immediately.`,
                                })
                              }
                              disabled={
                                !hasQuestions ||
                                !hasFreeCredit ||
                                publishMutation.isPending ||
                                createOrderMutation.isPending
                              }
                              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                                hasFreeCredit && hasQuestions
                                  ? 'bg-gradient-to-r from-[#136954] to-[#1E8E73] hover:brightness-105 text-white shadow-sm cursor-pointer'
                                  : 'bg-[#F2EFEF] border border-[#E4DCDF] text-[#8C7B83] cursor-not-allowed'
                              }`}
                            >
                              {isProcessingThis && publishMutation.isPending ? (
                                <Spinner size="sm" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {hasFreeCredit ? 'Publish for Free' : 'Free Credit Exhausted'}
                              </span>
                            </button>
                          </div>
                        );
                      })
                    ) : (
                      /* Fallback standard options if no backend plans configured */
                      <>
                        {/* Standard Paid Tier Fallback (7/12 Dark Luxury) */}
                        <div className="lg:col-span-7 survey-tier-card survey-plan-standard-dark rounded-2xl p-6 text-white flex flex-col justify-between gap-5 relative overflow-hidden">
                          <div className="relative space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/14 text-[#FFF0CE] border border-[#E5A93C]/45">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
                                <span>Standard Plan</span>
                              </span>
                              <span className="text-[11px] font-bold text-[#FFE6B0]">
                                Unlimited Reach
                              </span>
                            </div>

                            <div>
                              <div className="flex items-baseline gap-2.5 flex-wrap">
                                <span className="font-editorial text-4xl font-bold text-white tabular-nums leading-none">
                                  ₹{validatedCoupon ? validatedCoupon.final_price : '499'}
                                </span>
                                <span className="text-xs font-semibold text-[#F4D3DF] uppercase tracking-wider">
                                  INR · one-time
                                </span>
                              </div>
                              <p className="text-xs text-[#FBE6EC]/90 mt-1.5">
                                Standard single survey publishing activation via Razorpay.
                              </p>
                            </div>

                            <div className="pt-3 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#FDF2F6]">
                              <div className="flex items-center gap-2">
                                <span className="w-4 h-4 rounded-full bg-[#E5A93C]/25 text-[#FFE6A3] flex items-center justify-center shrink-0">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                <span>Unlimited participant responses</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="w-4 h-4 rounded-full bg-[#E5A93C]/25 text-[#FFE6A3] flex items-center justify-center shrink-0">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                <span>Instant UPI, Cards &amp; Netbanking</span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => initiatePaymentOrder(undefined)}
                            disabled={surveyPaymentsComingSoon || !hasQuestions || createOrderMutation.isPending}
                            className={`relative w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 ${
                              hasQuestions && !surveyPaymentsComingSoon
                                ? 'survey-cta-gold cursor-pointer shadow-md'
                                : 'bg-white/12 text-white/65 border border-white/20 cursor-not-allowed'
                            }`}
                          >
                            {createOrderMutation.isPending && processingPlanCode === 'paid' ? (
                              <Spinner size="sm" />
                            ) : !hasQuestions || surveyPaymentsComingSoon ? (
                              <Lock className="w-3.5 h-3.5" />
                            ) : (
                              <CreditCard className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {surveyPaymentsComingSoon
                                ? 'Coming Soon'
                                : !hasQuestions
                                  ? 'Add a Question to Publish · ₹499'
                                  : `Pay ₹${validatedCoupon ? validatedCoupon.final_price : '499'} & Publish →`}
                            </span>
                          </button>
                        </div>

                        {/* Free Tier Fallback (5/12 Quiet Pearl-Emerald) */}
                        <div className="lg:col-span-5 survey-tier-card rounded-2xl border border-[#DCEAE5] bg-gradient-to-b from-[#F7FCFA] to-white p-6 flex flex-col justify-between gap-5">
                          <div className="space-y-4">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E6F6F0] text-[#17725C]">
                              <Gift className="w-3 h-3" />
                              <span>Free Plan</span>
                            </span>
                            <div>
                              <span className="font-editorial text-3xl font-bold text-[#24131A] leading-none">
                                ₹0
                              </span>
                              <p className="text-xs text-[#68555E] mt-1.5">
                                1 complimentary free survey publishing credit for organizers.
                              </p>
                            </div>
                            <ul className="pt-3 border-t border-[#E8F1EE] space-y-2 text-xs text-[#51635D]">
                              <li className="flex items-center gap-2">
                                <span className="w-4 h-4 rounded-full bg-[#E6F6F0] text-[#17725C] flex items-center justify-center shrink-0">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                <span>Instant public publishing</span>
                              </li>
                              <li className="flex items-center gap-2">
                                <span className="w-4 h-4 rounded-full bg-[#E6F6F0] text-[#17725C] flex items-center justify-center shrink-0">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                <span>Aggregated analytics &amp; exports</span>
                              </li>
                            </ul>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingPublish({
                                label: `Publish "${survey.title}" for free? Once published, respondents can access and submit answers immediately.`,
                              })
                            }
                            disabled={!hasQuestions || publishMutation.isPending}
                            className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                              hasQuestions
                                ? 'bg-gradient-to-r from-[#136954] to-[#1E8E73] text-white shadow-sm cursor-pointer'
                                : 'bg-[#F2EFEF] border border-[#E4DCDF] text-[#8C7B83] cursor-not-allowed'
                            }`}
                          >
                            {publishMutation.isPending && processingPlanCode === 'free' ? (
                              <Spinner size="sm" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>Publish for Free</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Stripe-Style Integrated Promo / Coupon Footer Bar */}
                <div className="pt-4 border-t border-[#F2E7EC] flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="w-7 h-7 rounded-lg bg-[#FAF0F4] text-[#762D46] border border-[#E7CED8] flex items-center justify-center shrink-0">
                      <Ticket className="w-3.5 h-3.5" />
                    </span>
                    <div>
                      <p className="font-bold text-[#24131A]">Promo or Coupon Code</p>
                      <p className="text-[11px] text-[#8C7582]">
                        Try <strong className="text-[#762D46]">LAUNCH50</strong> or{' '}
                        <strong className="text-[#17725C]">VIPFREE</strong>
                      </p>
                    </div>
                  </div>

                  {validatedCoupon ? (
                    <div className="inline-flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#E9F7F3] border border-[#BFE6DC] text-xs">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#1E8E73] shrink-0" />
                        <span className="font-bold text-[#17725C]">
                          {validatedCoupon.coupon_code} applied (
                          {validatedCoupon.discount_type === 'PERCENTAGE'
                            ? `${validatedCoupon.discount_value}% off`
                            : `₹${validatedCoupon.discount_value} off`}
                          ) — ₹{validatedCoupon.final_price}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleApplyCoupon}
                      className="w-full md:w-auto space-y-1"
                      noValidate
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={couponInput}
                          maxLength={30}
                          onChange={(e) => {
                            setCouponInput(e.target.value.toUpperCase());
                            if (couponError) setCouponError(null);
                          }}
                          placeholder="Enter coupon code"
                          aria-invalid={Boolean(couponError)}
                          className={`flex-1 md:w-52 px-3.5 py-2 text-xs font-mono uppercase tracking-wider rounded-xl transition-all focus:outline-none ${
                            couponError
                              ? 'border border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/20 text-rose-900'
                              : 'bg-[#FCF9FA] border border-[#E3D3DC] focus:bg-white focus:border-[#762D46]'
                          }`}
                        />
                        <button
                          type="submit"
                          disabled={validateCouponMutation.isPending || !couponInput.trim()}
                          className="px-4 py-2 text-xs font-bold text-white bg-[#5B2360] hover:bg-[#491B4D] disabled:opacity-50 rounded-xl transition-colors cursor-pointer shrink-0"
                        >
                          {validateCouponMutation.isPending ? 'Checking...' : 'Apply'}
                        </button>
                      </div>
                      {couponError && (
                        <p className="text-xs text-rose-600 font-medium leading-tight">
                          {couponError}
                        </p>
                      )}
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Published State Card */}
        {isPublished && (
          <div className="space-y-4">
            <div className="rounded-2xl p-5 bg-gradient-to-r from-[#ECF9F4] via-[#F2FBF8] to-[#FFFDFB] border border-[#BDE5DA] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-2xl bg-[#1E8E73] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <CheckCircle2 className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-[#125645]">
                    Survey is Live &amp; Accepting Responses
                  </p>
                  <p className="text-xs text-[#2B6E5C] mt-0.5 leading-relaxed">
                    Respondents can open your share link on the right and submit answers
                    immediately.
                    {survey.start_date ? ` Active since ${formatDate(survey.start_date)}.` : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onNavigateToAnalytics && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onNavigateToAnalytics}
                    className="text-xs text-[#17725C] border-[#BFE6DC] bg-white hover:bg-[#F2FBF8]"
                  >
                    View Analytics
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCloseModalOpen(true)}
                  className="text-rose-700 border-rose-300 bg-rose-50 hover:bg-rose-100 hover:text-rose-800 text-xs"
                >
                  <Lock className="w-3.5 h-3.5 mr-1.5" />
                  <span>Close Survey</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Closed State Card */}
        {isClosed && (
          <div className="space-y-3">
            <div className="p-5 rounded-2xl bg-[#F7F4F6] border border-[#E5DCE1] text-xs text-[#594951] space-y-2 leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-sm text-[#24131A]">
                  <Lock className="w-4 h-4 text-[#75666D]" />
                  <span>Survey is Closed</span>
                </div>
                <span className="font-bold text-[#762D46]">
                  {survey.response_count}{' '}
                  {survey.response_count === 1 ? 'Response Recorded' : 'Responses Recorded'}
                </span>
              </div>
              <p>
                This survey is no longer accepting new participant responses. Existing answers
                remain intact and can be viewed in the survey analytics dashboard.
              </p>
            </div>

            <p className="text-xs text-[#8C7582] italic">
              Note: Closed surveys cannot be reopened to maintain audit integrity and response
              compliance.
            </p>
          </div>
        )}

        {/* Error Feedback */}
        {errorMessage && (
          <Alert variant="error" title="Publishing Error">
            <p>{errorMessage}</p>
          </Alert>
        )}

        {/* Success Feedback */}
        {successMessage && (
          <Alert variant="success" title="Success">
            <p>{successMessage}</p>
          </Alert>
        )}
      </div>

      {/* Payment Checkout Modal */}
      {activePaymentOrder && (
        <RazorpayPaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
          survey={survey}
          order={activePaymentOrder}
          onPaymentSuccess={handlePaymentSuccessAndPublish}
        />
      )}

      {/* Close Survey Confirmation Modal */}
      <CloseSurveyModal
        isOpen={isCloseModalOpen}
        onClose={() => setIsCloseModalOpen(false)}
        survey={survey}
        onSuccess={() => {
          if (onSurveyUpdated) onSurveyUpdated();
        }}
      />

      {/* Publish Survey Confirmation Modal */}
      <ConfirmActionModal
        open={Boolean(pendingPublish)}
        variant="primary"
        title="Publish this survey?"
        description={pendingPublish?.label ?? ''}
        confirmLabel="Yes, Publish Survey"
        isLoading={publishMutation.isPending}
        onCancel={() => setPendingPublish(null)}
        onConfirm={async () => {
          if (!pendingPublish) return;
          const { pricingCode, couponCode } = pendingPublish;
          setPendingPublish(null);
          await handlePublishFreeOrPaid(pricingCode, couponCode);
        }}
      />
    </section>
  );
}
