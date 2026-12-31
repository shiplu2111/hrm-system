export type FeaturePhaseStatus = 'live' | 'coming_soon';

export interface FeatureDetailBlock {
  id: string;
  title: string;
  description: string;
  phaseStatus: FeaturePhaseStatus;
  phaseLabel: string;
  bullets: readonly string[];
  imageSlot: {
    badge: string;
    caption: string;
    previewLines: readonly string[];
  };
}

export interface FeaturePageSpec {
  slug: 'payroll' | 'attendance' | 'leave' | 'recruitment' | 'self-service' | 'reports' | 'workflows';
  title: string;
  shortTitle: string;
  eyebrow: string;
  headline: string;
  summary: string;
  phaseStatus: FeaturePhaseStatus;
  phaseBadge: string;
  phaseNotice?: string;
  moduleRefs: string;
  whoItIsFor: {
    heading: string;
    audience: string;
    outcomes: readonly string[];
  };
  blocks: readonly FeatureDetailBlock[];
  relatedSlugs: readonly ('payroll' | 'attendance' | 'leave' | 'recruitment' | 'self-service' | 'reports' | 'workflows')[];
  cta: {
    eyebrow: string;
    title: string;
    description: string;
    primaryLabel: string;
    secondaryLabel: string;
  };
}

