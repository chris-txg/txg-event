'use client';

import React, { useEffect, useState } from 'react';
import { Star, X, MessageSquarePlus, Clock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Alert } from '@/components/ui/Alert';
import type { EventVendorAssignment, PartnerReviewInput } from '@/features/vendors/types/vendor.types';

export const VENDOR_QUICK_TAGS = [
  'On Time',
  'Great Communication',
  'Quality Work',
  'Transparent Pricing',
  'Professional',
  'Flexible & Helpful',
] as const;

export const EVENT_MANAGER_QUICK_TAGS = [
  'Strong Coordination',
  'Budget Management',
  'On Time',
  'Great Communication',
  'Creative Planning',
  'Calm Under Pressure',
] as const;

const STAR_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Great',
  5: 'Excellent',
};

interface DraftRating {
  rating: number;
  tags: string[];
  comment: string;
  showComment: boolean;
}

export interface PartnerRatingModalProps {
  open: boolean;
  assignments: EventVendorAssignment[];
  mode: 'single' | 'batch';
  isSubmitting: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmitBatch: (items: PartnerReviewInput[]) => Promise<void> | void;
  onSubmitEdit?: (
    reviewId: string,
    payload: { rating: number; tags: string[]; comment: string }
  ) => Promise<void> | void;
}

