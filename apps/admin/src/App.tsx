import {
  AuthProvider,
  ForcedPasswordChangePage,
  PortalLoginPage,
  useAuth,
} from '@hrm/portal-ui';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/context/ThemeContext';
import { CompanyProvider } from '@/context/CompanyContext';
import { LocalizationProvider } from '@/context/LocalizationContext';
import { TenantProvider } from '@/context/TenantContext';
import { NavProvider } from '@/context/NavContext';
import { AppShell } from '@/components/layout/AppShell';
import { TenantSetupGate } from '@/components/setup/TenantSetupGate';
import { MaintenancePage } from '@/pages/MaintenancePage';
import { useSystemStatus } from '@/hooks/useSystemStatus';
import { DashboardPage } from '@/pages/DashboardPage';
import { MyDashboardPage } from '@/pages/my/MyDashboardPage';
import { MyProfilePage } from '@/pages/my/MyProfilePage';
import { MyDocumentsPage } from '@/pages/my/MyDocumentsPage';
import { MyDirectoryPage } from '@/pages/my/MyDirectoryPage';
import { MyAttendancePage } from '@/pages/my/MyAttendancePage';
import { MyLeavePage } from '@/pages/my/MyLeavePage';
import { MyRosterPage } from '@/pages/my/MyRosterPage';
import { MyTimesheetsPage } from '@/pages/my/MyTimesheetsPage';
import { MyPayslipsPage } from '@/pages/my/MyPayslipsPage';
import { MyExpensesPage } from '@/pages/my/MyExpensesPage';
import { MyNotificationsPage } from '@/pages/my/MyNotificationsPage';
import { MyHelpPage } from '@/pages/my/MyHelpPage';
import { CompanyProfilePage } from '@/pages/org/CompanyProfilePage';
import { DepartmentsPage } from '@/pages/org/DepartmentsPage';
import { DesignationsPage } from '@/pages/org/DesignationsPage';
import { JobLevelsPage } from '@/pages/org/JobLevelsPage';
import { EmploymentTypesPage } from '@/pages/org/EmploymentTypesPage';
import { TeamsPage } from '@/pages/org/TeamsPage';
import { CostCentresPage } from '@/pages/org/CostCentresPage';
import { OrgChartPage } from '@/pages/org/OrgChartPage';
import { RolesPage } from '@/pages/rbac/RolesPage';
import { EmployeeDirectoryPage } from '@/pages/people/EmployeeDirectoryPage';
import { EmployeeProfilePage } from '@/pages/people/EmployeeProfilePage';
import { LifecycleEventsPage } from '@/pages/people/LifecycleEventsPage';
import { ContractsPage } from '@/pages/people/ContractsPage';
import { ContractDetailPage } from '@/pages/people/ContractDetailPage';
import { ContractExpiryAlertsPage } from '@/pages/people/ContractExpiryAlertsPage';
import { RecruitmentPage } from '@/pages/people/RecruitmentPage';
import { JobRequisitionsPage } from '@/pages/people/JobRequisitionsPage';
import { InterviewSchedulePage } from '@/pages/people/InterviewSchedulePage';
import { CandidateProfilePage } from '@/pages/people/CandidateProfilePage';
import { OfferLetterPage } from '@/pages/people/OfferLetterPage';
import { OnboardingPage } from '@/pages/people/OnboardingPage';
import { OnboardingTemplatesPage } from '@/pages/people/OnboardingTemplatesPage';
import { EmployeeOnboardingPage } from '@/pages/people/EmployeeOnboardingPage';
import { OffboardingPage } from '@/pages/people/OffboardingPage';
import { EmployeeOffboardingPage } from '@/pages/people/EmployeeOffboardingPage';
import { DocumentTypesPage } from '@/pages/people/DocumentTypesPage';
import { EmployeeDocumentsPage } from '@/pages/people/EmployeeDocumentsPage';
import { CustomFieldBuilderPage } from '@/pages/people/CustomFieldBuilderPage';
import { AttendancePage } from '@/pages/attendance/AttendancePage';
import { RegularizationPage } from '@/pages/attendance/RegularizationPage';
import { ShiftsPage } from '@/pages/attendance/ShiftsPage';
import { RosterPage } from '@/pages/attendance/RosterPage';
import { ShiftSwapPage } from '@/pages/attendance/ShiftSwapPage';
import { LeaveTypesPage } from '@/pages/attendance/LeaveTypesPage';
import { LeaveRequestsPage } from '@/pages/attendance/LeaveRequestsPage';
import { LeaveBalancePage } from '@/pages/attendance/LeaveBalancePage';
import { HolidayCalendarPage } from '@/pages/attendance/HolidayCalendarPage';
import { OvertimePage } from '@/pages/attendance/OvertimePage';
import { OTRulesPage } from '@/pages/attendance/OTRulesPage';
import { TimesheetPage } from '@/pages/attendance/TimesheetPage';
import { TimesheetApprovalsPage } from '@/pages/attendance/TimesheetApprovalsPage';
import { GeofencePage } from '@/pages/attendance/GeofencePage';
import { WfhRequestsPage } from '@/pages/attendance/WfhRequestsPage';
import { DevicesPage } from '@/pages/attendance/DevicesPage';
import { AttendanceMethodsPage } from '@/pages/attendance/AttendanceMethodsPage';
import { PayrollPeriodsPage } from '@/pages/payroll/PayrollPeriodsPage';
import { PayrollPeriodPage } from '@/pages/payroll/PayrollPeriodPage';
import { PaySchedulePage } from '@/pages/payroll/PaySchedulePage';
import { SalaryComponentsPage } from '@/pages/payroll/SalaryComponentsPage';
import { SalaryStructurePage } from '@/pages/payroll/SalaryStructurePage';
import { FormulaBuilderPage } from '@/pages/payroll/FormulaBuilderPage';
import { PayslipPage } from '@/pages/payroll/PayslipPage';
import { PayrollSimulationPage } from '@/pages/payroll/PayrollSimulationPage';
import { PaymentBatchPage } from '@/pages/payroll/PaymentBatchPage';
import { TaxProfilesPage } from '@/pages/payroll/TaxProfilesPage';
import { BenefitsPage } from '@/pages/payroll/BenefitsPage';
import { BenefitPlansPage } from '@/pages/payroll/BenefitPlansPage';
import { BenefitEnrollmentsPage } from '@/pages/payroll/BenefitEnrollmentsPage';
import { SuperannuationSettingsPage } from '@/pages/payroll/SuperannuationSettingsPage';
import { LoansPage } from '@/pages/payroll/LoansPage';
import { LoanDetailPage } from '@/pages/payroll/LoanDetailPage';
import { ExpensesPage } from '@/pages/payroll/ExpensesPage';
import { ExpenseClaimDetailPage } from '@/pages/payroll/ExpenseClaimDetailPage';
import { ExpenseCategoriesPage } from '@/pages/payroll/ExpenseCategoriesPage';
import { BillingPage } from '@/pages/billing/BillingPage';
import { AssetManagementPage } from '@/pages/operations/AssetManagementPage';
import { AccountingIntegrationPage } from '@/pages/operations/AccountingIntegrationPage';
import { AccountingConnectionsPage } from '@/pages/operations/AccountingConnectionsPage';
import { ChartOfAccountsMappingPage } from '@/pages/operations/ChartOfAccountsMappingPage';
import { GlExportStatusPage } from '@/pages/operations/GlExportStatusPage';
import { HelpCenterPage } from '@/pages/support/HelpCenterPage';
import {
  KnowledgeBaseAdminPage,
} from '@/pages/support/KnowledgeBaseAdminPage';
import { SupportTicketsPage } from '@/pages/support/SupportTicketsPage';
import { ReviewResultsPage } from '@/pages/talent/ReviewResultsPage';
import { Feedback360Page } from '@/pages/talent/Feedback360Page';
import { KpiGoalsPage } from '@/pages/talent/KpiGoalsPage';
import { ReviewCyclesPage } from '@/pages/talent/ReviewCyclesPage';
import { PerformanceAssessmentsPage } from '@/pages/talent/PerformanceAssessmentsPage';
import { TrainingCertificationsPage } from '@/pages/talent/TrainingCertificationsPage';
import { TrainingSkillMatrixPage } from '@/pages/talent/TrainingSkillMatrixPage';
import { TrainingCatalogPage } from '@/pages/talent/TrainingCatalogPage';
import { TrainingAttendancePage } from '@/pages/talent/TrainingAttendancePage';
import { EmployeeRelationsPage } from '@/pages/talent/EmployeeRelationsPage';
import { EmployeeEngagementPage } from '@/pages/talent/EmployeeEngagementPage';
import { HealthSafetyPage } from '@/pages/talent/HealthSafetyPage';
import { HealthSafetyIncidentDetailPage } from '@/pages/talent/HealthSafetyIncidentDetailPage';
import { ContractorInvoicesPage } from '@/pages/talent/ContractorInvoicesPage';
import { ContractorPaymentTermsPage } from '@/pages/talent/ContractorPaymentTermsPage';
import { VendorContractorPage } from '@/pages/talent/VendorContractorPage';
import { ReportsHubPage } from '@/pages/reports/ReportsHubPage';
import { ReportsPage } from '@/pages/reports/ReportsPage';
import { WorkflowBuilderPage } from '@/pages/settings/WorkflowBuilderPage';
import { WorkflowDefinitionsPage } from '@/pages/settings/WorkflowDefinitionsPage';
import { SettingsHubPage } from '@/pages/settings/SettingsHubPage';
import { ApiKeysPage } from '@/pages/settings/ApiKeysPage';
import { WebhooksPage } from '@/pages/settings/WebhooksPage';
import { CurrencySettingsPage } from '@/pages/settings/CurrencySettingsPage';
import { LocalizationSettingsPage } from '@/pages/settings/LocalizationSettingsPage';
import { AuditLogPage } from '@/pages/settings/AuditLogPage';

