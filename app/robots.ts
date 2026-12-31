import type { MetadataRoute } from 'next';
import { siteOrigin, withBasePath } from '@/lib/content/urls';
import { parseWebPlatform } from '@/lib/platform/config';

export default function robots(): MetadataRoute.Robots {
  const environment = process.env['NODE_ENV'] ?? 'production';
  const configuredPlatform = process.env['STACK_ATLAS_WEB_PLATFORM'];
  const platform =
    configuredPlatform !== undefined
      ? parseWebPlatform(configuredPlatform, environment)
      : 'learner';

  if (platform === 'admin') {
    return {
      rules: { userAgent: '*', disallow: '/' },
    };
  }

  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${siteOrigin().replace(/\/$/, '')}${withBasePath('/sitemap.xml')}`,
  };
}
