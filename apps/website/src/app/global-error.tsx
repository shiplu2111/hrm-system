'use client';

import '../styles/globals.css';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { DEFAULT_LOCALE } from '../i18n/types';
import { ErrorState } from '../components/layout/ErrorState';
import { Button, ButtonLink } from '../components/marketing';

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang={DEFAULT_LOCALE}>
      <body className="min-h-screen flex flex-col justify-center font-sans antialiased bg-[rgb(var(--bg-base))] text-[rgb(var(--text-secondary))]">
        <ErrorState
          badge="HTTP 500"
          tone="error"
          title="Something went wrong on our side"
          description="An unexpected server error interrupted this page request. No workspace or payroll data was affected. Please try loading the page again or return to the home page."
          actions={
            <>
              <Button
                variant="primary"
                size="md"
                onClick={() => reset()}
                leadingIcon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
              >
                Try again
              </Button>
              <ButtonLink
                href="/"
                variant="outline"
                size="md"
                leadingIcon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}
              >
                Back to home
              </ButtonLink>
            </>
          }
        />
      </body>
    </html>
  );
}