export const featuresEn = {
  overview: {
    metaTitle: 'Product Features Overview — HR, Attendance & Payroll',
    metaDescription:
      'Explore live HR, Bangladesh-compliant payroll, attendance, leave, self-service, reporting, recruitment, and workflow automation modules.',
    eyebrow: 'Modular HR & Payroll Platform',
    title: 'Every Module Built Around Country Compliance & Financial Control',
    subtitle:
      'Run core HR, offline & geofence attendance, leave, Bangladesh-compliant payroll, recruitment, and multi-step approval workflows in one unified workspace.',
    liveGroupHeading: 'Core HR, Attendance, Leave & Payroll',
    liveGroupSubtitle: 'Included across all production workspaces from day one.',
    upcomingGroupHeading: 'Talent Lifecycle & Workflow Automation',
    upcomingGroupSubtitle: 'Recruitment, onboarding, offboarding, and multi-step approval workflows connected to Employee Core.',
    badgeLive: 'Available Now',
    badgeComingSoon: 'Included Suite',
    exploreFeatureCta: 'Explore feature details',
    previewRoadmapCta: 'Explore feature details',
    cta: {
      eyebrow: 'See MONO-HR in Action',
      title: 'Explore how core modules connect from clock-in to locked payroll.',
      description:
        'Apply for our 90-day Early Access pilot or schedule a walkthrough tailored to your country and workforce.',
      primaryLabel: 'Join Early Access',
      secondaryLabel: 'Book a demo',
    },
  },
  detail: {
    breadcrumbHome: 'Home',
    breadcrumbFeatures: 'Features',
    whoItIsForEyebrow: 'Who It Is For',
    relatedHeading: 'Related Features',
    relatedSubtitle: 'Explore connected modules across the MONO-HR platform.',
    imageSlotPendingPrefix: 'UI Screenshot Slot',
    imageSlotLivePrefix: 'Live Product View',
    comingSoonBannerTitle: 'Extended Platform Module',
    liveStatusPill: 'Live Module',
    comingSoonPill: 'Included Module',
  },
  pages: {
    payroll: {
      slug: 'payroll',
      title: 'Payroll & Statutory Tax',
      shortTitle: 'Payroll',
      eyebrow: 'Payroll Engine',
      headline: 'Deterministic Payroll Processing, Statutory Tax, Simulation & Full Audit Trail',
      summary:
        'Run multi-frequency payroll with effective-dated country tax brackets, preview net pay before committing, generate payslips and bank files, and lock finalized runs with a complete audit trail.',
      phaseStatus: 'live',
      phaseBadge: 'Available Now',
      moduleRefs: '',
      whoItIsFor: {
        heading: 'Built for payroll officers, finance leads, and business owners',
        audience:
          'Teams running weekly, fortnightly, semi-monthly, or monthly payroll across one or multiple jurisdictions who need reproducible calculations and strict financial locks.',
        outcomes: [
          'Eliminate manual tax-slab spreadsheet lookups across pay cycles.',
          'Catch anomalies with what-if simulation before final approval.',
          'Preserve historical payroll integrity whenever tax laws update.',
        ],
      },
      blocks: [
        {
          id: 'tax-brackets',
          title: 'Country-Configurable Tax Engine & Brackets',
          description:
            'Resolve income tax slabs, rebates, minimum tax rules, and social security defaults through the effective-dated hierarchy from Country and State down to Employee Tax Profiles.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Supports country tax years, statutory tax slabs, and rebates.',
            'Generates employee tax certificates and statutory filing reports.',
            'Effective-dated rule versions keep prior runs untouched when rates change.',
          ],
          imageSlot: {
            badge: 'Live Module · Tax Engine',
            caption: 'Tax slab & country rule version configuration view',
            previewLines: [],
          },
        },
        {
          id: 'simulation-pipeline',
          title: 'What-If Simulation & Multi-Stage Approval Flow',
          description:
            'Preview net pay across the entire run without committing ledger changes, then move runs smoothly through Draft → Calculated → Under Review → Approved → Finalized → Paid.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Pre-commit payroll simulation compares gross, deductions, and net totals.',
            'Pulls approved attendance, overtime, leave deductions, and salary structures automatically.',
            'Supports retroactive adjustments and payroll reconciliation workflows.',
          ],
          imageSlot: {
            badge: 'Live Module · Payroll Simulator',
            caption: 'Payroll calculation review & variance check interface',
            previewLines: [],
          },
        },
        {
          id: 'payslips-payments',
          title: 'Payslip Generation & Bank Payment Batches',
          description:
            'Automatically generate itemized payslips and bank transfer files once payroll is finalized, with delivery across PDF, email, and employee self-service.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Itemized earnings, deductions, and gross/net breakdown per employee.',
            'Bank transfer batch file generation with transaction reference tracking.',
            'Dedicated final settlement payslips for resignation or termination.',
          ],
          imageSlot: {
            badge: 'Live Module · Payslips & Runs',
            caption: 'Employee payslip preview & payment batch status screen',
            previewLines: [],
          },
        },
        {
          id: 'audit-lock',
          title: 'Finalization Locks & Immutable Payroll Audit Trail',
          description:
            'Once finalized, payroll runs freeze completely. Every modification or post-finalization adjustment is recorded with actor, reason, old/new diffs, and IP/timestamp.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Finalized rows are strictly immutable; corrections create linked adjustment records.',
            'Every create, update, or deletion on payroll tables writes to audit logs.',
            'Masks sensitive bank account and tax ID numbers in read views.',
          ],
          imageSlot: {
            badge: 'Live Module · Audit Trail',
            caption: 'Append-only payroll audit diff viewer',
            previewLines: [],
          },
        },
        {
          id: 'formula-builder',
          title: 'Visual Formula Builder, Loans & Benefits Administration',
          description:
            'Configurable formula builder for custom conditional pay logic, automated employee loan recovery, and Provident Fund / benefit enrollment.',
          phaseStatus: 'live',
          phaseLabel: 'Live',
          bullets: [
            'Visual conditional formula chain editor.',
            'Loan & salary advance installment schedules linked to payroll.',
            'Superannuation / Provident Fund & health/life benefit enrollment tracking.',
          ],
          imageSlot: {
            badge: 'Live Module · Formula & Loans',
            caption: 'Visual payroll formula builder, benefits & loan recovery',
            previewLines: [],
          },
        },
      ],
      relatedSlugs: ['attendance', 'leave', 'reports'],
      cta: {
        eyebrow: 'Ready for Reproducible Payroll',
        title: 'Run your next payroll cycle with simulation previews and locked audit trails.',
        description: 'Apply for our 90-day Early Access pilot or schedule a payroll walkthrough for your team.',
        primaryLabel: 'Join Early Access',
        secondaryLabel: 'Book a demo',
      },
    },
    attendance: {
      slug: 'attendance',
      title: 'Attendance & Roster',
      shortTitle: 'Attendance',
      eyebrow: 'Attendance & Sync',
      headline: 'Offline-First Mobile Clock-In, GPS Geofencing & Shift Roster Scheduling',
      summary:
        'Capture accurate working hours across offices, factories, and field sites—even offline—with break tracking, overtime caps, shift swaps, and device verification.',
      phaseStatus: 'live',
      phaseBadge: 'Available Now',
      moduleRefs: '',
      whoItIsFor: {
        heading: 'Built for operations managers, shift supervisors, and distributed crews',
        audience:
          'Businesses managing fixed, rotating, or overnight shifts as well as field employees working in areas with unreliable cellular or Wi-Fi connectivity.',
        outcomes: [
          'Never lose clock-in punches when staff lose connectivity.',
          'Prevent buddy punching and out-of-zone clock-ins with geofencing & device binding.',
          'Feed verified regular hours, breaks, and overtime straight into payroll.',
        ],
      },
      blocks: [
        {
          id: 'offline-clockin',
          title: 'Offline-First Mobile Clock-In & Break Management',
          description:
            'Employees punch in/out and log lunch or custom breaks without internet access. Client-generated UUIDs guarantee idempotent syncing without duplicate rows.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Supports offline-first mobile, web portal, and CSV attendance import.',
            'Tracks gross vs net working hours across lunch and custom breaks.',
            'Handles missed-punch regularization and attendance correction approvals.',
          ],
          imageSlot: {
            badge: 'Live Module · Daily Attendance',
            caption: 'Attendance log & sync-status review screen',
            previewLines: [],
          },
        },
        {
          id: 'geofencing-security',
          title: 'GPS Geofencing & Authorized Device Binding',
          description:
            'Define office or site coordinates with custom radius thresholds to warn or block out-of-zone punches, paired with registered employee device controls.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Location radius policies block or flag out-of-zone clock-in attempts.',
            'Device registration tracks approved mobile hardware and flags multiple-device logins.',
            'Admins can revoke compromised devices immediately.',
          ],
          imageSlot: {
            badge: 'Live Module · Geofence & Devices',
            caption: 'Branch geofence radius & registered devices panel',
            previewLines: [],
          },
        },
        {
          id: 'shift-roster',
          title: 'Shift Master & Multi-Pattern Roster Scheduling',
          description:
            'Configure fixed, rotating, night, split, flexible, and overnight shifts with custom grace periods, minimum hours, and employee shift-swap requests.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Assign employees to shifts by date and work location.',
            'Configurable late, early-leave, break, and weekend rules per shift.',
            'Built-in shift swap workflows and automated schedule change notifications.',
          ],
          imageSlot: {
            badge: 'Live Module · Shift Roster',
            caption: 'Weekly employee shift roster & swap approval view',
            previewLines: [],
          },
        },
        {
          id: 'overtime-rules',
          title: 'Automated Overtime Detection & Rate Multipliers',
          description:
            'Detect overtime automatically against shift schedules or route manual overtime claims through manager approvals with configurable caps.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Separate overtime multipliers for weekday, weekend, holiday, and night hours.',
            'Enforce maximum overtime limits/caps by policy.',
            'Approved overtime hours pass cleanly into payroll calculation.',
          ],
          imageSlot: {
            badge: 'Live Module · Overtime Rules',
            caption: 'Overtime policy & approval queue view',
            previewLines: [],
          },
        },
        {
          id: 'timesheets-phase2',
          title: 'Project & Task Timesheets (Billable vs Non-Billable)',
          description:
            'Track project and task hours across teams with billable utilization splits and bulk timesheet approval queues.',
          phaseStatus: 'live',
          phaseLabel: 'Live',
          bullets: [
            'Log start/end time and breaks against specific projects and tasks.',
            'Separate billable vs non-billable totals per employee and project.',
            'Bulk approve or reject up to 100 entries with mandatory rejection reasons.',
          ],
          imageSlot: {
            badge: 'Live Module · Project Timesheets',
            caption: 'Project timesheet & approval queue overview',
            previewLines: [],
          },
        },
      ],
      relatedSlugs: ['self-service', 'payroll', 'leave'],
      cta: {
        eyebrow: 'Accurate Time & Shift Tracking',
        title: 'Capture every shift and field punch reliably—online or offline.',
        description: 'Join Early Access for a 90-day pilot or request a guided demo of mobile geofencing.',
        primaryLabel: 'Join Early Access',
        secondaryLabel: 'Book a demo',
      },
    },
    leave: {
      slug: 'leave',
      title: 'Leave & Holidays',
      shortTitle: 'Leave & Holidays',
      eyebrow: 'Leave Management',
      headline: 'Configurable Leave Policies, Accruals & Country Holiday Calendars',
      summary:
        'Automate annual, sick, parental, and custom leave entitlements with carry-forward rules, multi-step approvals, and branch-level holiday calendars.',
      phaseStatus: 'live',
      phaseBadge: 'Available Now',
      moduleRefs: '',
      whoItIsFor: {
        heading: 'Built for HR managers, department heads, and multi-region teams',
        audience:
          'Organizations operating across countries or states that need accurate accrual math, probation restrictions, and local public holiday inheritance.',
        outcomes: [
          'Replace manual spreadsheet leave balances with live policy-driven calculations.',
          'Prevent scheduling conflicts with country, state, and branch holiday calendars.',
          'Sync approved unpaid leave directly into monthly payroll deductions.',
        ],
      },
      blocks: [
        {
          id: 'leave-policies',
          title: 'Leave Types, Accruals, Carry-Forward & Encashment',
          description:
            'Define Annual, Sick, Personal, Unpaid, Maternity/Paternity, Compassionate, or custom leave types with granular accrual and probation rules.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Supports monthly, yearly, or on-hire accrual schedules.',
            'Configure carry-forward caps, expiry windows, half-day leave, and negative balance limits.',
            'Enforce probation period restrictions and final-settlement leave encashment.',
          ],
          imageSlot: {
            badge: 'Live Module · Leave Policies',
            caption: 'Leave type & accrual policy configuration screen',
            previewLines: [],
          },
        },
        {
          id: 'leave-approvals',
          title: 'Multi-Step Leave Requests & Balance Previews',
          description:
            'Employees preview their exact available balance before applying, while requests route cleanly through manager and HR approval chains.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Configurable multi-step routing: Employee → Manager → HR.',
            'Real-time balance preview prevents over-booking during application.',
            'Instant notifications on request submission, approval, or rejection.',
          ],
          imageSlot: {
            badge: 'Live Module · Leave Approvals',
            caption: 'Manager leave approval queue & balance summary',
            previewLines: [],
          },
        },
        {
          id: 'holiday-calendars',
          title: 'Layered Country, State, Company & Branch Holiday Calendars',
          description:
            'Inherit statutory public holidays from country and state/province templates while adding company-wide or branch-specific holidays and overrides.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Supports Country, State/Province, Company, and Branch holiday scopes.',
            'Allow employee-specific calendar overrides where shift patterns require.',
            'Automatically excludes holidays from deducted leave days and triggers holiday OT rates.',
          ],
          imageSlot: {
            badge: 'Live Module · Holiday Calendar',
            caption: 'Multi-level holiday calendar configuration',
            previewLines: [],
          },
        },
        {
          id: 'leave-payroll-sync',
          title: 'Leave Balance Reporting & Payroll Deduction Sync',
          description:
            'Export leave utilization and remaining balances at any point in time, and reflect approved unpaid leave automatically inside payroll calculation.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Unpaid leave days flow straight into payroll deductions without re-entry.',
            'Track department leave balances, pending requests, and encashment liabilities.',
            'Full audit history of manual balance adjustments and approvals.',
          ],
          imageSlot: {
            badge: 'Live Module · Leave Balances',
            caption: 'Leave balance tracking & unpaid deduction summary',
            previewLines: [],
          },
        },
      ],
      relatedSlugs: ['attendance', 'self-service', 'payroll'],
      cta: {
        eyebrow: 'Streamlined Time Off',
        title: 'Automate leave accruals and holiday rules across every branch.',
        description: 'Try MONO-HR in our 90-day Early Access pilot or talk with our team about your holiday calendar setup.',
        primaryLabel: 'Join Early Access',
        secondaryLabel: 'Book a demo',
      },
    },
    recruitment: {
      slug: 'recruitment',
      title: 'Recruitment & Onboarding',
      shortTitle: 'Recruitment & Onboarding',
      eyebrow: 'Talent & Lifecycle',
      headline: 'Applicant Tracking, Multi-Round Interviews & Automated Onboarding Checklists',
      summary:
        'Connect job requisitions, interview scoring, offer approvals, and role-based onboarding/offboarding checklists directly to Employee Core.',
      phaseStatus: 'live',
      phaseBadge: 'Available Now',
      phaseNotice: '',
      moduleRefs: '',
      whoItIsFor: {
        heading: 'Designed for HR teams, internal recruiters, and hiring managers',
        audience:
          'Growing companies replacing fragmented spreadsheets and email hiring threads with structured requisition approvals and automated day-one onboarding.',
        outcomes: [
          'Convert approved candidates straight into active employee records without retyping data.',
          'Track required onboarding documents, policy acceptances, and asset handovers.',
          'Handle structured offboarding clearances, asset returns, and final settlement.',
        ],
      },
      blocks: [
        {
          id: 'job-requisitions-ats',
          title: 'Job Requisitions & Candidate Pipeline',
          description:
            'Publish open requisitions tied to departments and vacant org-chart positions, store parsed CVs, and screen applicants in a centralized database.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Job requisition, position, and description templates.',
            'Candidate database, application tracking, and CV/resume storage.',
            'Screening stages integrated with RBAC recruiter permissions.',
          ],
          imageSlot: {
            badge: 'Live Module · ATS Pipeline',
            caption: 'Job requisition & candidate pipeline workspace',
            previewLines: [],
          },
        },
        {
          id: 'interviews-offers',
          title: 'Multi-Round Interviews, Scoring & Offer Conversion',
          description:
            'Coordinate Technical, HR, and Management interview rounds with structured scoring, generate offer letters for approval, and convert hires into employee profiles.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Structured multi-round interview scheduling, scorecards, and feedback.',
            'Offer letter generation and approval workflow routing.',
            'One-click Candidate → Employee conversion on hire.',
          ],
          imageSlot: {
            badge: 'Live Module · Interviews & Offers',
            caption: 'Interview scoring & offer approval workflow',
            previewLines: [],
          },
        },
        {
          id: 'onboarding-checklists',
          title: 'Automated Onboarding Checklists & Document Verification',
          description:
            'Apply company checklist templates automatically on hire to track required document uploads, verification workflows, policy acceptances, and IT provisioning.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Configurable checklist templates with start-date-based due offsets.',
            'Supports document collection, policy acceptance, asset provisioning, and manual tasks.',
            'Links documents already on file automatically and tracks completion progress.',
          ],
          imageSlot: {
            badge: 'Live Module · Onboarding Tracker',
            caption: 'Employee onboarding checklist & document verification',
            previewLines: [],
          },
        },
        {
          id: 'offboarding-assets',
          title: 'Structured Offboarding, Asset Return & Final Settlement',
          description:
            'Automate clearance steps when resignations or terminations occur, tracking company asset returns, access revocation, exit interviews, and final settlement lines.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Asset register tracks laptops, phones, SIMs, and ID cards through handover and return.',
            'Revokes portal accounts and refresh tokens cleanly upon exit.',
            'Generates final settlement adjustments (including gratuity & leave encashment) without mutating past runs.',
          ],
          imageSlot: {
            badge: 'Live Module · Offboarding & Assets',
            caption: 'Offboarding clearance, asset register & settlement calculation',
            previewLines: [],
          },
        },
      ],
      relatedSlugs: ['self-service', 'workflows', 'reports'],
      cta: {
        eyebrow: 'Streamlined Hiring to Exit',
        title: 'Run recruitment, onboarding, and full & final settlement in one workspace.',
        description:
          'Apply for our 90-day Early Access pilot or book a guided walkthrough of ATS and lifecycle checklists.',
        primaryLabel: 'Join Early Access',
        secondaryLabel: 'Book a demo',
      },
    },
    'self-service': {
      slug: 'self-service',
      title: 'Employee Self-Service & Mobile App',
      shortTitle: 'Self-Service & Mobile',
      eyebrow: 'Employee Self-Service',
      headline: 'Web "My Space" & Native Mobile App for Every Employee',
      summary:
        'Give employees instant access to clock in/out offline, view their 14-day roster, check leave balances, and download payslips without emailing HR.',
      phaseStatus: 'live',
      phaseBadge: 'Available Now',
      moduleRefs: '',
      whoItIsFor: {
        heading: 'Built for employees, frontline shift staff, and lean HR teams',
        audience:
          'Organizations wanting to eliminate repetitive HR inquiries for payslips, shift times, and leave balances across both desktop and mobile.',
        outcomes: [
          'Employees reach clock-in/out within one tap on mobile—even offline.',
          'Strict role scoping keeps employee logins restricted exclusively to My Space.',
          'Instant PDF payslips and live leave balance previews reduce HR admin tickets.',
        ],
      },
      blocks: [
        {
          id: 'mobile-app-clockin',
          title: 'One-Tap Mobile Clock-In, Breaks & Offline Sync',
          description:
            'Purpose-built native mobile experience allowing field and shift workers to punch in/out and log breaks offline with SQLite queueing and idempotent server sync.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Persistent visibility of offline vs synced queue status.',
            'Scoped JWT session authentication and registered device binding protect employee access.',
            'Push reminders for shift start, break end, clock-out, and roster updates.',
          ],
          imageSlot: {
            badge: 'Live Module · Mobile Self-Service',
            caption: 'Responsive mobile employee self-service view & quick leave portal',
            previewLines: [],
          },
        },
        {
          id: 'my-space-portal',
          title: '"My Space" Web Self-Service & 14-Day Roster',
          description:
            'Inside the unified web app, employees land directly on My Space (/my) with today’s shift, clock-in controls, upcoming holidays, and a 14-day roster view.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Enforced data_scope = own isolates employee views from admin screens.',
            'View next 14 days of assigned shifts and submit shift-swap requests.',
            'Submit attendance correction requests and overtime claims online.',
          ],
          imageSlot: {
            badge: 'Live Module · My Space ESS',
            caption: 'Employee My Space roster & shift-swap self-service view',
            previewLines: [],
          },
        },
        {
          id: 'payslips-leave-ess',
          title: 'Payslip Downloads, Tax Docs & Leave Applications',
          description:
            'Employees download itemized monthly payslips and tax documents anytime, and submit or cancel leave requests against real-time balance previews.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Live leave balance preview updates as dates are selected.',
            'Download historical PDF payslips and annual tax certificates.',
            'Profile update requests and employee document upload.',
          ],
          imageSlot: {
            badge: 'Live Module · Employee Payslips',
            caption: 'Employee self-service finalized payslip archive',
            previewLines: [],
          },
        },
        {
          id: 'ess-phase2-extras',
          title: 'Self-Service Expense Claims & Help Center Tickets',
          description:
            'Built-in employee self-service tools for receipt uploads, expense reimbursement, support ticketing, and Help Center guides.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Submit expense claims with PDF/JPG/PNG receipts up to 10 MB.',
            'Browse published company/platform Help Center guides.',
            'Open and track employee support tickets directly inside My Space.',
          ],
          imageSlot: {
            badge: 'Live Module · Expense & Support',
            caption: 'Employee expense claims & support desk inside My Space',
            previewLines: [],
          },
        },
      ],
      relatedSlugs: ['attendance', 'leave', 'payroll'],
      cta: {
        eyebrow: 'Empower Every Employee',
        title: 'Give your workforce self-service clarity on desktop and mobile.',
        description: 'Join our 90-day Early Access pilot or book a demo to see My Space and mobile clock-in.',
        primaryLabel: 'Join Early Access',
        secondaryLabel: 'Book a demo',
      },
    },
    reports: {
      slug: 'reports',
      title: 'Reports & Dashboards',
      shortTitle: 'Reports & Dashboards',
      eyebrow: 'Analytics & Governance',
      headline: 'Payroll Registers, Attendance Exception Reports & Role-Based Dashboards',
      summary:
        'Monitor real-time headcount, pending approvals, payroll costs, and attendance exceptions—with scheduled report delivery and standard CSV/Excel exports.',
      phaseStatus: 'live',
      phaseBadge: 'Available Now',
      moduleRefs: '',
      whoItIsFor: {
        heading: 'Built for HR directors, finance analysts, and branch managers',
        audience:
          'Decision-makers who need clean operational visibility today alongside exportable payroll registers and variance reports for accounting and statutory filing.',
        outcomes: [
          'Spot late arrivals, absences, and pending approvals at a glance on the Admin Dashboard.',
          'Reconcile month-over-month payroll variance before finalizing a pay cycle.',
          'Automate weekly or monthly report subscriptions via email.',
        ],
      },
      blocks: [
        {
          id: 'admin-dashboard',
          title: 'Real-Time Operational & Payroll Dashboards',
          description:
            'Actionable overview cards showing active headcount, employees on leave, absent or late today, working now, pending payroll runs, and upcoming document expiries.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Admin metrics respect each user’s RBAC role and branch/team data scope.',
            'Highlights pending approvals and expiring passports/contracts proactively.',
            'Dedicated Employee Dashboard view inside My Space for personal shifts and leave.',
          ],
          imageSlot: {
            badge: 'Live Module · Admin Dashboard',
            caption: 'Admin operational summary & pending approvals dashboard',
            previewLines: [],
          },
        },
        {
          id: 'payroll-reports',
          title: 'Payroll Registers, Variance & Statutory Tax Reports',
          description:
            'Run itemized payroll registers, department/cost-centre salary summaries, earning/deduction breakdowns, overtime summaries, and period-over-period variance reports.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Covers payroll register, salary summary, tax, overtime, variance, and payment reports.',
            'Export clean CSV/Excel templates across every major entity.',
            'Schedule recurring weekly or monthly email report deliveries.',
          ],
          imageSlot: {
            badge: 'Live Module · Payroll Runs',
            caption: 'Payroll runs pipeline & finalized summary screen',
            previewLines: [],
          },
        },
        {
          id: 'attendance-hr-reports',
          title: 'Attendance Exception & HR Workforce Analytics',
          description:
            'Track daily/monthly attendance, late arrivals, early departures, break compliance, turnover, new hires, terminations, and department summaries.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Daily & monthly attendance, overtime, break, and exception reports.',
            'HR headcount, turnover, demographics, and probation-ending tracking.',
            'Bulk Excel/CSV import/export validation for employee and attendance records.',
          ],
          imageSlot: {
            badge: 'Live Module · Reports Hub',
            caption: 'Payroll, attendance & HR analytics report hub',
            previewLines: [],
          },
        },
        {
          id: 'accounting-gl-phase2',
          title: 'Multi-Provider Accounting & Cost-Centre GL Sync',
          description:
            'Xero OAuth, QuickBooks Online OAuth, Tally XML/HTTP sync, and GL Journal CSV exports are all live.',
          phaseStatus: 'live',
          phaseLabel: 'Live',
          bullets: [
            'Live today: Xero OAuth, QuickBooks Online OAuth 2.0, Tally ERP/Prime XML/HTTP sync, and GL Journal CSV export.',
            'Cost-centre GL account mappings with automated balanced journal generation on payroll finalization.',
            'Retry queue for failed journal deliveries with full sync status audit trail.',
          ],
          imageSlot: {
            badge: '[LIVE · ACCOUNTING & GL SYNC]',
            caption: 'Xero, QuickBooks Online, and Tally ERP/Prime connector hub',
            previewLines: ['Status: Live (Xero, QuickBooks Online, Tally ERP/Prime)', 'Scope: Accounting / GL Integration'],
          },
        },
      ],
      relatedSlugs: ['payroll', 'attendance', 'workflows'],
      cta: {
        eyebrow: 'Audit-Ready Visibility',
        title: 'Turn attendance and payroll records into clean decision-ready reports.',
        description: 'Join our 90-day Early Access pilot or book a demo to explore reporting exports.',
        primaryLabel: 'Join Early Access',
        secondaryLabel: 'Book a demo',
      },
    },
    workflows: {
      slug: 'workflows',
      title: 'Workflows & Approvals',
      shortTitle: 'Workflows & Approvals',
      eyebrow: 'Approval Automation',
      headline: 'Visual Multi-Step Approval Workflow Builder & Conditional Routing',
      summary:
        'Configure custom approval chains across leave, WFH, attendance regularization, expenses, timesheets, contracts, and hiring—with amount-based escalation.',
      phaseStatus: 'live',
      phaseBadge: 'Available Now',
      phaseNotice: '',
      moduleRefs: '',
      whoItIsFor: {
        heading: 'Designed for multi-branch enterprises and finance controllers',
        audience:
          'Organizations requiring conditional multi-tier sign-offs (for example, escalating high-value claims to Company Owners or routing by named role) without custom code.',
        outcomes: [
          'Build 1–10 step approval chains visually per module.',
          'Route conditionally based on requester reporting lines, named roles, or claim thresholds.',
          'Lock active request paths against mid-flight workflow edits for audit integrity.',
        ],
      },
      blocks: [
        {
          id: 'visual-workflow-builder',
          title: 'Visual Drag-and-Drop Workflow Builder',
          description:
            'Configure ordered 1–10 step approval chains assigning approvers dynamically by manager, manager’s manager, or any tenant role.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Supports manager, skip-level manager, and role-based step targets.',
            'Self-approval strictly prevented server-side across queues.',
            'Every workflow definition change is audit-logged under settings.',
          ],
          imageSlot: {
            badge: 'Live Module · Workflow Builder',
            caption: 'Multi-step visual approval builder configuration',
            previewLines: [],
          },
        },
        {
          id: 'conditional-amount-routing',
          title: 'Amount-Triggered & Module-Specific Escalation',
          description:
            'Define conditional steps that activate automatically when amounts cross configured thresholds—such as adding Company Owner sign-off above limit.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Amount triggers and conditional step inclusion for expense claims.',
            'Supports Leave, WFH, Timesheets, Contract Renewals, Job Requisitions, Offers, and Reviews.',
            'Built-in default fallback routes ensure no submission is ever orphaned.',
          ],
          imageSlot: {
            badge: 'Live Module · Conditional Routing',
            caption: 'Amount-triggered conditional escalation rules',
            previewLines: [],
          },
        },
        {
          id: 'immutable-flight-paths',
          title: 'Snapshot Isolation for In-Flight Requests',
          description:
            'Requests preserve the exact approval chain active when submitted, so editing company workflow rules never disrupts pending requests.',
          phaseStatus: 'live',
          phaseLabel: 'Live Module',
          bullets: [
            'Submitted items retain their original step snapshot cleanly.',
            'Workflows with historical requests protect audit history from accidental deletion.',
            'Mandatory rejection reasons communicated clearly to requesters.',
          ],
          imageSlot: {
            badge: 'Live Module · Audit Snapshots',
            caption: 'Approval timeline & immutable step snapshot viewer',
            previewLines: [],
          },
        },
      ],
      relatedSlugs: ['leave', 'payroll', 'recruitment'],
      cta: {
        eyebrow: 'Configurable Multi-Step Governance',
        title: 'Automate every approval path with full auditability.',
        description:
          'Apply for our 90-day Early Access pilot or book a demo to review your department and finance sign-off workflows.',
        primaryLabel: 'Join Early Access',
        secondaryLabel: 'Book a demo',
      },
    },
  } satisfies Record<string, FeaturePageSpec>,
} as const;
