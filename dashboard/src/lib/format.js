const nf = new Intl.NumberFormat('id-ID');
const cf = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });

export const fmtNumber = (n) => nf.format(Math.round(Number(n) || 0));
export const fmtCompact = (n) => cf.format(Number(n) || 0);
export const fmtPercent = (n, digits = 2) => `${(Number.isFinite(n) ? n : 0).toFixed(digits).replace('.', ',')}%`;

export const cleanHandle = (h = '') => String(h).replace(/^@/, '');
export function initials(handle = '') {
  const c = cleanHandle(handle).replace(/[^a-zA-Z0-9]/g, '');
  return (c.slice(0, 2) || 'TP').toUpperCase();
}

export const MONETIZATION_LABEL = {
  SHOPEE_ID: 'Shopee ID',
  AMAZON_GLOBAL: 'Amazon Global',
  DIGITAL_PRODUCT: 'Digital Product',
};