function PageRoutes() {
  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />

      <Route path="/my" element={<MyDashboardPage />} />
      <Route path="/my/profile" element={<MyProfilePage />} />
      <Route path="/my/documents" element={<MyDocumentsPage />} />
      <Route path="/my/directory" element={<MyDirectoryPage />} />
      <Route path="/my/attendance" element={<MyAttendancePage />} />
      <Route path="/my/leave" element={<MyLeavePage />} />
      <Route path="/my/wfh" element={<WfhRequestsPage mode="employee" />} />
      <Route path="/my/roster" element={<MyRosterPage />} />
      <Route path="/my/timesheets" element={<MyTimesheetsPage />} />
      <Route path="/my/payslips" element={<MyPayslipsPage />} />
      <Route path="/my/expenses" element={<MyExpensesPage />} />
      <Route path="/my/notifications" element={<MyNotificationsPage />} />
      <Route path="/my/help" element={<MyHelpPage />} />

      <Route path="/employees/directory" element={<EmployeeDirectoryPage />} />
      <Route path="/employees/lifecycle" element={<LifecycleEventsPage />} />
      <Route path="/employees/contracts" element={<ContractsPage />} />
      <Route path="/employees/contracts/expiry-alerts" element={<ContractExpiryAlertsPage />} />
      <Route path="/employees/contracts/:contractId" element={<ContractDetailPage />} />
      <Route path="/employees/recruitment" element={<RecruitmentPage />} />
      <Route path="/employees/recruitment/requisitions" element={<JobRequisitionsPage />} />
      <Route path="/employees/recruitment/interviews" element={<InterviewSchedulePage />} />
      <Route
        path="/employees/recruitment/candidates/:applicationId"
        element={<CandidateProfilePage />}
      />
      <Route
        path="/employees/recruitment/offer-letter/:applicationId"
        element={<OfferLetterPage />}
      />
      <Route path="/employees/onboarding" element={<OnboardingPage />} />
      <Route path="/employees/onboarding/templates" element={<OnboardingTemplatesPage />} />
      <Route path="/employees/offboarding" element={<OffboardingPage />} />
      <Route path="/employees/document-types" element={<DocumentTypesPage />} />
      <Route path="/employees/documents" element={<EmployeeDocumentsPage />} />
      <Route path="/employees/custom-fields" element={<CustomFieldBuilderPage />} />
      <Route path="/employees/:employeeId" element={<EmployeeProfilePage />} />
      <Route path="/employees/:employeeId/onboarding" element={<EmployeeOnboardingPage />} />
      <Route path="/employees/:employeeId/offboarding" element={<EmployeeOffboardingPage />} />

      <Route path="/organization/profile" element={<CompanyProfilePage />} />
      <Route path="/organization/departments" element={<DepartmentsPage />} />
      <Route path="/organization/designations" element={<DesignationsPage />} />
      <Route path="/organization/job-levels" element={<JobLevelsPage />} />
      <Route path="/organization/employment-types" element={<EmploymentTypesPage />} />
      <Route path="/organization/teams" element={<TeamsPage />} />
      <Route path="/organization/cost-centres" element={<CostCentresPage />} />
      <Route path="/organization/chart" element={<OrgChartPage />} />

      <Route path="/attendance/daily" element={<AttendancePage />} />
      <Route path="/attendance/regularization" element={<RegularizationPage />} />
      <Route path="/attendance/shifts" element={<ShiftsPage />} />
      <Route path="/attendance/roster" element={<RosterPage />} />
      <Route path="/attendance/shift-swap" element={<ShiftSwapPage />} />
      <Route path="/attendance/overtime" element={<OvertimePage />} />
      <Route path="/attendance/ot-rules" element={<OTRulesPage />} />
      <Route path="/attendance/timesheets" element={<TimesheetPage />} />
      <Route path="/attendance/timesheets/approvals" element={<TimesheetApprovalsPage />} />
      <Route path="/attendance/geofence" element={<GeofencePage />} />
      <Route path="/attendance/wfh" element={<WfhRequestsPage mode="admin" />} />
      <Route path="/attendance/devices" element={<DevicesPage />} />
      <Route path="/attendance/methods" element={<AttendanceMethodsPage />} />

      <Route path="/leave/types" element={<LeaveTypesPage />} />
      <Route path="/leave/requests" element={<LeaveRequestsPage />} />
      <Route path="/leave/balances" element={<LeaveBalancePage />} />
      <Route path="/leave/holidays" element={<HolidayCalendarPage />} />

      <Route path="/payroll/runs" element={<PayrollPeriodsPage />} />
      <Route path="/payroll/runs/:periodId" element={<PayrollPeriodPage />} />
      <Route path="/payroll/schedules" element={<PaySchedulePage />} />
      <Route path="/payroll/salary-components" element={<SalaryComponentsPage />} />
      <Route path="/payroll/salary-structures" element={<SalaryStructurePage />} />
      <Route path="/payroll/formulas" element={<FormulaBuilderPage />} />
      <Route path="/payroll/payslips" element={<PayslipPage />} />
      <Route path="/payroll/simulation" element={<PayrollSimulationPage />} />
      <Route path="/payroll/payment-batches" element={<PaymentBatchPage />} />
      <Route path="/payroll/tax-profiles" element={<TaxProfilesPage />} />
      <Route path="/payroll/benefits" element={<BenefitsPage />} />
      <Route path="/payroll/benefits/plans" element={<BenefitPlansPage />} />
      <Route path="/payroll/benefits/enrollments" element={<BenefitEnrollmentsPage />} />
      <Route path="/payroll/superannuation" element={<SuperannuationSettingsPage />} />
      <Route path="/payroll/loans" element={<LoansPage />} />
      <Route path="/payroll/loans/:loanId" element={<LoanDetailPage />} />
      <Route path="/payroll/expenses" element={<ExpensesPage />} />
      <Route path="/payroll/expenses/categories" element={<ExpenseCategoriesPage />} />
      <Route path="/payroll/expenses/:claimId" element={<ExpenseClaimDetailPage />} />

      <Route path="/billing" element={<BillingPage />} />
      <Route path="/operations/assets" element={<AssetManagementPage />} />
      <Route path="/operations/accounting" element={<AccountingIntegrationPage />} />
      <Route path="/operations/accounting/connections" element={<AccountingConnectionsPage />} />
      <Route path="/operations/accounting/mapping" element={<ChartOfAccountsMappingPage />} />
      <Route path="/operations/accounting/exports" element={<GlExportStatusPage />} />
      <Route path="/support/help" element={<HelpCenterPage />} />
      <Route path="/support/knowledge-base" element={<KnowledgeBaseAdminPage />} />
      <Route path="/support/tickets" element={<SupportTicketsPage />} />

      <Route path="/talent/performance" element={<ReviewResultsPage />} />
      <Route path="/talent/performance/feedback" element={<Feedback360Page />} />
      <Route path="/talent/performance/goals" element={<KpiGoalsPage />} />
      <Route path="/talent/performance/cycles" element={<ReviewCyclesPage />} />
      <Route path="/talent/performance/assessments" element={<PerformanceAssessmentsPage />} />
      <Route path="/talent/training" element={<Navigate to="/talent/training/catalog" replace />} />
      <Route path="/talent/training/catalog" element={<TrainingCatalogPage />} />
      <Route path="/talent/training/sessions" element={<TrainingAttendancePage />} />
      <Route path="/talent/training/certifications" element={<TrainingCertificationsPage />} />
      <Route path="/talent/training/skills" element={<TrainingSkillMatrixPage />} />
      <Route path="/talent/employee-relations" element={<EmployeeRelationsPage />} />
      <Route path="/talent/cases" element={<Navigate to="/talent/employee-relations" replace />} />
      <Route path="/cases" element={<Navigate to="/talent/employee-relations" replace />} />
      <Route path="/talent/engagement" element={<EmployeeEngagementPage defaultTab="announcements" />} />
      <Route path="/talent/engagement/surveys" element={<EmployeeEngagementPage defaultTab="surveys" />} />
      <Route path="/talent/engagement/kudos" element={<EmployeeEngagementPage defaultTab="kudos" />} />
      <Route path="/engagement" element={<Navigate to="/talent/engagement" replace />} />
      <Route path="/announcements" element={<Navigate to="/talent/engagement" replace />} />
      <Route path="/surveys" element={<Navigate to="/talent/engagement/surveys" replace />} />
      <Route path="/kudos" element={<Navigate to="/talent/engagement/kudos" replace />} />
      <Route path="/talent/health-safety" element={<HealthSafetyPage />} />
      <Route path="/talent/health-safety/incidents/:incidentId" element={<HealthSafetyIncidentDetailPage />} />
      <Route path="/health-safety" element={<Navigate to="/talent/health-safety" replace />} />
      <Route path="/talent/vendors-contractors" element={<VendorContractorPage />} />
      <Route
        path="/talent/vendors-contractors/payment-terms"
        element={<ContractorPaymentTermsPage />}
      />
      <Route path="/talent/vendors-contractors/invoices" element={<ContractorInvoicesPage />} />
      <Route path="/contractors" element={<Navigate to="/talent/vendors-contractors" replace />} />
      <Route
        path="/contractor-payment-terms"
        element={<Navigate to="/talent/vendors-contractors/payment-terms" replace />}
      />
      <Route
        path="/contractor-invoices"
        element={<Navigate to="/talent/vendors-contractors/invoices" replace />}
      />

      <Route path="/reports" element={<ReportsPage />} />
      <Route path="/reports/scheduled" element={<ReportsHubPage />} />
      <Route path="/reports/import" element={<ReportsHubPage />} />
      <Route path="/reports/export" element={<ReportsHubPage />} />

      <Route path="/settings" element={<SettingsHubPage />} />
      <Route path="/settings/notifications" element={<SettingsHubPage />} />
      <Route path="/settings/workflows" element={<WorkflowDefinitionsPage />} />
      <Route path="/settings/workflows/new" element={<WorkflowBuilderPage />} />
      <Route path="/settings/workflows/:definitionId" element={<WorkflowBuilderPage />} />
      <Route path="/settings/security" element={<SettingsHubPage />} />
      <Route path="/settings/audit-log" element={<AuditLogPage />} />
      <Route path="/settings/integrations" element={<SettingsHubPage />} />
      <Route path="/settings/api-keys" element={<ApiKeysPage />} />
      <Route path="/settings/webhooks" element={<WebhooksPage />} />
      <Route path="/settings/currency" element={<CurrencySettingsPage />} />
      <Route path="/settings/localization" element={<LocalizationSettingsPage />} />
      <Route path="/settings/backup" element={<SettingsHubPage />} />
      <Route path="/settings/general" element={<SettingsHubPage />} />
      <Route path="/settings/roles" element={<RolesPage />} />
      <Route path="/settings/permission-matrix" element={<RolesPage />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function AdminApp() {
  const { isAuthenticated, login, logout, user, changePassword } = useAuth();
  const { status, refetch } = useSystemStatus();

  if (status?.status === 'active') {
    return <MaintenancePage status={status} onRetry={refetch} />;
  }

  if (!isAuthenticated) {
    return <PortalLoginPage portal="admin" onLogin={login} />;
  }

  if (user?.mustChangePassword) {
    return (
      <ForcedPasswordChangePage
        email={user.email}
        onSubmit={changePassword}
        onSignOut={logout}
      />
    );
  }

  return (
    <TenantProvider>
      <CompanyProvider>
        <LocalizationProvider>
          <TenantSetupGate onLogout={logout}>
            <BrowserRouter>
              <NavProvider>
                <AppShell onLogout={logout}>
                  <PageRoutes />
                </AppShell>
              </NavProvider>
            </BrowserRouter>
          </TenantSetupGate>
        </LocalizationProvider>
      </CompanyProvider>
    </TenantProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider portal="admin">
        <AdminApp />
      </AuthProvider>
    </ThemeProvider>
  );
}
