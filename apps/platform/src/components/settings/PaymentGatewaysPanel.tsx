import { useCallback, useEffect, useState } from 'react';
import type {
  PaymentGatewayId,
  PaymentGatewayMode,
  PlatformPaymentGatewayView,
  TestPaymentGatewayResult,
  UpdatePaymentGatewayInput,
} from '@hrm/shared-types';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Globe,
  Loader2,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  getPlatformPaymentGateways,
  testPlatformPaymentGateway,
  updatePlatformPaymentGateway,
} from '@/lib/platform-settings-api';

interface GatewayDraft {
  isActive: boolean;
  mode: PaymentGatewayMode;
  storeId: string;
  storePassword: string;
  merchantId: string;
  password: string;
  username: string;
  hashKey: string;
  baseUrl: string;
  apiKey: string;
  publishableKey: string;
  secretKey: string;
  webhookSecret: string;
}

function buildDraft(gw: PlatformPaymentGatewayView): GatewayDraft {
  const base: GatewayDraft = {
    isActive: gw.isActive,
    mode: gw.mode,
    storeId: '',
    storePassword: '',
    merchantId: '',
    password: '',
    username: '',
    hashKey: '',
    baseUrl: '',
    apiKey: '',
    publishableKey: '',
    secretKey: '',
    webhookSecret: '',
  };
  switch (gw.id) {
    case 'sslcommerz':
      base.storeId = gw.storeId;
      break;
    case 'paystation':
      base.merchantId = gw.merchantId;
      break;
    case 'eps':
      base.merchantId = gw.merchantId;
      base.storeId = gw.storeId;
      base.username = gw.username;
      break;
    case 'uddoktapay':
      base.baseUrl = gw.baseUrl;
      break;
    case 'stripe':
      base.publishableKey = gw.publishableKey;
      break;
  }
  return base;
}

