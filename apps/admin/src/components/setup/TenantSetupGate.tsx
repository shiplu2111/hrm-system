import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, Clock, Loader2, LogOut, RefreshCw } from 'lucide-react';
import type { TenantSetupStatusView } from '@hrm/shared-types';
import { getTenantSetupStatus } from '@/lib/organization-api';
import { useCompany } from '@/context/CompanyContext';
import { useTenant } from '@/context/TenantContext';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { TenantSetupWizardPage } from './TenantSetupWizardPage';

export function TenantSetupGate({
  onLogout,
  children,
}: {
  onLogout: () => void;
  children: ReactNode;
}) {
  const { tenantKey } = useTenant();
  const { refresh: refreshCompanies } = useCompany();
  const [status, setStatus] = useState<TenantSetupStatusView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const next = await getTenantSetupStatus();
      setStatus(next);
    } catch {
      // Do not block existing tenants if setup status endpoint fails transiently
      setLoadFailed(true);
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, tenantKey]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-secondary">
        <Loader2 className="h-6 w-6 animate-spin text-accent-600" />
        <p className="text-sm font-medium">Checking company setup status...</p>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
        <Card className="max-w-md w-full">
          <CardBody className="p-6 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-error-50 dark:bg-error-950/30 border border-error-200 dark:border-error-800 flex items-center justify-center text-error-600">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-primary">
                Could not verify workspace setup
              </h1>
              <p className="text-sm text-secondary">
                We could not load your organization setup status right now. Retry below or sign out.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="primary" size="sm" onClick={() => void load()}>
                <RefreshCw className="h-4 w-4" />
                Retry
              </Button>
              <Button variant="ghost" size="sm" onClick={onLogout}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (status && !status.setupCompleted) {
    if (status.canConfigure) {
      return (
        <TenantSetupWizardPage
          initialStatus={status}
          onCompleted={async (finalStatus) => {
            await refreshCompanies();
            setStatus(finalStatus);
          }}
          onLogout={onLogout}
        />
      );
    }

    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
        <Card className="max-w-md w-full">
          <CardBody className="p-6 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-warning-50 dark:bg-warning-950/30 border border-warning-200 dark:border-warning-800 flex items-center justify-center text-warning-700">
              <Clock className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-primary">
                Company setup is in progress
              </h1>
              <p className="text-sm text-secondary">
                Your organization administrator must finish the initial company setup before team members can access the workspace dashboard.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                <RefreshCw className="h-4 w-4" />
                Check again
              </Button>
              <Button variant="ghost" size="sm" onClick={onLogout}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
