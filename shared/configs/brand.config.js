'use strict';

/**
 * @file brand.config.js
 * @description Deployment product identity; establishment identity remains separate.
 */

/** Resolve on use so deployment configuration and isolated tests share one rule. */
function getProductName() {
  return String(process.env.PRODUCT_BRAND_NAME || '').trim() || 'Wewigo';
}

/**
 * Configured establishment name, or null. Never falls back to the product: the
 * institution showcase must not present the software vendor as the school.
 */
function getInstitutionName() {
  return String(process.env.BRAND_NAME || '').trim()
    || String(process.env.NEXT_PUBLIC_BRAND_NAME || '').trim()
    || null;
}

/** Preserve existing institutional notification identity before the product fallback. */
function getPortalBrandName() {
  return getInstitutionName() || getProductName();
}

module.exports = { getProductName, getInstitutionName, getPortalBrandName };
