import { BadRequestException, Injectable } from '@nestjs/common';
import type { AccountingProvider } from '@prisma/client';
import type { AccountingGlProvider } from './accounting-gl-provider.interface';
import { QuickBooksGlProvider } from './quickbooks-gl.provider';
import { TallyGlProvider } from './tally-gl.provider';
import { XeroGlProvider } from './xero-gl.provider';

@Injectable()
export class AccountingGlProviderFactory {
  constructor(
    private readonly xeroProvider: XeroGlProvider,
    private readonly quickbooksProvider: QuickBooksGlProvider,
    private readonly tallyProvider: TallyGlProvider,
  ) {}

  resolve(provider: AccountingProvider): AccountingGlProvider {
    switch (provider) {
      case 'xero':
        return this.xeroProvider;
      case 'quickbooks':
        return this.quickbooksProvider;
      case 'tally':
        return this.tallyProvider;
      default:
        throw new BadRequestException({
          code: 'UNKNOWN_PROVIDER',
          message: 'Unknown accounting provider',
        });
    }
  }
}
