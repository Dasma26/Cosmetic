/** Pays proposés dans les formulaires d'adresse (code ISO 3166-1 alpha-2) */
export const COUNTRY_CODES = [
  'FR', 'BE', 'CH', 'LU', 'MC', 'DE', 'ES', 'IT', 'PT', 'NL', 'GB', 'IE', 'AT', 'DK', 'SE', 'NO', 'FI', 'PL', 'GR',
  'GP', 'MQ', 'GF', 'RE', 'YT', 'PM', 'NC', 'PF',
  'SN', 'GN', 'CI', 'ML', 'BF', 'MR', 'GM', 'GW', 'SL', 'LR', 'TG', 'BJ', 'NE', 'CM', 'CG', 'CD', 'GA', 'MA', 'DZ', 'TN',
  'US', 'CA', 'BR', 'AE', 'TR',
] as const;

export function countryName(code: string, locale = 'fr'): string {
  try {
    return new Intl.DisplayNames([locale === 'en' ? 'en' : 'fr'], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