export function PartnerRatingModal({
  open,
  assignments,
  mode,
  isSubmitting,
  errorMessage,
  onClose,
  onSubmitBatch,
  onSubmitEdit,
}: PartnerRatingModalProps) {
  const [drafts, setDrafts] = useState<Record<string, DraftRating>>({});
  const [hoveredStars, setHoveredStars] = useState<Record<string, number>>({});
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial: Record<string, DraftRating> = {};
    for (const a of assignments) {
      initial[a.id] = {
        rating: a.review?.rating ?? 0,
        tags: a.review?.tags ?? [],
        comment: a.review?.comment ?? '',
        showComment: Boolean(a.review?.comment) || mode === 'single',
      };
    }
    setDrafts(initial);
    setHoveredStars({});
    setLocalError(null);
    setConfirmOpen(false);
  }, [open, assignments, mode]);

  if (!open || assignments.length === 0) return null;

  const isEditingSingle = mode === 'single' && Boolean(assignments[0]?.review);
  const singleAssignment = assignments[0];

  const ratedEntries = assignments
    .map((a) => ({ assignment: a, draft: drafts[a.id] }))
    .filter((entry) => entry.draft && entry.draft.rating >= 1 && entry.draft.rating <= 5);

  const setRatingFor = (assignmentId: string, stars: number) => {
    setLocalError(null);
    setDrafts((prev) => {
      const current = prev[assignmentId] ?? {
        rating: 0,
        tags: [],
        comment: '',
        showComment: false,
      };
      return {
        ...prev,
        [assignmentId]: {
          ...current,
          rating: stars,
          showComment: current.showComment || stars <= 2,
        },
      };
    });
  };

  const toggleTagFor = (assignmentId: string, tag: string) => {
    setDrafts((prev) => {
      const current = prev[assignmentId] ?? {
        rating: 0,
        tags: [],
        comment: '',
        showComment: false,
      };
      const exists = current.tags.includes(tag);
      const nextTags = exists
        ? current.tags.filter((t) => t !== tag)
        : current.tags.length < 6
          ? [...current.tags, tag]
          : current.tags;
      return {
        ...prev,
        [assignmentId]: { ...current, tags: nextTags },
      };
    });
  };

  const setCommentFor = (assignmentId: string, comment: string) => {
    setDrafts((prev) => {
      const current = prev[assignmentId] ?? {
        rating: 0,
        tags: [],
        comment: '',
        showComment: true,
      };
      return {
        ...prev,
        [assignmentId]: { ...current, comment },
      };
    });
  };

  const toggleCommentBox = (assignmentId: string) => {
    setDrafts((prev) => {
      const current = prev[assignmentId] ?? {
        rating: 0,
        tags: [],
        comment: '',
        showComment: false,
      };
      return {
        ...prev,
        [assignmentId]: { ...current, showComment: !current.showComment },
      };
    });
  };

  const handleRequestSubmit = () => {
    setLocalError(null);
    if (ratedEntries.length === 0) {
      setLocalError('Please select a star rating (1 to 5 stars) for at least one partner.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmedSubmit = async () => {
    if (isEditingSingle && singleAssignment?.review && onSubmitEdit) {
      const draft = drafts[singleAssignment.id];
      if (!draft || draft.rating < 1) return;
      await onSubmitEdit(singleAssignment.review.id, {
        rating: draft.rating,
        tags: draft.tags,
        comment: draft.comment.trim(),
      });
      setConfirmOpen(false);
      return;
    }

    const payload: PartnerReviewInput[] = ratedEntries.map(({ assignment, draft }) => ({
      assignment_id: assignment.id,
      rating: draft.rating,
      tags: draft.tags,
      comment: draft.comment.trim(),
    }));
    await onSubmitBatch(payload);
    setConfirmOpen(false);
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="partner-rating-modal-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isSubmitting) onClose();
        }}
      >
        <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-[#E9DDE1] overflow-hidden text-left">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[#F0E6EA] bg-[#FDFBFC]">
            <div>
              <h3 id="partner-rating-modal-title" className="text-base sm:text-lg font-bold text-[#30232A]">
                {isEditingSingle
                  ? `Edit Rating for ${singleAssignment.vendor_name}`
                  : mode === 'batch'
                    ? 'Rate Your Event Team'
                    : `Rate ${singleAssignment.vendor_name}`}
              </h3>
              <p className="text-xs text-[#75666D] mt-0.5">
                {mode === 'batch'
                  ? 'Tap stars for the partners you want to rate now — you can skip any and rate them later.'
                  : 'Share a verified rating to help future event hosts choose great partners.'}
              </p>
            </div>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              aria-label="Close rating modal"
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
            {(localError || errorMessage) && (
              <Alert variant="error">{localError || errorMessage}</Alert>
            )}

            <div className="flex items-center gap-2 text-[11px] text-[#75666D] bg-[#FBF7F8] border border-[#E9DDE1] rounded-xl px-3 py-2">
              <Clock className="w-3.5 h-3.5 text-[#762D46] shrink-0" />
              <span>
                {isEditingSingle && singleAssignment.review?.editable_until
                  ? `You can edit this review until ${new Date(singleAssignment.review.editable_until).toLocaleString()}.`
                  : 'Once submitted, you can edit your rating for up to 24 hours.'}
              </span>
            </div>

            {assignments.map((item) => {
              const draft = drafts[item.id] ?? {
                rating: 0,
                tags: [],
                comment: '',
                showComment: false,
              };
              const hoverVal = hoveredStars[item.id] ?? 0;
              const activeStar = hoverVal || draft.rating;
              const tagChoices =
                item.partner_type === 'EVENT_MANAGER'
                  ? EVENT_MANAGER_QUICK_TAGS
                  : VENDOR_QUICK_TAGS;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#E9DDE1] bg-white p-4 space-y-3.5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-[#30232A]">{item.vendor_name}</h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                          {item.service_type}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#75666D] mt-0.5">
                        {item.partner_type === 'EVENT_MANAGER' ? 'Event Manager' : 'Service Provider'}
                        {item.vendor_city ? ` • ${item.vendor_city}` : ''}
                      </p>
                    </div>
                    {draft.rating > 0 && (
                      <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                        {draft.rating}/5 • {STAR_LABELS[draft.rating]}
                      </span>
                    )}
                  </div>

                  {/* 5-Star Selector */}
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const filled = star <= activeStar;
                      return (
                        <button
                          key={star}
                          type="button"
                          disabled={isSubmitting}
                          onMouseEnter={() =>
                            setHoveredStars((prev) => ({ ...prev, [item.id]: star }))
                          }
                          onMouseLeave={() =>
                            setHoveredStars((prev) => ({ ...prev, [item.id]: 0 }))
                          }
                          onClick={() => setRatingFor(item.id, star)}
                          aria-label={`Rate ${item.vendor_name} ${star} out of 5 stars`}
                          className="p-1 rounded-lg hover:scale-110 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#762D46]"
                        >
                          <Star
                            className={`w-6 h-6 transition-colors ${
                              filled
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-stone-300 hover:text-amber-300'
                            }`}
                          />
                        </button>
                      );
                    })}
                    {draft.rating === 0 && (
                      <span className="text-xs text-stone-400 ml-1">Tap a star to rate</span>
                    )}
                  </div>

                  {/* Quick 1-Click Feedback Tags */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-[#594951]">
                      Quick highlights <span className="font-normal text-stone-400">(optional)</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {tagChoices.map((tag) => {
                        const selected = draft.tags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => toggleTagFor(item.id, tag)}
                            className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#762D46] text-white border-[#762D46]'
                                : 'bg-[#FBF7F8] text-[#594951] border-[#E9DDE1] hover:bg-[#F4E5EA] hover:text-[#421827]'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Written Review */}
                  {draft.showComment ? (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#594951] block">
                        Written review <span className="font-normal text-stone-400">(optional, max 500 chars)</span>
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        disabled={isSubmitting}
                        value={draft.comment}
                        onChange={(e) => setCommentFor(item.id, e.target.value)}
                        placeholder={`Share your experience working with ${item.vendor_name}...`}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:border-[#762D46] resize-y"
                      />
                      <p className="text-[10px] text-stone-400 text-right">
                        {draft.comment.length}/500
                      </p>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleCommentBox(item.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#762D46] hover:underline cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Add a written review (optional)</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#F0E6EA] bg-[#FDFBFC]">
            <p className="text-xs text-[#75666D]">
              {mode === 'batch'
                ? `${ratedEntries.length} of ${assignments.length} selected`
                : 'Verified host review'}
            </p>
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isSubmitting || ratedEntries.length === 0}
                isLoading={isSubmitting}
                onClick={handleRequestSubmit}
              >
                {isEditingSingle
                  ? 'Save Updated Rating'
                  : mode === 'batch' && ratedEntries.length > 1
                    ? `Submit ${ratedEntries.length} Ratings`
                    : 'Submit Rating'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmActionModal
        open={confirmOpen}
        variant="primary"
        title={
          isEditingSingle
            ? 'Save updated rating?'
            : ratedEntries.length > 1
              ? `Submit ${ratedEntries.length} partner ratings?`
              : 'Submit partner rating?'
        }
        description={
          isEditingSingle ? (
            <>
              Save your updated rating for{' '}
              <strong className="text-[#30232A]">{singleAssignment.vendor_name}</strong>?
            </>
          ) : ratedEntries.length > 1 ? (
            <>
              Submit verified ratings for{' '}
              <strong className="text-[#30232A]">{ratedEntries.length} partners</strong>? Your
              ratings will appear on their public profiles, and you can edit them for up to 24 hours.
            </>
          ) : (
            <>
              Submit a{' '}
              <strong className="text-[#30232A]">{ratedEntries[0]?.draft.rating}★ rating</strong>{' '}
              for <strong className="text-[#30232A]">{ratedEntries[0]?.assignment.vendor_name}</strong>?
              You can edit it within 24 hours if needed.
            </>
          )
        }
        confirmLabel={isEditingSingle ? 'Yes, Save Rating' : 'Yes, Submit Rating'}
        isLoading={isSubmitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          void handleConfirmedSubmit();
        }}
      />
    </>
  );
}
