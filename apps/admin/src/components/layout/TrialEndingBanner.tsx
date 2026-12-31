import { useState } from 'react';
import { ArrowRight, Clock, X } from 'lucide-react';
import { useNav } from '@/context/NavContext';
import { useSubscription } from '@/hooks/useSubscription';

/**
 * In-app pre-expiry banner for trial/pilot workspaces (`<= 15 days` remaining).
 * Prompts the Company Owner to select a Paid Plan (`Starter`, `Business`, `Enterprise`) before expiry.
 */
export function TrialEndingBanner() {
  const { view } = useSubscription();
  const { current, navigate } = useNav();
  const [dismissed, setDismissed] = useState(false);

  if (!view || view.status !== 'trial' || !view.trialEndsAt) {
    return null;
  }

  const daysRemaining =
    typeof view.trialDaysRemaining === 'number'
      ? view.trialDaysRemaining
      : Math.max(
          0,
          Math.ceil(
            (new Date(view.trialEndsAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000),
          ),
        );

  if (daysRemaining > 15) {
    return null;
  }

  const isExpired = daysRemaining <= 0;
  const isUrgent = daysRemaining <= 3;

  if (dismissed && !isUrgent) {
    return null;
  }

  const expiryDateStr = new Date(view.trialEndsAt).toLocaleDateString();

  return (
    <div
      role="status"
      data-testid="trial-ending-banner"
      className={`px-4 py-2.5 border-b text-xs font-medium flex flex-wrap items-center justify-between gap-3 ${
        isExpired
          ? 'bg-error-50 dark:bg-error-950/50 border-error-200 dark:border-error-800 text-error-800 dark:text-error-200'
          : isUrgent
            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
            : 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate sm:whitespace-normal">
          {isExpired ? (
            <>
              <strong>Free pilot ended on {expiryDateStr}.</strong> Select a Paid Plan (Starter, Business, or Enterprise) to restore full workspace features without data loss.
            </>
          ) : (
            <>
              <strong>
                Trial Ending Soon: {daysRemaining} day{daysRemaining === 1 ? '' : 's'} left
              </strong>{' '}
              (ends {expiryDateStr}). Choose a Paid Plan (Starter, Business, or Enterprise) to keep your HR &amp; Payroll uninterrupted.
            </>
          )}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {current !== 'billing' && (
          <button
            type="button"
            onClick={() => navigate('billing')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent-600 hover:bg-accent-700 text-white text-xs font-semibold transition shadow-sm"
          >
            <span>Select a Paid Plan</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {!isUrgent && (
          <button
            type="button"
            aria-label="Dismiss trial ending notice"
            onClick={() => setDismissed(true)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
