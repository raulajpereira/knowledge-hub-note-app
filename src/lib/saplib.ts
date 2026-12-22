// Biblioteca SAP: the modules (SuccessFactors, HCM, BTP), the openly licensed
// documentation repositories read into the app, and the phases of the official
// guides. Shared by the web app, the worker and the browser extension.

export const SAPLIB_AREAS = ['SuccessFactors', 'HCM', 'BTP'] as const;
export type SapLibArea = (typeof SAPLIB_AREAS)[number];

export type SapLibModule = { key: string; area: SapLibArea; pt: string; en: string };

export const SAPLIB_MODULES: SapLibModule[] = [
  {
    key: 'sf-platform',
    area: 'SuccessFactors',
    pt: 'Platform (RBP, MDF, Regras, Picklists, Admin)',
    en: 'Platform (RBP, MDF, Rules, Picklists, Admin)',
  },
  {
    key: 'sf-ec',
    area: 'SuccessFactors',
    pt: 'Employee Central — Core e Position Management',
    en: 'Employee Central — Core and Position Management',
  },
  {
    key: 'sf-time',
    area: 'SuccessFactors',
    pt: 'Time and Workforce Management',
    en: 'Time and Workforce Management',
  },
  { key: 'sf-ecp', area: 'SuccessFactors', pt: 'Employee Central Payroll', en: 'Employee Central Payroll' },
  {
    key: 'sf-int',
    area: 'SuccessFactors',
    pt: 'Integração EC ↔ SAP S/4HANA / ERP HCM',
    en: 'EC ↔ SAP S/4HANA / ERP HCM integration',
  },
  { key: 'sf-onb', area: 'SuccessFactors', pt: 'Onboarding e Offboarding', en: 'Onboarding and Offboarding' },
  {
    key: 'sf-rcm',
    area: 'SuccessFactors',
    pt: 'Recruiting (Recruiter e Candidate Experience)',
    en: 'Recruiting (Recruiter and Candidate Experience)',
  },
  {
    key: 'sf-smart',
    area: 'SuccessFactors',
    pt: 'SmartRecruiters for SAP SuccessFactors',
    en: 'SmartRecruiters for SAP SuccessFactors',
  },
  { key: 'sf-pmgm', area: 'SuccessFactors', pt: 'Performance and Goals', en: 'Performance and Goals' },
  {
    key: 'sf-comp',
    area: 'SuccessFactors',
    pt: 'Compensation e Variable Pay',
    en: 'Compensation and Variable Pay',
  },
  { key: 'sf-sd', area: 'SuccessFactors', pt: 'Succession Management', en: 'Succession Management' },
  {
    key: 'sf-cdp',
    area: 'SuccessFactors',
    pt: 'Career and Talent Development',
    en: 'Career and Talent Development',
  },
  { key: 'sf-lms', area: 'SuccessFactors', pt: 'Learning', en: 'Learning' },
  {
    key: 'sf-rep',
    area: 'SuccessFactors',
    pt: 'Reporting e People Analytics',
    en: 'Reporting and People Analytics',
  },
  {
    key: 'sf-wz',
    area: 'SuccessFactors',
    pt: 'SuccessFactors Work Zone (HR)',
    en: 'SuccessFactors Work Zone (HR)',
  },
  { key: 'sf-wfa', area: 'SuccessFactors', pt: 'Workforce Analytics', en: 'Workforce Analytics' },
  { key: 'sf-icm', area: 'SuccessFactors', pt: 'Incentive Management', en: 'Incentive Management' },
  {
    key: 'hcm-py',
    area: 'HCM',
    pt: 'SAP HCM Payroll para SAP S/4HANA',
    en: 'SAP HCM Payroll for SAP S/4HANA',
  },
  {
    key: 'btp-core',
    area: 'BTP',
    pt: 'Fundamentos e Administração da BTP',
    en: 'BTP Fundamentals and Administration',
  },
  {
    key: 'btp-is',
    area: 'BTP',
    pt: 'Integration Suite (Cloud Integration, API Mgmt, Event Mesh)',
    en: 'Integration Suite (Cloud Integration, API Mgmt, Event Mesh)',
  },
  {
    key: 'btp-cap',
    area: 'BTP',
    pt: 'CAP e extensões (SuccessFactors / S/4HANA)',
    en: 'CAP and extensions (SuccessFactors / S/4HANA)',
  },
  { key: 'btp-abap', area: 'BTP', pt: 'ABAP Cloud', en: 'ABAP Cloud' },
  {
    key: 'btp-build',
    area: 'BTP',
    pt: 'SAP Build (Apps, Process Automation, Work Zone)',
    en: 'SAP Build (Apps, Process Automation, Work Zone)',
  },
  { key: 'btp-fiori', area: 'BTP', pt: 'SAP Fiori e SAPUI5', en: 'SAP Fiori and SAPUI5' },
  {
    key: 'btp-sec',
    area: 'BTP',
    pt: 'Identidade, Segurança e Conectividade',
    en: 'Identity, Security and Connectivity',
  },
  {
    key: 'btp-data',
    area: 'BTP',
    pt: 'Dados e Analytics (HANA Cloud, Datasphere, SAC, BDC)',
    en: 'Data and Analytics (HANA Cloud, Datasphere, SAC, BDC)',
  },
  {
    key: 'btp-ai',
    area: 'BTP',
    pt: 'IA (AI Core, Generative AI Hub, Joule)',
    en: 'AI (AI Core, Generative AI Hub, Joule)',
  },
];
export const SAPLIB_MODULE_KEYS = new Set(SAPLIB_MODULES.map((m) => m.key));
export const sapLibModule = (key: string) => SAPLIB_MODULES.find((m) => m.key === key);

