'use client';

import React, { useState, useSyncExternalStore } from 'react';
import {
  Share2,
  Copy,
  Check,
  ExternalLink,
  Globe,
  Lock,
  KeyRound,
  MailCheck,
  UserCheck,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SurveyDetail } from '@/features/surveys/types/survey.types';
import { APP_ROUTES } from '@/config/endpoints';
import { resolveBffUrl } from '@/lib/api/bff-client';

export interface SurveyShareSectionProps {
  survey: SurveyDetail;
}

export function SurveyShareSection({ survey }: SurveyShareSectionProps) {
  const origin = useSyncExternalStore(
    () => () => {},
    () => (typeof window !== 'undefined' ? window.location.origin : ''),
    () => ''
  );

  const [isCopied, setIsCopied] = useState(false);
  const [isInviteCopied, setIsInviteCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const respondentPath = resolveBffUrl(APP_ROUTES.RESPONDENT_SURVEY(survey.id));
  const shareUrl = origin ? `${origin}${respondentPath}` : respondentPath;

  const isDraft = survey.status === 'draft';
  const isClosed = survey.status === 'closed';
  const privateMode = survey.private_access_mode ?? 'registered_users';
  const isPasscodePrivate = survey.visibility === 'private' && privateMode === 'passcode';
  const isEmailOtpPrivate = survey.visibility === 'private' && privateMode === 'email_list';

  const copyTextToClipboard = async (text: string) => {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  const handleCopyLink = async () => {
    setCopyError(null);
    try {
      await copyTextToClipboard(shareUrl);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    } catch {
      setCopyError('Could not copy link to clipboard. Please manually select and copy the URL.');
    }
  };

  const handleCopyLinkAndPasscode = async () => {
    if (!survey.access_passcode) return;
    setCopyError(null);
    try {
      await copyTextToClipboard(
        `Survey: ${survey.title}\nLink: ${shareUrl}\nPasscode: ${survey.access_passcode}`
      );
      setIsInviteCopied(true);
      setTimeout(() => setIsInviteCopied(false), 2500);
    } catch {
      setCopyError('Could not copy link & passcode to clipboard.');
    }
  };

  const handleOpenPreview = () => {
    window.open(respondentPath, '_blank', 'noopener,noreferrer');
  };

  return (
    <section className="vendor-elevated-surface rounded-3xl overflow-hidden text-left">
      <div className="h-1.5 w-full bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#E5A93C]" />

      <div className="p-6 space-y-5">
        {/* Section Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#FAF0F4] border border-[#E7CED8] text-[#762D46] flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[#24131A] truncate">
                Share &amp; Distribute
              </h2>
              <p className="text-[11px] text-[#75666D] truncate">Direct respondent link</p>
            </div>
          </div>

          {/* Visibility Pill */}
          <div className="shrink-0">
            {survey.visibility === 'public' ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#17725C] bg-[#E9F7F3] px-2.5 py-0.5 rounded-full border border-[#BFE6DC]">
                <Globe className="w-3 h-3" />
                Public Access
              </span>
            ) : isPasscodePrivate ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#5B2360] bg-[#F6ECFA] px-2.5 py-0.5 rounded-full border border-[#DFC2EB]">
                <KeyRound className="w-3 h-3" />
                Passcode
              </span>
            ) : isEmailOtpPrivate ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#5B2360] bg-[#F6ECFA] px-2.5 py-0.5 rounded-full border border-[#DFC2EB]">
                <MailCheck className="w-3 h-3" />
                Email OTP
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#5B2360] bg-[#F6ECFA] px-2.5 py-0.5 rounded-full border border-[#DFC2EB]">
                <Lock className="w-3 h-3" />
                Auth Only
              </span>
            )}
          </div>
        </div>

        {/* Compact Status Notice */}
        {isDraft ? (
          <div className="rounded-2xl p-3.5 bg-gradient-to-r from-[#FFF9ED] to-[#FEF4E0] border border-[#F2D59B] flex items-start gap-2.5 text-xs">
            <span className="w-2 h-2 rounded-full bg-[#E5A93C] shrink-0 mt-1.5" />
            <p className="text-[#8E5810] leading-relaxed">
              <strong>Draft mode:</strong> Link is ready to preview, but respondents cannot submit
              until published.
            </p>
          </div>
        ) : isClosed ? (
          <div className="rounded-2xl p-3.5 bg-[#F7F4F6] border border-[#E5DCE1] flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-[#75666D] shrink-0 mt-0.5" />
            <p className="text-[#594951] leading-relaxed">
              <strong>Closed:</strong> Link remains valid for viewing the closure notice, but no
              new responses are accepted.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl p-3.5 bg-[#E9F7F3] border border-[#BFE6DC] flex items-start gap-2.5 text-xs">
            <span className="w-2 h-2 rounded-full bg-[#1E8E73] shrink-0 mt-1.5" />
            <p className="text-[#17725C] leading-relaxed">
              <strong>Live &amp; accepting responses:</strong> Share this URL with your audience.
            </p>
          </div>
        )}

        {/* URL Input & Action Buttons */}
        <div className="space-y-2">
          <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#7D6A74]">
            Respondent Survey URL
          </label>
          <input
            type="text"
            readOnly
            value={shareUrl}
            onFocus={(e) => e.target.select()}
            className="w-full px-3.5 py-2.5 text-[11px] font-mono bg-[#FCF8FA] border border-[#E3D3DC] rounded-xl text-[#30232A] focus:outline-none focus:ring-2 focus:ring-[#762D46]/25 select-all"
          />

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleCopyLink}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-all ${
                isCopied
                  ? 'bg-gradient-to-r from-[#136954] to-[#1E8E73] text-white'
                  : 'vendor-cta-primary text-white'
              }`}
            >
              {isCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenPreview}
              title="Preview Respondent Experience"
              className="py-2.5 px-3 rounded-xl bg-white hover:bg-[#FAF0F4] text-[#594951] hover:text-[#762D46] border border-[#E3D3DC] font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
          </div>

          {copyError && <p className="text-xs text-rose-600 mt-1">{copyError}</p>}
        </div>

        {/* Private Passcode Sharing Box */}
        {isPasscodePrivate && survey.access_passcode && (
          <div className="p-4 rounded-2xl bg-[#FBF6FD] border border-[#E2C5EB] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#5B2360]">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Survey Passcode</span>
              </span>
              <span className="text-sm font-mono font-extrabold tracking-widest text-[#24131A]">
                {survey.access_passcode}
              </span>
            </div>
            <p className="text-[11px] text-[#6E2C66]">
              Guests only need the survey link and this passcode — no account required.
            </p>
            <Button
              type="button"
              variant={isInviteCopied ? 'secondary' : 'outline'}
              size="sm"
              onClick={handleCopyLinkAndPasscode}
              className="w-full text-xs bg-white"
            >
              {isInviteCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700 mr-1.5" />
                  <span className="text-emerald-800 font-semibold">Copied Invite!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  <span>Copy Link + Passcode</span>
                </>
              )}
            </Button>
          </div>
        )}

        {/* Private Guest Email / Domain OTP Summary */}
        {isEmailOtpPrivate && (
          <div className="p-4 rounded-2xl bg-[#FBF6FD] border border-[#E2C5EB] space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#5B2360]">
              <MailCheck className="w-3.5 h-3.5" />
              <span>Guest Email / Domain Allowlist (6-Digit OTP)</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(survey.allowed_email_domains ?? []).map((domain) => (
                <span
                  key={domain}
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-white border border-[#E2C5EB] text-[#5B2360]"
                >
                  @{domain}
                </span>
              ))}
              {(survey.allowed_emails?.length ?? 0) > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white border border-[#E2C5EB] text-[#30232A]">
                  {survey.allowed_emails?.length}{' '}
                  {survey.allowed_emails?.length === 1
                    ? 'invited guest email'
                    : 'invited guest emails'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#6E2C66]">
              Matching guests verify their email with a 6-digit code sent to their inbox before
              answering.
            </p>
          </div>
        )}

        {/* Clean Hairline Access Summary */}
        <div className="pt-4 border-t border-[#F2E7EC] space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#75666D] font-medium inline-flex items-center gap-1.5">
              {survey.visibility === 'public' ? (
                <Globe className="w-3.5 h-3.5 text-[#1E8E73]" />
              ) : isPasscodePrivate ? (
                <KeyRound className="w-3.5 h-3.5 text-[#9C4287]" />
              ) : isEmailOtpPrivate ? (
                <MailCheck className="w-3.5 h-3.5 text-[#9C4287]" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#9C4287]" />
              )}
              <span>Access Audience</span>
            </span>
            <span
              className={`font-bold text-right ${
                survey.visibility === 'public' ? 'text-[#17725C]' : 'text-[#5B2360]'
              }`}
            >
              {survey.visibility === 'public'
                ? 'Anyone with link'
                : isPasscodePrivate
                  ? 'Passcode guests'
                  : isEmailOtpPrivate
                    ? 'Approved emails'
                    : 'Registered accounts'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[#75666D] font-medium inline-flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-[#762D46]" />
              <span>Anonymous Answers</span>
            </span>
            <span className="font-bold text-[#24131A] text-right">
              {isEmailOtpPrivate
                ? 'Verified Guest Email'
                : isPasscodePrivate
                  ? 'Passcode Guest'
                  : survey.allow_anonymous
                    ? 'Permitted'
                    : 'Strictly Named'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[#75666D] font-medium inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C2453B]" />
              <span>Submission Frequency</span>
            </span>
            <span className="font-bold text-[#24131A] text-right">
              {survey.duplicate_rule === 'one_per_user'
                ? isEmailOtpPrivate
                  ? 'One per Verified Email'
                  : 'One per User'
                : survey.duplicate_rule === 'one_per_ip'
                  ? 'One per IP Address'
                  : 'Multiple Allowed'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