export function PaymentGatewaysPanel() {
  const [gateways, setGateways] = useState<PlatformPaymentGatewayView[]>([]);
  const [drafts, setDrafts] = useState<Record<string, GatewayDraft>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestPaymentGatewayResult>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadGateways = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPlatformPaymentGateways();
      setGateways(res.gateways);
      const nextDrafts: Record<string, GatewayDraft> = {};
      for (const gw of res.gateways) {
        nextDrafts[gw.id] = buildDraft(gw);
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payment gateways');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGateways();
  }, [loadGateways]);

  const patchDraft = (id: PaymentGatewayId, patch: Partial<GatewayDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
  };

  const handleSave = async (gw: PlatformPaymentGatewayView) => {
    const d = drafts[gw.id];
    if (!d) return;
    setSavingId(gw.id);
    setError(null);
    setNotice(null);
    try {
      const payload: UpdatePaymentGatewayInput = {
        isActive: d.isActive,
        mode: d.mode,
        storeId: d.storeId || undefined,
        storePassword: d.storePassword || undefined,
        merchantId: d.merchantId || undefined,
        password: d.password || undefined,
        username: d.username || undefined,
        hashKey: d.hashKey || undefined,
        baseUrl: d.baseUrl || undefined,
        apiKey: d.apiKey || undefined,
        publishableKey: d.publishableKey || undefined,
        secretKey: d.secretKey || undefined,
        webhookSecret: d.webhookSecret || undefined,
      };
      const updated = await updatePlatformPaymentGateway(gw.id, payload);
      setGateways((prev) => prev.map((item) => (item.id === gw.id ? updated : item)));
      setDrafts((prev) => ({ ...prev, [gw.id]: buildDraft(updated) }));
      setNotice(
        `${updated.name} saved (${updated.mode} mode · ${updated.isActive ? 'Active' : 'Inactive'}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${gw.name}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleTest = async (gw: PlatformPaymentGatewayView) => {
    setTestingId(gw.id);
    setError(null);
    try {
      const res = await testPlatformPaymentGateway(gw.id);
      setTestResults((prev) => ({ ...prev, [gw.id]: res }));
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to test ${gw.name}`);
    } finally {
      setTestingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading payment gateways...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-indigo-500" />
            <span>Multi-Gateway Payment Providers (Bangladesh &amp; International)</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Only active, configured gateways matching a tenant&apos;s saved billing currency appear on /billing.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {gateways.map((gw) => {
          const d = drafts[gw.id] ?? buildDraft(gw);
          const testRes = testResults[gw.id];
          const isSaving = savingId === gw.id;
          const isTesting = testingId === gw.id;

          return (
            <div
              key={gw.id}
              data-testid={`gateway-card-${gw.id}`}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {gw.name}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      <Globe className="h-3 w-3" />
                      {gw.region === 'bangladesh' ? 'BDT' : 'International'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                    <span>Currencies: {gw.supportedCurrencies.join(', ')}</span>
                    <span>·</span>
                    <span className={gw.configured ? 'text-emerald-500 font-semibold' : 'text-amber-500'}>
                      {gw.configured ? 'Credentials Saved' : 'Needs Credentials'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label={`${gw.name} mode`}
                    value={d.mode}
                    onChange={(e) =>
                      patchDraft(gw.id, { mode: e.target.value as PaymentGatewayMode })
                    }
                    className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <option value="sandbox">Sandbox</option>
                    <option value="production">Production</option>
                  </select>

                  <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      aria-label={`Activate ${gw.name}`}
                      checked={d.isActive}
                      onChange={(e) => patchDraft(gw.id, { isActive: e.target.checked })}
                    />
                    <span>{d.isActive ? 'Active' : 'Inactive'}</span>
                  </label>
                </div>
              </div>

              {/* Gateway-specific fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {gw.id === 'sslcommerz' && (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Store ID
                      </label>
                      <input
                        type="text"
                        value={d.storeId}
                        onChange={(e) => patchDraft(gw.id, { storeId: e.target.value })}
                        placeholder="store_..."
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Store Password {gw.storePasswordConfigured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        value={d.storePassword}
                        onChange={(e) => patchDraft(gw.id, { storePassword: e.target.value })}
                        placeholder={gw.storePasswordConfigured ? '••••••••' : 'Enter store password'}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                  </>
                )}

                {gw.id === 'paystation' && (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Merchant ID
                      </label>
                      <input
                        type="text"
                        value={d.merchantId}
                        onChange={(e) => patchDraft(gw.id, { merchantId: e.target.value })}
                        placeholder="Merchant ID"
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Password {gw.passwordConfigured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        value={d.password}
                        onChange={(e) => patchDraft(gw.id, { password: e.target.value })}
                        placeholder={gw.passwordConfigured ? '••••••••' : 'Enter password'}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                  </>
                )}

                {gw.id === 'eps' && (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Merchant ID
                      </label>
                      <input
                        type="text"
                        value={d.merchantId}
                        onChange={(e) => patchDraft(gw.id, { merchantId: e.target.value })}
                        placeholder="EPS Merchant ID"
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Store ID
                      </label>
                      <input
                        type="text"
                        value={d.storeId}
                        onChange={(e) => patchDraft(gw.id, { storeId: e.target.value })}
                        placeholder="EPS Store ID"
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Username
                      </label>
                      <input
                        type="text"
                        value={d.username}
                        onChange={(e) => patchDraft(gw.id, { username: e.target.value })}
                        placeholder="EPS Username"
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Password {gw.passwordConfigured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        value={d.password}
                        onChange={(e) => patchDraft(gw.id, { password: e.target.value })}
                        placeholder={gw.passwordConfigured ? '••••••••' : 'Enter password'}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Hash Key (HMAC-SHA512) {gw.hashKeyConfigured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        value={d.hashKey}
                        onChange={(e) => patchDraft(gw.id, { hashKey: e.target.value })}
                        placeholder={gw.hashKeyConfigured ? '••••••••' : 'Enter EPS hash key'}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                  </>
                )}

                {gw.id === 'uddoktapay' && (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Base URL
                      </label>
                      <input
                        type="url"
                        value={d.baseUrl}
                        onChange={(e) => patchDraft(gw.id, { baseUrl: e.target.value })}
                        placeholder="https://sandbox.uddoktapay.com"
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        API Key {gw.apiKeyConfigured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        value={d.apiKey}
                        onChange={(e) => patchDraft(gw.id, { apiKey: e.target.value })}
                        placeholder={gw.apiKeyConfigured ? '••••••••' : 'Enter UddoktaPay API Key'}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                      />
                    </div>
                  </>
                )}

                {gw.id === 'stripe' && (
                  <>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Publishable Key
                      </label>
                      <input
                        type="text"
                        value={d.publishableKey}
                        onChange={(e) => patchDraft(gw.id, { publishableKey: e.target.value })}
                        placeholder="pk_test_... or pk_live_..."
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Secret Key {gw.secretKeyConfigured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        value={d.secretKey}
                        onChange={(e) => patchDraft(gw.id, { secretKey: e.target.value })}
                        placeholder={gw.secretKeyConfigured ? '••••••••' : 'sk_test_...'}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Webhook Secret {gw.webhookSecretConfigured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        value={d.webhookSecret}
                        onChange={(e) => patchDraft(gw.id, { webhookSecret: e.target.value })}
                        placeholder={gw.webhookSecretConfigured ? '••••••••' : 'whsec_...'}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono"
                      />
                    </div>
                  </>
                )}
              </div>

              {testRes && (
                <div
                  className={`rounded-lg px-3 py-2 text-[11px] border ${
                    testRes.success
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {testRes.message}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleTest(gw)}
                  disabled={isTesting || isSaving}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{isTesting ? 'Testing...' : 'Test'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(gw)}
                  disabled={isSaving || isTesting}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Gateway'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