/**
 * Openly licensed SAP documentation read into the app (SAP Open Documentation
 * Initiative, CC BY 4.0; the CAP documentation, Apache-2.0). Each repository's
 * licence is checked on every sync: one that stops being open is not read.
 * `dirs`: only Markdown under these folders.
 */
export type SapLibRepo = { repo: string; module: string; label: string; dirs: string[]; site?: string };
export const SAPLIB_REPOS: SapLibRepo[] = [
  { repo: 'SAP-docs/btp-cloud-platform', module: 'btp-core', label: 'SAP BTP', dirs: ['docs/'] },
  {
    repo: 'SAP-docs/btp-cloud-transport-management',
    module: 'btp-core',
    label: 'Cloud Transport Management',
    dirs: ['docs/'],
  },
  {
    repo: 'SAP-docs/btp-integration-suite',
    module: 'btp-is',
    label: 'SAP Integration Suite',
    dirs: ['docs/'],
  },
  { repo: 'SAP-docs/btp-connectivity', module: 'btp-sec', label: 'SAP BTP Connectivity', dirs: ['docs/'] },
  {
    repo: 'SAP-docs/btp-cloud-identity-services',
    module: 'btp-sec',
    label: 'Cloud Identity Services',
    dirs: ['docs/'],
  },
  { repo: 'SAP-docs/btp-credential-store', module: 'btp-sec', label: 'Credential Store', dirs: ['docs/'] },
  { repo: 'SAP-docs/sap-datasphere', module: 'btp-data', label: 'SAP Datasphere', dirs: ['docs/'] },
  {
    repo: 'SAP-docs/btp-master-data-integration',
    module: 'btp-data',
    label: 'Master Data Integration',
    dirs: ['docs/'],
  },
  {
    repo: 'SAP-docs/btp-business-application-studio',
    module: 'btp-cap',
    label: 'Business Application Studio',
    dirs: ['docs/'],
  },
  { repo: 'SAP-docs/btp-task-center', module: 'btp-build', label: 'SAP Task Center', dirs: ['docs/'] },
  {
    repo: 'cap-js/docs',
    module: 'btp-cap',
    label: 'CAP (capire)',
    dirs: ['about/', 'get-started/', 'guides/', 'cds/', 'node.js/', 'java/', 'tools/', 'plugins/'],
    site: 'https://cap.cloud.sap/docs/',
  },
];
export const sapLibRepo = (repo: string) => SAPLIB_REPOS.find((r) => r.repo === repo);

/** The licence named in a LICENSE file, or '' when it is not one the app may show. */
export function openLicenseOf(text: string): string {
  const t = text.slice(0, 4000);
  if (/Attribution 4\.0 International/i.test(t)) return 'CC BY 4.0';
  if (/Apache License[\s\S]{0,40}Version 2\.0/i.test(t)) return 'Apache-2.0';
  return '';
}

/** Where a page of an open repository is read on the web (the attribution link). */
export function docWebUrl(repo: string, path: string): string {
  const r = sapLibRepo(repo);
  if (r?.site && repo === 'cap-js/docs')
    return r.site + path.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '');
  return `https://github.com/${repo}/blob/main/${path}`;
}

export const SAPLIB_PHASES = [
  'Descobrir',
  'Implementar',
  'Integrar',
  'Desenvolver',
  'Operar',
  'Usar',
  'Aprender e certificar',
  'Novidades',
] as const;

export type SapLibKind = 'cert' | 'course' | 'unit' | 'lesson' | 'guide' | 'doc' | 'tutorial';

/** The SAP Learning page of a lesson (course slug + lesson slug). */
export const lessonUrl = (courseUrl: string, slug?: string) =>
  slug ? `${courseUrl.replace(/\/$/, '')}/${slug}` : courseUrl;
