import { adminEn } from './admin';
import { articleEn } from './article';
import { authEn } from './auth';
import { catalogEn } from './catalog';
import { credentialsEn } from './credentials';
import { dashboardEn } from './dashboard';
import { enterpriseEn } from './enterprise';
import { errorsEn } from './errors';
import { navEn } from './nav';
import { practiceEn } from './practice';

export const EN_NAMESPACES = {
  nav: navEn,
  catalog: catalogEn,
  article: articleEn,
  practice: practiceEn,
  dashboard: dashboardEn,
  credentials: credentialsEn,
  enterprise: enterpriseEn,
  admin: adminEn,
  auth: authEn,
  errors: errorsEn,
} as const;

export const EN_MESSAGES = {
  ...navEn,
  ...catalogEn,
  ...articleEn,
  ...practiceEn,
  ...dashboardEn,
  ...credentialsEn,
  ...enterpriseEn,
  ...adminEn,
  ...authEn,
  ...errorsEn,
} as const;

export type I18nNamespace = keyof typeof EN_NAMESPACES;
export type MessageKey = keyof typeof EN_MESSAGES;
