import { resolveTenantFromHostHeader } from './host-tenant.utils';

describe('resolveTenantFromHostHeader', () => {
  it('extracts wildcard tenant subdomain for monohr.io and cmsnbd.com hosts', () => {
    expect(resolveTenantFromHostHeader('demo.monohr.io')).toEqual({ tenantSubdomain: 'demo' });
    expect(resolveTenantFromHostHeader('acme-sg.monohr.io:443')).toEqual({
      tenantSubdomain: 'acme-sg',
    });
    expect(resolveTenantFromHostHeader('globex.cmsnbd.com')).toEqual({
      tenantSubdomain: 'globex',
    });
  });

  it('ignores shared platform, api, app, www, root, and localhost hosts', () => {
    expect(resolveTenantFromHostHeader('monohr.io')).toEqual({});
    expect(resolveTenantFromHostHeader('app.monohr.io')).toEqual({});
    expect(resolveTenantFromHostHeader('platform.monohr.io')).toEqual({});
    expect(resolveTenantFromHostHeader('api.monohr.io')).toEqual({});
    expect(resolveTenantFromHostHeader('localhost:3000')).toEqual({});
    expect(resolveTenantFromHostHeader('127.0.0.1:4100')).toEqual({});
  });

  it('treats external tenant domains as customDomain', () => {
    expect(resolveTenantFromHostHeader('hr.acme-corp.com')).toEqual({
      customDomain: 'hr.acme-corp.com',
    });
  });
});
