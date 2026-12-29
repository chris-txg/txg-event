'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/features/authentication/context/AuthContext';
import {
  usePublicSurvey,
  useSubmitPublicSurvey,
  SurveyApiError,
} from '@/features/surveys/hooks/useSurveys';
import {
  SurveySubmitPayload,
  SurveySubmitSuccessResponse,
} from '@/features/surveys/types/survey.types';
import { RespondentSurveyForm } from './RespondentSurveyForm';
import { RespondentAuthRequiredCard } from './RespondentAuthRequiredCard';
import { RespondentUnlockCard } from './RespondentUnlockCard';
import { RespondentClosedCard } from './RespondentClosedCard';
import { RespondentSuccessCard } from './RespondentSuccessCard';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { RotateCcw, MailCheck } from 'lucide-react';
import { APP_ROUTES } from '@/config/endpoints';

function getSurveyAccessStorageKey(surveyId: string): string {
  return `txg:survey-access:${surveyId}`;
}

export interface RespondentSurveyContainerProps {
  surveyId: string;
}

export function RespondentSurveyContainer({ surveyId }: RespondentSurveyContainerProps) {
  const cleanSurveyId = typeof surveyId === 'string' ? surveyId.trim() : '';
  const loginUrl = `${APP_ROUTES.LOGIN}?redirect=${encodeURIComponent(APP_ROUTES.RESPONDENT_SURVEY(cleanSurveyId))}`;

  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [isStorageReady, setIsStorageReady] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!cleanSurveyId) {
      setIsStorageReady(true);
      return;
    }
    try {
      const raw = window.sessionStorage.getItem(getSurveyAccessStorageKey(cleanSurveyId));
      if (raw) {
        const parsed = JSON.parse(raw) as { token?: string; email?: string };
        if (typeof parsed.token === 'string' && parsed.token.trim().length > 0) {
          setAccessToken(parsed.token);
          setVerifiedEmail(typeof parsed.email === 'string' ? parsed.email : null);
        }
      }
    } catch {
      // Ignore storage errors in private browsing modes
    } finally {
      setIsStorageReady(true);
    }
  }, [cleanSurveyId]);

  const {
    data: survey,
    isLoading: isSurveyLoading,
    isError,
    error: surveyError,
    refetch,
  } = usePublicSurvey(cleanSurveyId, isAuthenticated, accessToken, {
    enabled: isStorageReady && cleanSurveyId.length > 0,
    retry: (failureCount, err) => {
      if (err.status === 400 || err.status === 403 || err.status === 404) {
        return false;
      }
      return failureCount < 2;
    },
  });

  const submitMutation = useSubmitPublicSurvey(cleanSurveyId, accessToken);

  const [submissionResult, setSubmissionResult] = useState<SurveySubmitSuccessResponse | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const clearStoredAccess = () => {
    setAccessToken(null);
    setVerifiedEmail(null);
    try {
      if (cleanSurveyId) {
        window.sessionStorage.removeItem(getSurveyAccessStorageKey(cleanSurveyId));
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleUnlocked = (token: string, email?: string) => {
    setAccessToken(token);
    setVerifiedEmail(email ?? null);
    try {
      if (cleanSurveyId) {
        window.sessionStorage.setItem(
          getSurveyAccessStorageKey(cleanSurveyId),
          JSON.stringify({ token, email: email ?? undefined })
        );
      }
    } catch {
      // Ignore storage errors
    }
  };

  // If a previously stored access token expired or was invalidated (e.g. passcode changed),
  // clear it so the respondent cleanly gets a fresh unlock prompt.
  useEffect(() => {
    if (isError && surveyError?.status === 403 && accessToken) {
      clearStoredAccess();
    }
  }, [isError, surveyError, accessToken]);

  // 1. Initial Loading State (wait for auth, storage hydration, and survey query)
  if (isAuthLoading || !isStorageReady || isSurveyLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-3">
        <Spinner size="lg" />
        <p className="text-sm font-medium text-stone-500">Loading survey...</p>
      </div>
    );
  }

  // 2. Post-Submission Success View (Unmounts form completely)
  if (submissionResult) {
    return (
      <div className="py-6 sm:py-10 animate-fadeIn">
        <RespondentSuccessCard
          message={submissionResult.message}
          responseId={submissionResult.response_id}
          submittedAt={submissionResult.submitted_at}
        />
      </div>
    );
  }

  // 3. Survey Retrieval Error States
  if (isError && surveyError) {
    // 403 Forbidden: Private survey requires passcode, email OTP, or account login
    if (surveyError.status === 403) {
      const errObj =
        typeof surveyError.originalError === 'object' && surveyError.originalError !== null
          ? (surveyError.originalError as Record<string, unknown>)
          : null;
      const code = typeof errObj?.code === 'string' ? errObj.code : '';
      const privateMode =
        typeof errObj?.private_access_mode === 'string' ? errObj.private_access_mode : '';
      const surveyTitle =
        typeof errObj?.survey_title === 'string' ? errObj.survey_title : undefined;
      const allowedDomainsHint = Array.isArray(errObj?.allowed_domains_hint)
        ? errObj.allowed_domains_hint.filter((d): d is string => typeof d === 'string')
        : [];
      const hasEmailList = Boolean(errObj?.has_email_list);

      if (code === 'PASSCODE_REQUIRED' || privateMode === 'passcode') {
        return (
          <div className="py-8 sm:py-12 animate-fadeIn">
            <RespondentUnlockCard
              surveyId={cleanSurveyId}
              surveyTitle={surveyTitle}
              mode="passcode"
              onUnlocked={handleUnlocked}
            />
          </div>
        );
      }

      if (code === 'EMAIL_OTP_REQUIRED' || privateMode === 'email_list') {
        return (
          <div className="py-8 sm:py-12 animate-fadeIn">
            <RespondentUnlockCard
              surveyId={cleanSurveyId}
              surveyTitle={surveyTitle}
              mode="email_list"
              allowedDomainsHint={allowedDomainsHint}
              hasEmailList={hasEmailList}
              onUnlocked={handleUnlocked}
            />
          </div>
        );
      }

      return (
        <div className="py-8 sm:py-12 animate-fadeIn">
          <RespondentAuthRequiredCard
            message="This is a private survey. Please sign in to participate."
            loginUrl={loginUrl}
          />
        </div>
      );
    }

    // 404 Not Found: Survey does not exist or invalid ID
    if (surveyError.status === 404) {
      return (
        <div className="py-12 max-w-lg mx-auto text-left animate-fadeIn">
          <Alert variant="error" title="Survey Not Found">
            The requested survey could not be found. The link may be incorrect, expired, or the survey may have been removed.
          </Alert>
        </div>
      );
    }

    // 400 Bad Request: Inactive/Scheduled/Ended/Closed survey from backend
    if (surveyError.status === 400) {
      const errObj =
        typeof surveyError.originalError === 'object' && surveyError.originalError !== null
          ? (surveyError.originalError as Record<string, unknown>)
          : null;
      const detail = errObj?.detail ?? surveyError.message;
      const code = typeof errObj?.code === 'string' ? errObj.code : '';
      const startDateIso = typeof errObj?.start_date === 'string' ? errObj.start_date : null;
      const endDateIso = typeof errObj?.end_date === 'string' ? errObj.end_date : null;

      const formatLocalDateTime = (iso: string | null) => {
        if (!iso) return null;
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return null;
        return d.toLocaleString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });
      };

      const isKnownInactiveCode = ['SCHEDULED', 'ENDED', 'CLOSED', 'NOT_PUBLISHED', 'INACTIVE'].includes(code);
      const isLegacyInactiveContract =
        typeof detail === 'string' &&
        detail.trim().startsWith('This survey is not currently active (Status:');

      if (isKnownInactiveCode || isLegacyInactiveContract) {
        let title = 'Survey Inactive';
        let message = typeof detail === 'string' ? detail : 'This survey is not currently accepting responses.';
        let bannerNote: string | undefined;

        if (code === 'SCHEDULED') {
          const formattedStart = formatLocalDateTime(startDateIso);
          title = 'Survey Opens Soon';
          if (formattedStart) {
            message = `This survey is scheduled to open on ${formattedStart}.`;
          }
          bannerNote =
            'This survey has not started yet. Please return once the scheduled start time arrives.';
        } else if (code === 'ENDED') {
          const formattedEnd = formatLocalDateTime(endDateIso);
          title = 'Survey Ended';
          if (formattedEnd) {
            message = `This survey ended on ${formattedEnd} and is no longer accepting responses.`;
          }
          bannerNote =
            'The response window for this survey has concluded. Thank you for your interest.';
        } else if (code === 'CLOSED') {
          title = 'Survey Closed';
          bannerNote =
            'The organiser has closed this survey. No further answers can be submitted.';
        } else if (code === 'NOT_PUBLISHED') {
          title = 'Survey Not Published Yet';
          bannerNote =
            'This survey is still in draft mode and is not open for responses yet.';
        }

        return (
          <div className="py-8 sm:py-12 animate-fadeIn">
            <RespondentClosedCard
              title={title}
              message={message}
              bannerNote={bannerNote}
            />
          </div>
        );
      }
    }

    // Other errors (Network offline or 500)
    return (
      <div className="py-12 max-w-lg mx-auto space-y-4 text-left animate-fadeIn">
        <Alert variant="error" title="Unable to Load Survey">
          <p>{surveyError.message || 'A network error occurred while loading this survey.'}</p>
        </Alert>
        <button
          type="button"
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retry Fetching</span>
        </button>
      </div>
    );
  }

  // 4. Survey Loaded: Evaluate Eligibility and Access Gates
  if (survey) {
    const isGuestUnlockedPrivate =
      survey.visibility === 'private' &&
      (survey.private_access_mode === 'passcode' || survey.private_access_mode === 'email_list');

    // Gate A: Private survey (registered users only) logged-out gate
    if (survey.visibility === 'private' && !isGuestUnlockedPrivate && !isAuthenticated) {
      return (
        <div className="py-8 sm:py-12 animate-fadeIn">
          <RespondentAuthRequiredCard
            message="This is a private survey. Please sign in to participate."
            loginUrl={loginUrl}
          />
        </div>
      );
    }

    // Gate B: allow_anonymous=false logged-out gate (Do NOT expose questions)
    // Passcode and Email OTP private surveys verify respondents via access token instead of accounts.
    if (!survey.allow_anonymous && !isGuestUnlockedPrivate && !isAuthenticated) {
      return (
        <div className="py-8 sm:py-12 animate-fadeIn">
          <RespondentAuthRequiredCard
            message="The organizer of this survey requires respondents to sign in before participating."
            loginUrl={loginUrl}
          />
        </div>
      );
    }

    // Gate C: Inactive or Closed survey gate
    if (!survey.is_active) {
      let inactiveTitle = survey.status === 'closed' ? 'Survey Closed' : 'Survey Scheduled / Inactive';
      let inactiveMsg = 'This survey is not currently accepting responses.';

      if (survey.start_date && new Date(survey.start_date).getTime() > Date.now()) {
        inactiveTitle = 'Survey Not Open Yet';
        const formattedStart = new Date(survey.start_date).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        inactiveMsg = `This survey is scheduled to open on ${formattedStart}. Please return once the response window begins.`;
      } else if (survey.end_date && new Date(survey.end_date).getTime() < Date.now()) {
        inactiveTitle = 'Survey Concluded';
        const formattedEnd = new Date(survey.end_date).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        inactiveMsg = `This survey concluded on ${formattedEnd} and is no longer accepting submissions.`;
      } else if (survey.status === 'closed') {
        inactiveMsg = 'This survey has been closed by the event organizer. Thank you for your interest.';
      }

      return (
        <div className="py-8 sm:py-12 animate-fadeIn">
          <RespondentClosedCard
            title={inactiveTitle}
            message={inactiveMsg}
          />
        </div>
      );
    }

    // Gate D: Empty questionnaire guard
    if (!survey.questions || survey.questions.length === 0) {
      return (
        <div className="py-8 sm:py-12 animate-fadeIn">
          <RespondentClosedCard
            title="No Questions Available"
            message="This survey does not have any active questions to answer at this time."
          />
        </div>
      );
    }

    // 5. Active Respondent Form
    const handleFormSubmit = async (payload: SurveySubmitPayload) => {
      setSubmissionError(null);
      try {
        const result = await submitMutation.mutateAsync(payload);
        setSubmissionResult(result);
      } catch (err: unknown) {
        if (err instanceof SurveyApiError) {
          if (err.status === 400) {
            const msg = err.message.toLowerCase();
            if (msg.includes('already submitted')) {
              setSubmissionError('Duplicate Submission: You have already submitted a response to this survey.');
              return;
            }
          }
          setSubmissionError(err.message);
        } else if (err instanceof Error) {
          setSubmissionError(
            'Network error encountered while submitting. Please check your connection and verify whether your responses were recorded before resubmitting.'
          );
        } else {
          setSubmissionError('An unexpected error occurred while submitting your responses.');
        }
      }
    };

    return (
      <div className="space-y-4">
        {verifiedEmail && (
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <MailCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>
                Verified guest: <strong className="font-semibold">{verifiedEmail}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={clearStoredAccess}
              className="text-emerald-800 hover:underline font-semibold cursor-pointer shrink-0"
            >
              Switch Email
            </button>
          </div>
        )}
        <RespondentSurveyForm
          survey={survey}
          onSubmit={handleFormSubmit}
          isSubmitting={submitMutation.isPending}
          submitError={submissionError}
        />
      </div>
    );
  }

  return null;
}
