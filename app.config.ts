import type { ConfigContext, ExpoConfig } from 'expo/config';

type AppVariant = 'development' | 'preview' | 'production';

function resolveAppVariant(): AppVariant {
  const raw = process.env.APP_VARIANT?.trim().toLowerCase();
  if (raw === 'production' || raw === 'preview' || raw === 'development') {
    return raw;
  }
  return 'development';
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveAppVariant();
  const basePackage = config.android?.package ?? 'com.billionlogic.opensms';
  const baseName = config.name ?? 'openSMS';
  const baseSlug = config.slug ?? 'opensms';

  const variantConfig: Record<
    AppVariant,
    { name: string; androidPackage: string }
  > = {
    development: {
      name: `${baseName} (Dev)`,
      androidPackage: `${basePackage}.dev`,
    },
    preview: {
      name: `${baseName} (Preview)`,
      androidPackage: `${basePackage}.preview`,
    },
    production: {
      name: baseName,
      androidPackage: basePackage,
    },
  };

  const active = variantConfig[variant];

  return {
    ...config,
    name: active.name,
    slug: baseSlug,
    android: {
      ...config.android,
      package: active.androidPackage,
    },
    extra: {
      ...config.extra,
      appVariant: variant,
    },
  };
};
