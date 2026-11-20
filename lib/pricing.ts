export const CONCIERGE_FEE_RATE = 0.05;
export const CONCIERGE_FEE_FIXED_CENTS = 50;
export const CONCIERGE_FEE_MAX_CENTS = 900;

export const FREE_SHIPPING_THRESHOLD_CENTS = 6000;
export const DEFAULT_ESTIMATED_SHIPPING_CENTS = 490;

/**
 * Calcule les frais de conciergerie CadeauBot en centimes : 5 % + 0,50 €, plafonnés à 9,00 €.
 */
export function calculateConciergeFeeCents(amountCents: number): number {
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return 0;
  }
  const computed = Math.round(amountCents * CONCIERGE_FEE_RATE) + CONCIERGE_FEE_FIXED_CENTS;
  return Math.min(CONCIERGE_FEE_MAX_CENTS, computed);
}

/**
 * Calcule les frais de conciergerie CadeauBot en euros.
 */
export function calculateConciergeFeeEuros(amountEuros: number): number {
  if (!Number.isFinite(amountEuros) || amountEuros <= 0) {
    return 0;
  }
  return calculateConciergeFeeCents(Math.round(amountEuros * 100)) / 100;
}

/**
 * Estime les frais de livraison marchands en centimes (offerts dès 60 € d'achat).
 */
export function estimateShippingCents(productPriceCents: number): number {
  if (!Number.isFinite(productPriceCents) || productPriceCents <= 0) {
    return 0;
  }
  return productPriceCents >= FREE_SHIPPING_THRESHOLD_CENTS
    ? 0
    : DEFAULT_ESTIMATED_SHIPPING_CENTS;
}

/**
 * Calcule le prix cible « livraison incluse » lors de l'ajout d'un cadeau à une liste.
 */
export function computeAllInTargetPrice(
  productPriceEuros: number,
  includeShipping: boolean
): { targetPriceEuros: number; shippingCents: number } {
  const safeBaseCents =
    Number.isFinite(productPriceEuros) && productPriceEuros > 0
      ? Math.round(productPriceEuros * 100)
      : 0;
  const shippingCents = includeShipping ? estimateShippingCents(safeBaseCents) : 0;
  return {
    targetPriceEuros: Math.round(safeBaseCents + shippingCents) / 100,
    shippingCents,
  };
}
