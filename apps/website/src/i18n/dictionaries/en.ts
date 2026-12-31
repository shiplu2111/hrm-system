import { blogEn } from './blog.en';
import { changelogEn } from './changelog.en';
import { companyEn } from './company.en';
import { countriesEn } from './countries.en';
import { customersEn } from './customers.en';
import { featuresEn } from './features.en';
import { helpEn } from './help.en';
import { integrationsEn } from './integrations.en';
import { leadsEn } from './leads.en';
import { legalEn } from './legal.en';
import { loginEn } from './login.en';
import { pricingEn } from './pricing.en';
import { securityEn } from './security.en';
import { signupEn } from './signup.en';
import { solutionsEn } from './solutions.en';
import { statusEn } from './status.en';

export const en = {
  brand: {
    monogram: 'HR',
    namePrefix: 'MONO',
    nameSuffix: '-HR',
    fullName: 'MONO-HR',
    platformName: 'MONO-HR SaaS Platform',
    tagline:
      'Bangladesh-first HR, offline-capable attendance, and Bangladesh-compliant payroll (NBR Tax, PF, Gratuity & Labour Act OT) engineered for accuracy and auditability.',
  },
  a11y: {
    skipToContent: 'Skip to main content',
    expandFaq: 'Expand answer',
    collapseFaq: 'Collapse answer',
    primaryNavigation: 'Primary navigation',
    mobileNavigation: 'Mobile navigation',
    footerNavigation: 'Footer navigation',
    legalNavigation: 'Legal links',
    openMenu: 'Open navigation menu',
    closeMenu: 'Close navigation menu',
    toggleSubmenu: 'Toggle {{label}} menu',
    homeLink: 'MONO-HR home',
    selectLanguage: 'Select language',
    selectCurrency: 'Select billing currency',
  },
  meta: {
    defaultTitle: 'MONO-HR — Bangladesh-First HR, Attendance & Compliant Payroll',
    titleTemplate: '%s | MONO-HR',
    description:
      'Simplify HR, offline & geofence attendance, leave approvals, and Bangladesh-compliant payroll (NBR Income Tax, Provident Fund, Gratuity, Festival Bonus & BLA Overtime). Join the 90-day Early Access Pilot.',
    keywords:
      'HRMS Bangladesh,Payroll Software Bangladesh,NBR Income Tax Payroll,Provident Fund Gratuity Bangladesh,Attendance Tracking,Offline Attendance,Early Access HR Software',
    author: 'MONO-HR Platform Team',
    ogTitle: 'MONO-HR — Bangladesh-First HR, Attendance & Compliant Payroll',
    ogDescription:
      'Simplify HR, field attendance, leave, and Bangladesh-compliant payroll in one portal. Apply for our 90-day Early Access Pilot.',
    twitterTitle: 'MONO-HR — Bangladesh-First HR & Compliant Payroll',
    showcaseTitle: 'Marketing Design System & Component Showcase',
    showcaseDescription:
      'Marketing UI token layer, typography scale, spacing rhythm, and core reusable components built on top of DESIGN_SYSTEM.md.',
    notFoundTitle: 'Page Not Found (404)',
    notFoundDescription: 'The page you requested could not be found on MONO-HR.',
  },
  nav: {
    product: 'Product',
    solutions: 'Solutions',
    pricing: 'Pricing',
    blog: 'Blog',
    resources: 'Resources',
    company: 'Company',
    logIn: 'Log in',
    startFreeTrial: 'Join Early Access',
    differentiators: 'Differentiators',
    architecture: 'Architecture',
    systemStatus: 'System Status',
    componentsShowcase: 'Design System',
    signIn: 'Sign In',
    clientPortal: 'Client Portal',
    superAdmin: 'Super Admin',
    productMenu: {
      overviewTitle: 'Core Capabilities',
      overviewItems: {
        featuresOverview: {
          title: 'Features Overview',
          description: 'Explore all HR, attendance, and payroll capabilities in one workspace.',
        },
        payroll: {
          title: 'Bangladesh-Compliant Payroll & Tax',
          description: 'NBR income tax, Provident Fund, Gratuity, Festival Bonus, 2.0× BLA OT & audit trails.',
        },
        attendance: {
          title: 'Attendance & Roster',
          description: 'Geofenced shifts and offline-first mobile clock-in with idempotent sync.',
        },
        leave: {
          title: 'Leave & Holidays',
          description: 'Effective-dated accrual policies and country public holiday calendars.',
        },
      },
      platformTitle: 'Platform & Self-Service',
      platformItems: {
        selfService: {
          title: 'Employee Self-Service & Mobile',
          description: 'Payslips, leave balances, and shift schedules on web, iOS, and Android.',
        },
        reports: {
          title: 'Reports & Dashboards',
          description: 'Payroll variance summaries, headcount metrics, and GL exports.',
        },
        recruitment: {
          title: 'Recruitment & Onboarding',
          description: 'Applicant tracking and digital pre-boarding checklists.',
          badge: 'Live',
        },
        workflows: {
          title: 'Workflows & Approvals',
          description: 'Configurable multi-step routing for leave, overtime, and payroll runs.',
          badge: 'Live',
        },
      },
      callout: {
        title: 'Inspect Component Architecture',
        description: 'Review the design tokens and marketing UI kit built on DESIGN_SYSTEM.md.',
        cta: 'View UI Showcase',
      },
    },
    solutionsMenu: {
      countriesTitle: 'By Country Compliance',
      countriesItems: {
        allCountries: {
          title: 'All Supported Countries',
          description: 'Explore active countries, currencies, pay frequencies, and statutory items.',
        },
        complianceFramework: {
          title: 'Statutory Guides (Help Center)',
          description: 'Review current country tax rules, social security, and legal references.',
        },
      },
      teamsTitle: 'By Workforce & Trust',
      teamsItems: {
        smallBusiness: {
          title: 'Small Business',
          description: 'Excel/CSV employee import, automated leave, and reproducible monthly payroll.',
        },
        growingTeams: {
          title: 'Growing Teams',
          description: 'Nested departments, job grades, lifecycle tracking, and scoped manager RBAC.',
        },
        multiBranch: {
          title: 'Multi-Branch Organizations',
          description: 'State rules, branch holiday calendars, site geofences, and cost centres.',
        },
        shiftBased: {
          title: 'Shift-Based Operations',
          description: 'Rotating/overnight shifts, break math, shift swaps, and OT multipliers.',
        },
        fieldWorkforce: {
          title: 'Field Workforces',
          description: 'Offline-first mobile clock-in with UUID sync, GPS geofencing, and device binding.',
        },
        security: {
          title: 'Security, Isolation & Trust',
          description: 'Tenant-scoped encryption, immutable audit logs, and backup verification.',
        },
      },
    },
  },
  footer: {
    columns: {
      product: {
        heading: 'Product',
        links: {
          overview: 'Features Overview',
          payroll: 'Payroll & Tax',
          attendance: 'Attendance & Roster',
          leave: 'Leave & Holidays',
          selfService: 'Employee Mobile App',
          pricing: 'Pricing',
        },
      },
      solutions: {
        heading: 'Solutions',
        links: {
          countries: 'Supported Countries',
          growingTeams: 'Growing & Multi-Branch',
          fieldWorkforce: 'Shift & Field Teams',
          security: 'Security & Trust',
          howItWorks: 'How It Works',
        },
      },
      resources: {
        heading: 'Resources',
        links: {
          helpCenter: 'Help Center',
          blog: 'Blog',
          changelog: 'Product Updates',
          systemStatus: 'System Status',
          integrations: 'Integrations',
          designSystem: 'Design System',
          bookDemo: 'Book a Demo',
        },
      },
      company: {
        heading: 'Company',
        links: {
          about: 'About MONO-HR',
          careers: 'Careers',
          contact: 'Contact Sales',
          clientPortal: 'Client Portal Log in',
          superAdmin: 'Platform Console',
        },
      },
    },
    legal: {
      terms: 'Terms of Service',
      privacy: 'Privacy Policy',
      cookies: 'Cookie Policy',
      dpa: 'Data Processing Agreement',
      subprocessors: 'Subprocessors',
      security: 'Security & Retention',
      cookieSettings: 'Cookie Settings',
    },
    languages: {
      en: 'English',
      bn: 'বাংলা',
    },
    statusOperational: 'All systems operational',
    copyright: '© {{year}} {{company}}. All rights reserved.',
  },
  errors: {
    notFound: {
      badge: 'HTTP 404',
      title: 'We could not find that page',
      description:
        'The page you are looking for may have moved, is not yet published, or the address was typed incorrectly. Use the links below to continue exploring MONO-HR.',
      primaryCta: 'Back to home',
      secondaryCta: 'Explore Design System',
      helpfulHeading: 'Helpful destinations',
      links: {
        home: 'Home — Platform Overview',
        telemetry: 'Live Infrastructure Status',
        login: 'Workspace Log in',
      },
    },
    serverError: {
      badge: 'HTTP 500',
      title: 'Something went wrong on our side',
      description:
        'An unexpected server error interrupted this page request. No workspace or payroll data was affected. Please try loading the page again or return to the home page.',
      retryCta: 'Try again',
      homeCta: 'Back to home',
    },
  },
  maintenance: {
    bannerPrefix: 'Scheduled Maintenance in progress:',
    fallbackMessage: 'Some background services may be experiencing delays.',
  },
  home: {
    hero: {
      eyebrow: 'Bangladesh-First HR, Attendance & Configurable Payroll',
      eyebrowTag: '3 Months Free Pilot',
      title: 'Simplify HR, attendance, and payroll for Bangladeshi companies.',
      subtitle:
        'Replace scattered registers, manual leave trackers, and spreadsheet payroll with one portal. Capture branch and field attendance even offline, automate approvals, and configure payroll rules for Bangladesh and multi-country teams — with a 90-day Early Access Pilot.',
      primaryCta: 'Join Early Access',
      secondaryCta: 'Book a demo',
      guarantees: {
        payroll: 'Bangladesh-First & Multi-Country Ready',
        offline: 'Offline & Geofence Attendance',
        audit: '90-Day Early Access Pilot',
        rules: 'Locked Runs & Employee Portal',
      },
      visual: {
        statusBadge: 'Live Product View · Admin Portal',
        title: 'Admin Panel — Workforce & Payroll Workspace',
        caption: 'Live Admin Portal dashboard showing active headcount, daily attendance, leave approvals, and payroll run status.',
      },
    },
    differentiators: {
      eyebrow: 'Why Finance & HR Teams Switch',
      title: 'Four Architectural Foundations Built Into Every Workspace',
      subtitle:
        'Designed to replace disconnected HR directories, attendance spreadsheets, and single-country payroll tools.',
      countryCore: {
        badge: 'Differentiator 01',
        title: 'Country-Configurable Payroll & Compliance',
        description:
          'Expand into new jurisdictions through configuration rather than rewrites. Tax brackets, social security rates, financial years, pay schedules, and statutory public holidays resolve automatically by location.',
        bullets: [
          'Effective-dated rule versioning ensures law updates never alter historical payslips.',
          'Supports Weekly, Fortnightly, Semi-monthly, Monthly, and custom payroll periods.',
          'Generates statutory tax summaries, tax certificates, and country-specific calendars.',
        ],
        cta: 'Explore Country Solutions',
        visualTitle: 'Rule Resolution Hierarchy',
        visualSubtitle: 'Specific overrides win cleanly without breaking defaults:',
        visualChain: [
          { layer: '1. Global Default', detail: 'Fallback platform baseline & rounding conventions' },
          { layer: '2. Country Rules', detail: 'Tax slabs, tax year, social security, public holidays' },
          { layer: '3. State / Province', detail: 'Regional statutory taxes & local public holidays' },
          { layer: '4. Company Policy', detail: 'Org leave accruals, shift grace periods & pay schedules' },
          { layer: '5. Employee Contract', detail: 'Salary structure & employee-specific calendar overrides' },
        ],
      },
      offlineAttendance: {
        badge: 'Differentiator 02',
        title: 'Offline-First Mobile Attendance & Security',
        description:
          'Field crews, factory shifts, and distributed branches clock in/out, log lunch or custom breaks, inspect shifts, and request leave even with zero cellular or Wi-Fi signal.',
        bullets: [
          'Every offline punch stores a client-generated UUID so reconnecting never duplicates records.',
          'Enforce GPS geofencing (block or warn outside radius), authorized mobile device binding, and web/CSV attendance.',
          'Tracks authorized employee devices and feeds clean net hours straight into payroll.',
        ],
        cta: 'Explore Attendance & Mobile',
        visualTitle: 'Offline-Safe Clock-In Flow',
        visualSteps: [
          { title: '1. Field Clock-In (Offline)', detail: 'Captured locally on iOS/Android with UUID & geofence check' },
          { title: '2. Break & Shift Tracking', detail: 'Lunch/custom breaks recorded with gross vs net hours' },
          { title: '3. Idempotent Server Sync', detail: 'Zero duplicates on reconnect; clock-skew audited server-side' },
          { title: '4. Payroll-Ready Hours', detail: 'Approved regular hours & overtime flow directly to pay runs' },
        ],
      },
      payrollEngine: {
        badge: 'Differentiator 03',
        title: 'Dynamic Payroll Rules & Pre-Run Simulation',
        description:
          'Payroll officers configure unlimited earning components (basic, allowances, overtime, bonuses) and deductions (tax, unpaid leave, loans, pension) without developer tickets.',
        bullets: [
          'Run "what-if" payroll simulations to inspect gross-to-net totals before committing.',
          'Handle hourly, daily, or monthly salary structures plus overtime multipliers (weekday, weekend, holiday, night).',
          'Visual drag-and-drop formula builder supports conditional pay rules and custom salary expressions.',
        ],
        cta: 'Explore Payroll Features',
        visualBadgeComingSoon: 'Formula UI: Live',
        visualTitle: 'Dynamic Salary Structure Breakdown',
        visualEarningsLabel: 'Dynamic Earnings',
        visualEarnings: ['Basic Salary / Hourly Rate', 'Housing, Transport & Meal Allowances', 'Weekday / Weekend / Night Overtime'],
        visualDeductionsLabel: 'Dynamic Deductions',
        visualDeductions: ['Country Tax Slabs & Rebates', 'Unpaid Leave & Late Deductions', 'Pension / Superannuation Contributions'],
      },
      auditTrail: {
        badge: 'Differentiator 04',
        title: 'Full Audit Trail & Locked Finalized Runs',
        description:
          'Protect your organization against financial errors and compliance disputes. Every sensitive change across payroll, employee profiles, and permissions is captured in an append-only audit log.',
        bullets: [
          'Records actor user, action, module, affected record, old/new values, IP address, and timestamp.',
          'Finalized payroll runs are strictly frozen—corrections create linked adjustment records instead of overwriting history.',
          'Includes tenant-level isolation, sensitive field masking (e.g. bank & tax IDs), and 2FA/RBAC controls.',
        ],
        cta: 'Review Security & Trust',
        visualTitle: 'Immutable Audit Log Record',
        visualRows: [
          { field: 'Action & Module', value: 'payroll.finalized · Payroll Processing' },
          { field: 'Before → After', value: 'status: "approved" → "finalized" (Locked)' },
          { field: 'Actor & Scope', value: 'Payroll Admin · Tenant-scoped JWT' },
          { field: 'Correction Policy', value: 'Creates linked adjustment; finalized rows immutable' },
        ],
      },
    },
    modules: {
      eyebrow: 'Modular Platform Scope',
      title: 'Everything HR, Payroll & Operations Teams Need in One Suite',
      subtitle:
        'Core HR, attendance, leave, payroll, and workflow modules built for production reliability.',
      groups: [
        {
          id: 'hris',
          title: 'Core HRIS & Org Structure',
          status: 'live',
          refs: '',
          description:
            'Employee profiles, bank & tax details, nested departments, job grades, interactive org chart, and lifecycle events (promotions, transfers, full & final settlement).',
        },
        {
          id: 'attendance',
          title: 'Attendance, Shifts & Geofencing',
          status: 'live',
          refs: '',
          description:
            'Fixed, rotating, night, and split shifts; break tracking; overtime caps & multipliers; GPS geofencing, device binding, and offline mobile sync.',
        },
        {
          id: 'leave',
          title: 'Leave & Holiday Calendars',
          status: 'live',
          refs: '',
          description:
            'Configurable leave types, accrual & carry-forward rules, encashment, multi-step approval workflows, and country/state/branch holiday calendars.',
        },
        {
          id: 'payroll',
          title: 'Payroll Processing, Payslips & Tax',
          status: 'live',
          refs: '',
          description:
            'Simulation previews, approval & finalization locks, country tax slabs, auto-generated PDF/email/mobile payslips, and bank payment batch files.',
        },
        {
          id: 'ess',
          title: 'Employee Self-Service & Mobile App',
          status: 'live',
          refs: '',
          description:
            'Unified My Space web portal and iOS/Android app for clock-in/out, 14-day roster visibility, leave balance previews, and payslip downloads.',
        },
        {
          id: 'docs-reports',
          title: 'Documents, Import & Audit Reports',
          status: 'live',
          refs: '',
          description:
            'Configurable employee document types with expiry alerts, bulk Excel/CSV import, scheduled HR/payroll/attendance reports, custom RBAC roles, and audit logs.',
        },
        {
          id: 'talent-assets',
          title: 'Recruitment, Onboarding & Assets',
          status: 'live',
          refs: '',
          description:
            'Contract management, multi-round ATS pipelines, onboarding/offboarding checklists, and company asset register tracking.',
        },
        {
          id: 'workflows-api',
          title: 'Visual Workflow Builder & Extended Connectors',
          status: 'live',
          refs: '',
          description:
            'Drag-and-drop multi-step conditional approval builder, biometric terminal gateways, bank transfer rails, and Enterprise SAML/OIDC SSO.',
        },
      ],
    },
    howItWorks: {
      eyebrow: 'Simple Onboarding',
      title: 'How It Works in 3 Steps',
      subtitle: 'Go from Early Access application to live daily attendance and locked payroll runs in three clear steps.',
      steps: [
        {
          number: '01',
          title: 'Join Early Access & Get Approved',
          description:
            'Submit your company details and verify your work email. Our platform team reviews each application, activates your dedicated 90-day free pilot, and shares your subdomain portal.',
          refs: '',
        },
        {
          number: '02',
          title: 'Import Employees, Shifts & Policy Rules',
          description:
            'Upload employees and salary structures via Excel/CSV, configure branches, shifts, and leave policies, and let staff punch in via web, geofenced mobile, or offline sync.',
          refs: '',
        },
        {
          number: '03',
          title: 'Simulate, Approve & Lock Payroll Runs',
          description:
            'Preview salaries with synced attendance and approved leave in what-if simulation, lock finalized runs with audit logs, and distribute payslips to Employee Self-Service.',
          refs: '',
        },
      ],
    },
    pricingPilot: {
      eyebrow: 'Regular Pricing & Free Pilot',
      title: 'Transparent plans — start with a 3-month free pilot',
      subtitle:
        'Early Access partners test every live module free for 90 days with guided onboarding and no credit card upfront. Regular plans match your active employee count.',
      pilotBadge: '90-Day (3 Months) Free Early Access Pilot',
      pilotTitle: 'Approved Early Access Pilot — Full 90 Days Free',
      pilotDescription:
        'No sudden lockouts: we notify company owners 15 days before the 90-day pilot ends so you can choose the regular plan that fits your headcount.',
      pilotBullets: [
        'Admin-approved onboarding with dedicated subdomain',
        '15-day advance reminder before paid billing begins',
        'No credit card required to apply for Early Access',
      ],
      primaryCta: 'Join Early Access',
      secondaryCta: 'View Regular Pricing',
      tiers: [
        {
          id: 'starter',
          name: 'Starter',
          target: 'From ৳2,990 / $29 mo',
          summary: 'Small companies (up to 50 staff, 10 GB storage): Core HR, Attendance, Leave & Basic Payroll.',
        },
        {
          id: 'business',
          name: 'Business',
          target: 'From ৳8,990 / $89 mo',
          summary: 'Growing companies (up to 250 staff, 50 GB, Custom Domains): Payroll Simulator, Roster, Reports & Priority WhatsApp.',
        },
        {
          id: 'enterprise',
          name: 'Enterprise',
          target: 'From ৳29,990 / $299 mo',
          summary: 'Large organizations (Unlimited scale): REST API, SSO, Custom Payroll Rules, Workflows & 1h SLA.',
        },
        {
          id: 'custom',
          name: 'Custom',
          target: 'Contact for Custom Plan',
          summary: 'High-volume factories, multi-group setups, ERP/biometric integrations & dedicated 24/7 SLA.',
        },
      ],
    },
    trust: {
      eyebrow: 'Local Support & Transparency',
      title: 'Built to earn trust — before you ever commit',
      subtitle:
        'No inflated claims or synthetic logos. Evaluate the real product with our Dhaka support team, guided live walkthroughs, and transparent Early Access onboarding.',
      whatsappCta: 'Chat on WhatsApp',
      demoCta: 'Book a Live Demo',
      securityCta: 'Review Security Controls',
      cards: [
        {
          id: 'live-demo',
          badge: 'Real Demo',
          title: 'Live Guided Walkthrough on Your Workflow',
          description:
            'See your exact branch shifts, overtime multipliers, leave rules, and pay slips modeled live with our product specialists before rollout.',
        },
        {
          id: 'local-support',
          badge: 'Direct Support',
          title: 'WhatsApp & Local Onboarding Assistance',
          description:
            'Reach our Bangladesh support team directly on WhatsApp or email when importing staff lists, configuring branches, or running your first pay cycle.',
        },
        {
          id: 'pilot-trust',
          badge: 'Early Access Feedback',
          title: '90-Day Pilot Validation & Honest Rollouts',
          description:
            'Pilot partners test real daily usage for 3 full monthly pay cycles with 15-day renewal heads-ups. Verified customer stories are published only with explicit sign-off.',
        },
      ],
    },
    telemetry: {
      eyebrow: 'Public Platform Health',
      title: 'Live Infrastructure Indicators',
      subtitle: 'Fetched directly from our platform telemetry endpoint (GET /health) with edge revalidation.',
      operational: 'Operational & Healthy',
      degraded: 'Degraded Performance',
      latencyLabel: 'API Latency',
      latencyFallback: '—',
      latencyNote: 'Measured per request',
      databaseLabel: 'Database Connection',
      databaseHealthy: 'Connected',
      databaseFallback: 'Unavailable',
      databaseNote: 'Tenant-isolated database',
      syncLabel: 'Offline Sync Rate',
      syncFallback: '—',
      syncNote: 'Idempotent sync queue',
      uptimeLabel: 'Platform Uptime',
      uptimeFallback: '—',
      uptimeUnit: 'min',
      uptimeNote: 'Current process uptime',
    },
    faq: {
      eyebrow: 'Buyer Questions',
      title: 'Frequently Asked Questions',
      subtitle:
        'Clear answers for Bangladeshi HR teams, finance officers, and founders evaluating MONO-HR.',
      items: [
        {
          id: 'early-access',
          question: 'How does Join Early Access and the 90-day (3 months) free pilot work?',
          answer:
            'Apply via Join Early Access without entering a payment card. After you verify your work email, our admin team reviews and approves your workspace for a full 90-day free pilot. We send automated upgrade reminders starting 15 days before your pilot expires so you never face a surprise lockout.',
        },
        {
          id: 'bangladesh-payroll',
          question: 'Can we configure Bangladesh salary components, attendance rules, and expand to other countries later?',
          answer:
            'Yes. Rules resolve through an effective-dated hierarchy (Global Default → Country Rules → State/Province → Company Policy → Employee Contract). You can configure Bangladesh shifts, leave policies, overtime rates, and salary structures today while adjusting statutory tax/deduction templates per location.',
        },
        {
          id: 'offline-sync',
          question: 'What happens when field or factory employees clock in without cellular or Wi-Fi coverage?',
          answer:
            'Punches and breaks are queued offline with client-generated UUIDs and synced idempotently once internet returns, with GPS geofence checks and clock-skew anomaly detection on the server.',
        },
        {
          id: 'payroll-determinism',
          question: 'Can a finalized payroll run be edited accidentally or altered by future rule changes?',
          answer:
            'No. Finalized payroll runs freeze against the rule version active on that pay period date. Any post-finalization correction creates a linked adjustment record while keeping the original run and audit trail intact.',
        },
        {
          id: 'rbac-ess',
          question: 'Can employees access their own payslips and leave balances without seeing other staff records?',
          answer:
            'Yes. Strict role-based access enforces data scope: employees only see their My Space self-service portal (today’s shift, 14-day roster, leave preview, WFH requests, and payslips).',
        },
      ],
    },
    cta: {
      eyebrow: 'Ready to Simplify HR & Payroll?',
      title: 'Join our 90-day Early Access Pilot — built for clarity from day one.',
      description:
        'Apply for your 3-month free pilot with guided onboarding, or book a live demo / chat with our Bangladesh team on WhatsApp.',
      primaryButton: 'Join Early Access',
      secondaryButton: 'Book a demo',
      whatsappButton: 'Chat on WhatsApp',
      footnote: '90-day free pilot • Admin-approved onboarding • 15-day pre-expiry notice • Full audit trail',
    },
    footer: {
      copyright: '© {{year}} {{company}}. All rights reserved.',
    },
  },
  components: {
    badgePopular: 'Most Popular',
    badgeComingSoon: 'Optional',
    learnMore: 'Learn more',
    perEmployeePerMonth: '/ employee / month',
    flatPerMonth: '/ month',
    contactSalesPrice: 'Custom pricing',
  },
  showcase: {
    header: {
      eyebrow: 'UI Layer & Component System',
      title: 'MONO-HR Marketing Design System Showcase',
      subtitle:
        'Built on top of DESIGN_SYSTEM.md product tokens with a broader marketing type scale, wider section rhythm, trustworthy payroll palette, and full i18n wiring. Resize your browser or test phone, tablet, and desktop widths.',
      backToHome: 'Back to Home Page',
      viewportLabel: 'Responsive verification targets:',
      viewportSizes: 'Phone (375px) • Tablet (768px) • Desktop (1280px+)',
    },
    tokens: {
      eyebrow: '01 · Foundation Tokens',
      title: 'Trustworthy Payroll Palette & Marketing Type Scale',
      subtitle:
        'Primary trust blue (#1e4976), restrained slate neutrals, and semantic status colors layered with marketing display headings.',
      colorsHeading: 'Color Palette Specimens',
      typographyHeading: 'Marketing Display Scale vs Body Rhythm',
      primarySwatchName: 'Trust Blue (Primary 600)',
      primaryDarkSwatchName: 'Deep Navy (Primary 900)',
      surfaceSwatchName: 'Card Surface',
      successSwatchName: 'Approved / Paid (Success 600)',
      warningSwatchName: 'Pending / Draft (Warning 600)',
      errorSwatchName: 'Overdue / Error (Error 600)',
      typeSpecimens: {
        display2xl: 'Display 2XL · 56px — Global Payroll Command',
        displayXl: 'Display XL · 48px — Country-Configurable Core',
        displayLg: 'Display LG · 40px — Offline-First Attendance',
        displayMd: 'Display MD · 32px — Dynamic Formula Rules',
        leadLg: 'Lead LG · 20px — Designed for HR teams, finance officers, and multi-branch operations.',
        body: 'Body Base · 14px — High legibility with 12:1 contrast ratio on slate neutral canvas.',
      },
    },
    buttons: {
      eyebrow: '02 · Interactive Controls',
      title: 'Button Variants & Accessible States',
      subtitle: 'Minimum 44px touch targets on primary actions with WCAG AA focus rings.',
      variantPrimary: 'Primary Action',
      variantSecondary: 'Secondary Slate',
      variantOutline: 'Outline Surface',
      variantGhost: 'Ghost Link',
      variantInverse: 'Inverse (Dark Bg)',
      sizeSm: 'Small',
      sizeMd: 'Medium (Default)',
      sizeLg: 'Large Hero CTA',
    },
    heroSection: {
      eyebrow: '03 · Hero Pattern',
      title: 'Split & Centered Hero Architecture',
      subtitle: 'Subtle blueprint background grid, restrained eyebrow pill, dual CTAs, and proof bar.',
      sampleEyebrow: 'Payroll & Compliance Engine',
      sampleTitle: 'Run accurate multi-country payroll without manual spreadsheets.',
      sampleSubtitle:
        'Effective-dated statutory brackets, automated attendance reconciliation, and locked audit snapshots in one unified system.',
      samplePrimaryCta: 'Join Early Access',
      sampleSecondaryCta: 'View Sample Payslip',
      samplePreviewTitle: 'Payroll Run #PR-2026-11',
      samplePreviewBadge: 'Finalized & Locked',
      samplePreviewMetric1Label: 'Employees Processed',
      samplePreviewMetric1Value: '148',
      samplePreviewMetric2Label: 'Statutory Rules Version',
      samplePreviewMetric2Value: 'v2026.04',
      samplePreviewMetric3Label: 'Audit Entries Recorded',
      samplePreviewMetric3Value: '412',
    },
    featureCards: {
      eyebrow: '04 · Feature Cards',
      title: 'Capability & Module Cards',
      subtitle:
        'Modular HR, attendance, payroll, and approval workflow capabilities across the platform.',
      cards: {
        payroll: {
          title: 'Payroll Processing & Payslips',
          description:
            'Automated gross-to-net calculations, tax withholdings, itemized payslips, and bank export files with deterministic re-runs.',
          cta: 'Explore Payroll',
          bullets: ['Effective-dated tax brackets', 'Locked finalized runs', 'Audit-logged adjustments'],
        },
        attendance: {
          title: 'Geofenced & Offline Attendance',
          description:
            'Employees clock in via mobile even without network connectivity. Client-generated UUIDs prevent duplicates on sync.',
          cta: 'Explore Attendance',
          bullets: ['Offline SQLite queue', 'GPS geofence verification', 'Server timestamp authority'],
        },
        workflows: {
          title: 'Visual Approval Workflow Builder',
          description:
            'Multi-stage routing rules for leave requests, overtime claims, and payroll sign-offs tailored by department.',
          badge: 'Included',
          cta: 'Explore Workflows',
          bullets: ['Role-based escalation', 'Delegation during leave', 'Full approval history'],
        },
      },
    },
    pricingCards: {
      eyebrow: '05 · Pricing Cards',
      title: 'Payroll-Clear Tier Presentation',
      subtitle: 'Tabulated monospace figures, clear pricing models, and explicit seat limits.',
      starter: {
        name: 'Starter',
        description: 'Core HRIS, offline mobile attendance, and single-country statutory payroll.',
        price: '$4',
        unit: '/ employee / month',
        limitNote: 'Up to 50 active employees',
        cta: 'Join Early Access',
        features: [
          { label: 'Core HRIS & Org Hierarchy', included: true },
          { label: 'Country-Configurable Payroll', included: true },
          { label: 'Offline Mobile Attendance', included: true },
          { label: 'Custom Approval Workflows', included: false },
        ],
      },
      business: {
        name: 'Business',
        badge: 'Most Popular',
        description: 'Multi-branch operations, dynamic overtime rules, and full GL accounting export.',
        price: '$8',
        unit: '/ employee / month',
        limitNote: 'Up to 250 active employees',
        cta: 'Join Early Access',
        features: [
          { label: 'Everything in Starter', included: true },
          { label: 'Shift Roster & Overtime Engine', included: true },
          { label: 'Multi-Currency & Multi-Branch', included: true },
          { label: 'Priority SLA & Audit Vault', included: true },
        ],
      },
      enterprise: {
        name: 'Enterprise',
        description: 'Custom statutory rule authoring, dedicated compliance onboarding, and priority SLA.',
        price: 'Contact sales',
        unit: 'Tailored annual agreement',
        limitNote: 'Unlimited branches & seats',
        cta: 'Contact Sales',
        features: [
          { label: 'Everything in Business', included: true },
          { label: 'Custom Country Rule Packs', included: true },
          { label: 'SAML / OIDC Single Sign-On', included: true },
          { label: 'Dedicated Success Manager', included: true },
        ],
      },
    },
    containersAndCta: {
      eyebrow: '06 · Section Containers, Accordion & CTA Band',
      title: 'Rhythm & Conversion Elements',
      subtitle: 'Accessible ARIA accordion paired with high-contrast trustworthy CTA bands.',
    },
  },
  floatingSupport: {
    buttonLabel: 'Support & WhatsApp',
    heading: 'Talk with the MONO-HR team',
    subheading: 'Quick help for Bangladesh onboarding, live demos & 90-day Early Access.',
    whatsappLabel: 'Chat on WhatsApp',
    whatsappHint: 'Fast response for pricing & demo questions',
    demoLabel: 'Book a Live Demo',
    demoHint: 'Guided walkthrough on your HR workflow',
    earlyAccessLabel: 'Join Early Access (90-Day Pilot)',
    contactLabel: 'Contact Sales & Support',
    closeLabel: 'Close support menu',
  },
  features: featuresEn,
  countries: countriesEn,
  solutions: solutionsEn,
  security: securityEn,
  company: companyEn,
  customers: customersEn,
  pricing: pricingEn,
  signup: signupEn,
  leads: leadsEn,
  login: loginEn,
  help: helpEn,
  integrations: integrationsEn,
  legal: legalEn,
  blog: blogEn,
  changelog: changelogEn,
  status: statusEn,
} as const;

export type WebsiteDictionary = typeof en;
