'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { KeyRound, MailCheck, ArrowRight, RotateCcw, ShieldCheck, ArrowLeft } from 'lucide-react';
import { useUnlockPublicSurvey, SurveyApiError } from '@/features/surveys/hooks/useSurveys';

export interface RespondentUnlockCardProps {
  surveyId: string;
  surveyTitle?: string;
  mode: 'passcode' | 'email_list';
  allowedDomainsHint?: string[];
  hasEmailList?: boolean;
  onUnlocked: (accessToken: string, verifiedEmail?: string) => void;
}

export function RespondentUnlockCard({
  surveyId,
  surveyTitle,
  mode,
  allowedDomainsHint = [],
  hasEmailList = false,
  onUnlocked,
}: RespondentUnlockCardProps) {
  const unlockMutation = useUnlockPublicSurvey(surveyId);

  // Passcode state
  const [passcode, setPasscode] = useState('');

  // Email OTP state
  const [step, setStep] = useState<'enter_email' | 'enter_otp'>('enter_email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Feedback
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = passcode.trim();
    if (!trimmed) {
      setErrorMsg('Please enter the survey passcode.');
      return;
    }

    try {
      const res = await unlockMutation.mutateAsync({
        action: 'verify_passcode',
        passcode: trimmed,
      });
      if (res.unlocked && res.access_token) {
        onUnlocked(res.access_token);
      } else {
        setErrorMsg('Could not verify passcode. Please try again.');
      }
    } catch (err) {
      if (err instanceof SurveyApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to verify passcode. Please check your connection and try again.');
      }
    }
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    try {
      const res = await unlockMutation.mutateAsync({
        action: 'request_otp',
        email: normalizedEmail,
      });
      if (res.otp_sent) {
        setEmail(normalizedEmail);
        setOtp('');
        setStep('enter_otp');
        setResendCooldown(30);
        setInfoMsg(
          res.detail || `A 6-digit verification code has been sent to ${normalizedEmail}.`
        );
      } else {
        setErrorMsg('Could not send verification code. Please try again.');
      }
    } catch (err) {
      if (err instanceof SurveyApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to send verification code. Please try again.');
      }
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanOtp = otp.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    try {
      const res = await unlockMutation.mutateAsync({
        action: 'verify_otp',
        email: email.trim().toLowerCase(),
        otp: cleanOtp,
      });
      if (res.unlocked && res.access_token) {
        onUnlocked(
          res.access_token,
          res.verified_email || res.email || email.trim().toLowerCase()
        );
      } else {
        setErrorMsg('Verification failed. Please try again.');
      }
    } catch (err) {
      if (err instanceof SurveyApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to verify the code. Please try again.');
      }
    }
  };

  if (mode === 'passcode') {
    return (
      <Card className="max-w-lg mx-auto text-center border-[#E9DDE1] shadow-xs">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#F4E5EA] text-[#762D46] flex items-center justify-center mb-5">
          <KeyRound className="w-7 h-7 text-[#762D46]" aria-hidden="true" />
        </div>

        <CardHeader className="mb-5 space-y-2">
          {surveyTitle && (
            <p className="text-xs font-semibold uppercase tracking-wider text-[#762D46]">
              {surveyTitle}
            </p>
          )}
          <CardTitle className="text-xl sm:text-2xl font-bold text-[#30232A]">
            Passcode Required
          </CardTitle>
          <CardDescription className="text-sm text-[#75666D] leading-relaxed">
            This private survey is protected with an access code. Enter the passcode shared by the
            event organizer to continue — no account signup required.
          </CardDescription>
        </CardHeader>

        <form onSubmit={handlePasscodeSubmit} className="space-y-4 text-left" noValidate>
          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

          <div className="space-y-1.5">
            <label
              htmlFor="respondent-survey-passcode"
              className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80"
            >
              Survey Passcode
            </label>
            <input
              id="respondent-survey-passcode"
              type="text"
              autoFocus
              autoComplete="off"
              maxLength={32}
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Enter passcode"
              className="w-full px-4 py-3 text-center text-base font-mono font-semibold tracking-widest rounded-xl border border-stone-300 bg-white text-[#30232A] focus:outline-none focus:ring-2 focus:ring-[#762D46]/30 focus:border-[#762D46]"
              disabled={unlockMutation.isPending}
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={unlockMutation.isPending}
            disabled={unlockMutation.isPending}
            className="w-full gap-2 cursor-pointer"
          >
            <span>Unlock Survey</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </form>
      </Card>
    );
  }

  // Email / Domain 6-Digit OTP Flow
  return (
    <Card className="max-w-lg mx-auto text-center border-[#E9DDE1] shadow-xs">
      <div className="mx-auto w-14 h-14 rounded-2xl bg-[#F4E5EA] text-[#762D46] flex items-center justify-center mb-5">
        <MailCheck className="w-7 h-7 text-[#762D46]" aria-hidden="true" />
      </div>

      <CardHeader className="mb-5 space-y-2">
        {surveyTitle && (
          <p className="text-xs font-semibold uppercase tracking-wider text-[#762D46]">
            {surveyTitle}
          </p>
        )}
        <CardTitle className="text-xl sm:text-2xl font-bold text-[#30232A]">
          {step === 'enter_email' ? 'Verify Your Guest Email' : 'Enter 6-Digit Verification Code'}
        </CardTitle>
        <CardDescription className="text-sm text-[#75666D] leading-relaxed">
          {step === 'enter_email'
            ? 'This private survey is open only to approved guests. Enter your email and we will send you a one-time 6-digit verification code — no account needed.'
            : `We sent a 6-digit code to ${email}. Enter it below to unlock the survey.`}
        </CardDescription>
      </CardHeader>

      {step === 'enter_email' ? (
        <form onSubmit={handleRequestOtp} className="space-y-4 text-left" noValidate>
          {allowedDomainsHint.length > 0 && (
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600 space-y-1.5">
              <p className="font-semibold text-stone-700">Allowed email domains:</p>
              <div className="flex flex-wrap gap-1.5">
                {allowedDomainsHint.map((domain) => (
                  <span
                    key={domain}
                    className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-semibold text-[11px] bg-white border border-stone-200 text-[#762D46]"
                  >
                    @{domain}
                  </span>
                ))}
              </div>
              {hasEmailList && (
                <p className="text-[11px] text-stone-500">
                  Separately invited guest emails are also permitted.
                </p>
              )}
            </div>
          )}

          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

          <div className="space-y-1.5">
            <label
              htmlFor="respondent-guest-email"
              className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80"
            >
              Your Email Address
            </label>
            <input
              id="respondent-guest-email"
              type="email"
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={
                allowedDomainsHint.length > 0
                  ? `you@${allowedDomainsHint[0]}`
                  : 'you@company.com'
              }
              className="w-full px-4 py-3 text-sm rounded-xl border border-stone-300 bg-white text-[#30232A] focus:outline-none focus:ring-2 focus:ring-[#762D46]/30 focus:border-[#762D46]"
              disabled={unlockMutation.isPending}
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={unlockMutation.isPending}
            disabled={unlockMutation.isPending}
            className="w-full gap-2 cursor-pointer"
          >
            <span>Send 6-Digit Verification Code</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4 text-left" noValidate>
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

          <div className="space-y-1.5">
            <label
              htmlFor="respondent-email-otp"
              className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80"
            >
              6-Digit Verification Code
            </label>
            <input
              id="respondent-email-otp"
              type="text"
              inputMode="numeric"
              autoFocus
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                setOtp(digitsOnly);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="000000"
              className="w-full px-4 py-3 text-center text-xl font-mono font-bold tracking-[0.45em] rounded-xl border border-stone-300 bg-white text-[#30232A] focus:outline-none focus:ring-2 focus:ring-[#762D46]/30 focus:border-[#762D46]"
              disabled={unlockMutation.isPending}
            />
            <p className="text-[11px] text-stone-500 text-center">
              Code expires in 10 minutes. Check your spam folder if you don&apos;t see it.
            </p>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={unlockMutation.isPending}
            disabled={unlockMutation.isPending || otp.length !== 6}
            className="w-full gap-2 cursor-pointer"
          >
            <span>Verify &amp; Open Survey</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>

          <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-xs">
            <button
              type="button"
              onClick={() => {
                setStep('enter_email');
                setOtp('');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="inline-flex items-center gap-1 text-stone-600 hover:text-[#30232A] font-medium cursor-pointer"
              disabled={unlockMutation.isPending}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Change Email</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRequestOtp()}
              disabled={unlockMutation.isPending || resendCooldown > 0}
              className="inline-flex items-center gap-1 text-[#762D46] hover:text-[#5C2337] font-semibold disabled:text-stone-400 cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Code'}
              </span>
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}
