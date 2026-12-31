import { adminVi } from './admin';
import { articleVi } from './article';
import { authVi } from './auth';
import { catalogVi } from './catalog';
import { credentialsVi } from './credentials';
import { dashboardVi } from './dashboard';
import { enterpriseVi } from './enterprise';
import { errorsVi } from './errors';
import { navVi } from './nav';
import { practiceVi } from './practice';

export const VI_NAMESPACES = {
  nav: navVi,
  catalog: catalogVi,
  article: articleVi,
  practice: practiceVi,
  dashboard: dashboardVi,
  credentials: credentialsVi,
  enterprise: enterpriseVi,
  admin: adminVi,
  auth: authVi,
  errors: errorsVi,
} as const;

export const VI_MESSAGES = {
  ...navVi,
  ...catalogVi,
  ...articleVi,
  ...practiceVi,
  ...dashboardVi,
  ...credentialsVi,
  ...enterpriseVi,
  ...adminVi,
  ...authVi,
  ...errorsVi,
} as const;
