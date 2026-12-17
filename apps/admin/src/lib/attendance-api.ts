import type {
  AttendanceCaptureInput,
  AttendanceCapturePolicyRecord,
  AttendanceCorrectionStatus,
  AttendanceDayRecord,
  AttendanceDeviceRecord,
  AttendanceDevicesListResponse,
  AttendanceDeviceStatus,
  AttendanceDeviceType,
  AttendancePhase,
  CompanyAttendanceCorrectionItem,
  CompanyOvertimePolicyRecord,
  CreateAttendanceDeviceRequest,
  CreateWfhRequestInput,
  ReviewWfhRequestInput,
  UpdateAttendanceCapturePolicyRequest,
  UpdateAttendanceDeviceRequest,
  UpdateCompanyOvertimePolicyRequest,
  WfhRequestRecord,
  WfhRequestStatus,
} from '@hrm/shared-types';
import { tenantApiRequest } from './tenant-api-client';

export function getAttendanceToday(
  employeeId: string,
  date?: string,
): Promise<AttendanceDayRecord> {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  return tenantApiRequest<AttendanceDayRecord>(
    `/employees/${employeeId}/attendance/today${query}`,
  );
}

export function clockIn(
  employeeId: string,
  input: AttendanceCaptureInput = {},
): Promise<AttendanceDayRecord> {
  return tenantApiRequest<AttendanceDayRecord>(
    `/employees/${employeeId}/attendance/clock-in`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function clockOut(
  employeeId: string,
  input: AttendanceCaptureInput = {},
): Promise<AttendanceDayRecord> {
  return tenantApiRequest<AttendanceDayRecord>(
    `/employees/${employeeId}/attendance/clock-out`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function breakStart(
  employeeId: string,
  input: AttendanceCaptureInput = {},
): Promise<AttendanceDayRecord> {
  return tenantApiRequest<AttendanceDayRecord>(
    `/employees/${employeeId}/attendance/break-start`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function breakEnd(
  employeeId: string,
  input: AttendanceCaptureInput = {},
): Promise<AttendanceDayRecord> {
  return tenantApiRequest<AttendanceDayRecord>(
    `/employees/${employeeId}/attendance/break-end`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}h ${m}m`;
}

export { formatMinutes as formatAttendanceMinutes };

export interface BreakItemInput {
  startAt: string;
  endAt?: string | null;
}

export interface AttendanceCorrectionInput {
  date: string;
  clockInAt?: string | null;
  clockOutAt?: string | null;
  status?: string;
  reason: string;
  breaks?: BreakItemInput[];
}

export interface AttendanceCorrectionRecord {
  id: string;
  date: string;
  reason: string;
  status: string;
  kind: string;
  originalValues: {
    clockInAt?: string | null;
    clockOutAt?: string | null;
    status?: string | null;
    source?: string | null;
    breaks?: Array<{ id?: string; startAt: string; endAt: string | null }>;
  };
  requestedClockInAt: string | null;
  requestedClockOutAt: string | null;
  requestedStatus: string | null;
  requestedBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewComment: string | null;
  createdAt: string;
}

export interface AttendanceCorrectionResponse {
  attendance: AttendanceDayRecord;
  correction: AttendanceCorrectionRecord;
}

export function correctAttendance(
  employeeId: string,
  input: AttendanceCorrectionInput,
): Promise<AttendanceCorrectionResponse> {
  return tenantApiRequest<AttendanceCorrectionResponse>(
    `/employees/${employeeId}/attendance/correct`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function getAttendanceCorrections(
  employeeId: string,
  date?: string,
): Promise<AttendanceCorrectionRecord[]> {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  return tenantApiRequest<AttendanceCorrectionRecord[]>(
    `/employees/${employeeId}/attendance/corrections${query}`,
  );
}

export interface DailyAttendanceRow {
  employee: {
    id: string;
    employeeNumber: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    department: { id: string; name: string } | null;
    designation: { id: string; title: string } | null;
    employmentStatus: string;
  };
  attendance: {
    id: string | null;
    employeeId: string;
    date: string;
    clockInAt: string | null;
    clockOutAt: string | null;
    status: string;
    source: string | null;
    shift: {
      id: string;
      name: string;
      startTime: string;
      endTime: string;
      breakMinutes: number;
      graceMinutes: number;
      standardMinutes: number;
    };
    breaks: Array<{ id: string; startAt: string; endAt: string | null }>;
    metrics: {
      grossMinutes: number;
      breakMinutes: number;
      netMinutes: number;
      standardMinutes: number;
      overtimeMinutes: number;
      isLate: boolean;
      lateMinutes: number;
      isEarlyLeave: boolean;
      earlyLeaveMinutes: number;
      phase: AttendancePhase;
    };
  };
}

export interface DailyAttendanceKpis {
  totalStaff: number;
  present: number;
  late: number;
  earlyLeave: number;
  onBreak: number;
  absent: number;
  onLeave: number;
}

export interface CompanyDailyAttendanceResponse {
  date: string;
  kpis: DailyAttendanceKpis;
  rows: DailyAttendanceRow[];
}

export function getCompanyDailyAttendance(
  companyId: string,
  date?: string,
): Promise<CompanyDailyAttendanceResponse> {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  return tenantApiRequest<CompanyDailyAttendanceResponse>(
    `/companies/${companyId}/attendance/daily${query}`,
  );
}

export function listCompanyCorrections(
  companyId: string,
  status?: AttendanceCorrectionStatus,
): Promise<CompanyAttendanceCorrectionItem[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return tenantApiRequest<CompanyAttendanceCorrectionItem[]>(
    `/companies/${companyId}/attendance/corrections${query}`,
  );
}

export function approveAttendanceCorrection(
  correctionId: string,
  comment?: string,
): Promise<CompanyAttendanceCorrectionItem> {
  return tenantApiRequest<CompanyAttendanceCorrectionItem>(
    `/attendance/corrections/${correctionId}/approve`,
    { method: 'POST', body: JSON.stringify(comment ? { comment } : {}) },
  );
}

export function rejectAttendanceCorrection(
  correctionId: string,
  comment?: string,
): Promise<CompanyAttendanceCorrectionItem> {
  return tenantApiRequest<CompanyAttendanceCorrectionItem>(
    `/attendance/corrections/${correctionId}/reject`,
    { method: 'POST', body: JSON.stringify(comment ? { comment } : {}) },
  );
}

export function listAttendanceDevices(
  companyId: string,
  params?: {
    deviceType?: AttendanceDeviceType;
    status?: AttendanceDeviceStatus;
    search?: string;
  },
): Promise<AttendanceDevicesListResponse> {
  const qs = new URLSearchParams();
  if (params?.deviceType) qs.set('deviceType', params.deviceType);
  if (params?.status) qs.set('status', params.status);
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return tenantApiRequest<AttendanceDevicesListResponse>(
    `/companies/${companyId}/attendance-devices${suffix}`,
  );
}

export function createAttendanceDevice(
  companyId: string,
  input: CreateAttendanceDeviceRequest,
): Promise<AttendanceDeviceRecord> {
  return tenantApiRequest<AttendanceDeviceRecord>(
    `/companies/${companyId}/attendance-devices`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateAttendanceDevice(
  companyId: string,
  deviceId: string,
  input: UpdateAttendanceDeviceRequest,
): Promise<AttendanceDeviceRecord> {
  return tenantApiRequest<AttendanceDeviceRecord>(
    `/companies/${companyId}/attendance-devices/${deviceId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function pingAttendanceDeviceHeartbeat(
  companyId: string,
  deviceId: string,
): Promise<AttendanceDeviceRecord> {
  return tenantApiRequest<AttendanceDeviceRecord>(
    `/companies/${companyId}/attendance-devices/${deviceId}/heartbeat`,
    { method: 'POST' },
  );
}

export interface BiometricIngestResult {
  deviceId: string;
  processedCount: number;
  createdCount: number;
  updatedCount: number;
  skippedDuplicates: number;
  anomalyCount: number;
  unmatchedEmployees: string[];
}

export function ingestBiometricDevicePunches(
  companyId: string,
  deviceId: string,
  input: {
    punches?: Array<{
      employeeNumber?: string;
      employeeId?: string;
      punchTime: string;
      punchType?: 'in' | 'out' | 'auto';
      localId?: string;
    }>;
    zktecoRaw?: string;
  },
): Promise<BiometricIngestResult> {
  return tenantApiRequest<BiometricIngestResult>(
    `/companies/${companyId}/attendance-devices/${deviceId}/ingest-punches`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function deleteAttendanceDevice(
  companyId: string,
  deviceId: string,
): Promise<{ id: string; deleted: boolean }> {
  return tenantApiRequest<{ id: string; deleted: boolean }>(
    `/companies/${companyId}/attendance-devices/${deviceId}`,
    { method: 'DELETE' },
  );
}

export function getAttendanceCapturePolicy(
  companyId: string,
): Promise<AttendanceCapturePolicyRecord> {
  return tenantApiRequest<AttendanceCapturePolicyRecord>(
    `/companies/${companyId}/attendance-capture-policy`,
  );
}

export function updateAttendanceCapturePolicy(
  companyId: string,
  input: UpdateAttendanceCapturePolicyRequest,
): Promise<AttendanceCapturePolicyRecord> {
  return tenantApiRequest<AttendanceCapturePolicyRecord>(
    `/companies/${companyId}/attendance-capture-policy`,
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function getCompanyOvertimePolicy(
  companyId: string,
  asOf?: string,
): Promise<CompanyOvertimePolicyRecord> {
  const query = asOf ? `?asOf=${encodeURIComponent(asOf)}` : '';
  return tenantApiRequest<CompanyOvertimePolicyRecord>(
    `/companies/${companyId}/overtime-policy${query}`,
  );
}

export function updateCompanyOvertimePolicy(
  companyId: string,
  input: UpdateCompanyOvertimePolicyRequest,
): Promise<CompanyOvertimePolicyRecord> {
  return tenantApiRequest<CompanyOvertimePolicyRecord>(
    `/companies/${companyId}/overtime-policy`,
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function resetCompanyOvertimePolicy(
  companyId: string,
): Promise<CompanyOvertimePolicyRecord> {
  return tenantApiRequest<CompanyOvertimePolicyRecord>(
    `/companies/${companyId}/overtime-policy`,
    { method: 'DELETE' },
  );
}

export function listEmployeeWfhRequests(
  employeeId: string,
): Promise<WfhRequestRecord[]> {
  return tenantApiRequest<WfhRequestRecord[]>(
    `/employees/${employeeId}/wfh-requests`,
  );
}

export function createEmployeeWfhRequest(
  employeeId: string,
  input: CreateWfhRequestInput,
): Promise<WfhRequestRecord> {
  return tenantApiRequest<WfhRequestRecord>(
    `/employees/${employeeId}/wfh-requests`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function cancelEmployeeWfhRequest(
  employeeId: string,
  requestId: string,
): Promise<WfhRequestRecord> {
  return tenantApiRequest<WfhRequestRecord>(
    `/employees/${employeeId}/wfh-requests/${requestId}/cancel`,
    { method: 'PATCH' },
  );
}

export function listCompanyWfhRequests(
  companyId: string,
  status?: WfhRequestStatus,
): Promise<WfhRequestRecord[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return tenantApiRequest<WfhRequestRecord[]>(
    `/companies/${companyId}/wfh-requests${qs}`,
  );
}

export function reviewCompanyWfhRequest(
  companyId: string,
  requestId: string,
  input: ReviewWfhRequestInput,
): Promise<WfhRequestRecord> {
  return tenantApiRequest<WfhRequestRecord>(
    `/companies/${companyId}/wfh-requests/${requestId}/review`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}
