import { createHash } from 'crypto';
import { BadRequestException } from '@nestjs/common';

export type BankTransferRail = 'nacha' | 'sepa' | 'bacs' | 'beftn';

export interface BankRailBatchItem {
  employeeNumber: string;
  employeeName: string;
  accountNumber: string;
  routingOrSortCode?: string;
  amount: string;
  transactionReference?: string | null;
}

export interface BankRailExportInput {
  rail: BankTransferRail;
  referenceNumber: string;
  companyName: string;
  currency: string;
  effectiveDate: string; // YYYY-MM-DD
  items: BankRailBatchItem[];
}

export interface BankRailExportOutput {
  rail: BankTransferRail;
  filename: string;
  mimeType: string;
  content: string;
  sha256: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function padRight(value: string, len: number, fill = ' '): string {
  return value.slice(0, len).padEnd(len, fill);
}

function padLeft(value: string, len: number, fill = '0'): string {
  return value.slice(0, len).padStart(len, fill);
}

function toCents(amount: string): number {
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function buildNachaAch(input: BankRailExportInput): string {
  const yymmdd = input.effectiveDate.replace(/-/g, '').slice(2, 8) || '261216';
  const hhmm = '1200';
  const companyId = padLeft(
    input.referenceNumber.replace(/[^A-Z0-9]/gi, '').slice(0, 10) || '1234567890',
    10,
    '0',
  );
  const origDfi = '02100002';

  // Record 1: File Header (94 chars)
  const fileHeader =
    '101' +
    ' 021000021' +
    padLeft(companyId, 10, ' ') +
    yymmdd +
    hhmm +
    'A094101' +
    padRight('MONO-HR BANK RAIL', 23) +
    padRight(input.companyName.toUpperCase(), 23) +
    padRight(input.referenceNumber, 8);

  // Record 5: Batch Header (94 chars)
  const batchHeader =
    '5220' +
    padRight(input.companyName.toUpperCase(), 16) +
    padRight('PAYROLL DISBURSEMENT', 20) +
    companyId +
    'PPD' +
    padRight('PAYROLL', 10) +
    yymmdd +
    yymmdd +
    '   1' +
    origDfi +
    '0000001';

  let totalCents = 0;
  let entryHash = 0;
  const entryLines: string[] = [];

  input.items.forEach((item, index) => {
    const cents = toCents(item.amount);
    totalCents += cents;
    const routing = padLeft((item.routingOrSortCode || '021000021').replace(/\D/g, ''), 9);
    const rdfi8 = routing.slice(0, 8);
    entryHash += Number(rdfi8) || 0;
    const acct = padRight(item.accountNumber.replace(/\s+/g, '') || '0000000000', 17);
    const trace = origDfi + padLeft(String(index + 1), 7);

    const entry =
      '622' +
      routing +
      acct +
      padLeft(String(cents), 10) +
      padRight(item.employeeNumber || String(index + 1), 15) +
      padRight(item.employeeName.toUpperCase(), 22) +
      '  0' +
      trace;
    entryLines.push(entry);
  });

  const hash10 = padLeft(String(entryHash % 10_000_000_000), 10);
  const totalCentsStr = padLeft(String(totalCents), 12);

  // Record 8: Batch Control
  const batchControl =
    '8220' +
    padLeft(String(entryLines.length), 6) +
    hash10 +
    padLeft('0', 12) +
    totalCentsStr +
    companyId +
    padRight('', 25) +
    origDfi +
    '0000001';

  const totalRecords = 4 + entryLines.length;
  const blockCount = Math.ceil(totalRecords / 10);

  // Record 9: File Control
  const fileControl =
    '9000001' +
    padLeft(String(blockCount), 6) +
    padLeft(String(entryLines.length), 8) +
    hash10 +
    padLeft('0', 12) +
    totalCentsStr +
    padRight('', 39);

  return [fileHeader, batchHeader, ...entryLines, batchControl, fileControl].join('\n');
}

function buildSepaPain001Xml(input: BankRailExportInput): string {
  const totalAmount = input.items
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
    .toFixed(2);
  const createdAt = `${input.effectiveDate}T09:00:00Z`;
  const currency = input.currency || 'EUR';

  const txXml = input.items
    .map((item, idx) => {
      const endToEndId = `${input.referenceNumber}-${idx + 1}`;
      const iban = item.accountNumber.replace(/\s+/g, '') || 'DE89370400440532013000';
      return [
        '      <CdtTrfTxInf>',
        '        <PmtId>',
        `          <EndToEndId>${escapeXml(endToEndId)}</EndToEndId>`,
        '        </PmtId>',
        '        <Amt>',
        `          <InstdAmt Ccy="${escapeXml(currency)}">${Number(item.amount).toFixed(2)}</InstdAmt>`,
        '        </Amt>',
        '        <Cdtr>',
        `          <Nm>${escapeXml(item.employeeName)}</Nm>`,
        '        </Cdtr>',
        '        <CdtrAcct>',
        '          <Id>',
        `            <IBAN>${escapeXml(iban)}</IBAN>`,
        '          </Id>',
        '        </CdtrAcct>',
        '        <RmtInf>',
        `          <Ustrd>${escapeXml(`Salary ${input.referenceNumber}`)}</Ustrd>`,
        '        </RmtInf>',
        '      </CdtTrfTxInf>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">',
    '  <CstmrCdtTrfInitn>',
    '    <GrpHdr>',
    `      <MsgId>${escapeXml(input.referenceNumber)}</MsgId>`,
    `      <CreDtTm>${escapeXml(createdAt)}</CreDtTm>`,
    `      <NbOfTxs>${input.items.length}</NbOfTxs>`,
    `      <CtrlSum>${totalAmount}</CtrlSum>`,
    '      <InitgPty>',
    `        <Nm>${escapeXml(input.companyName)}</Nm>`,
    '      </InitgPty>',
    '    </GrpHdr>',
    '    <PmtInf>',
    `      <PmtInfId>${escapeXml(input.referenceNumber)}-PMT</PmtInfId>`,
    '      <PmtMtd>TRF</PmtMtd>',
    `      <NbOfTxs>${input.items.length}</NbOfTxs>`,
    `      <CtrlSum>${totalAmount}</CtrlSum>`,
    `      <ReqdExctnDt>${escapeXml(input.effectiveDate)}</ReqdExctnDt>`,
    '      <Dbtr>',
    `        <Nm>${escapeXml(input.companyName)}</Nm>`,
    '      </Dbtr>',
    txXml,
    '    </PmtInf>',
    '  </CstmrCdtTrfInitn>',
    '</Document>',
  ].join('\n');
}

function buildBacsCsv(input: BankRailExportInput): string {
  const header = [
    'Beneficiary Name',
    'Sort Code',
    'Account Number',
    'Amount',
    'Currency',
    'Payment Reference',
    'Transaction Code',
  ];
  const rows = [header.map(escapeCsvCell).join(',')];
  for (const item of input.items) {
    rows.push(
      [
        item.employeeName,
        item.routingOrSortCode || '00-00-00',
        item.accountNumber,
        Number(item.amount).toFixed(2),
        input.currency || 'GBP',
        `${input.referenceNumber}/${item.employeeNumber || 'EMP'}`,
        '99',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return rows.join('\n');
}

function buildBeftnCsv(input: BankRailExportInput): string {
  const header = [
    'Batch Reference',
    'Employee ID',
    'Beneficiary Name',
    'Bank Routing Number',
    'Bank Account Number',
    'Currency',
    'Amount',
    'Payment Purpose',
    'Effective Date',
  ];
  const rows = [header.map(escapeCsvCell).join(',')];
  for (const item of input.items) {
    rows.push(
      [
        input.referenceNumber,
        item.employeeNumber,
        item.employeeName,
        item.routingOrSortCode || '',
        item.accountNumber,
        input.currency || 'BDT',
        Number(item.amount).toFixed(2),
        'SALARY',
        input.effectiveDate,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return rows.join('\n');
}

export function generateBankRailExport(
  input: BankRailExportInput,
): BankRailExportOutput {
  const base = input.referenceNumber.toLowerCase();
  let content: string;
  let filename: string;
  let mimeType: string;

  switch (input.rail) {
    case 'nacha':
      content = buildNachaAch(input);
      filename = `${base}-nacha.ach`;
      mimeType = 'text/plain; charset=utf-8';
      break;
    case 'sepa':
      content = buildSepaPain001Xml(input);
      filename = `${base}-sepa-pain001.xml`;
      mimeType = 'application/xml; charset=utf-8';
      break;
    case 'bacs':
      content = buildBacsCsv(input);
      filename = `${base}-bacs.csv`;
      mimeType = 'text/csv; charset=utf-8';
      break;
    case 'beftn':
      content = buildBeftnCsv(input);
      filename = `${base}-beftn.csv`;
      mimeType = 'text/csv; charset=utf-8';
      break;
    default:
      throw new BadRequestException({
        code: 'UNSUPPORTED_BANK_RAIL',
        message: `Unsupported bank transfer rail: ${String(input.rail)}`,
      });
  }

  const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');
  return {
    rail: input.rail,
    filename,
    mimeType,
    content,
    sha256,
  };
}
