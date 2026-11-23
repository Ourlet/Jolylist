export const LIST_PASS_PRICE_CENTS = 690;
export const LIST_PASS_PRICE_EUROS = 6.9;

export const GUEST_TIP_PRESETS_CENTS = [200, 400, 600] as const;
export const GUEST_TIP_MIN_CENTS = 100;
export const GUEST_TIP_MAX_CENTS = 5000;

/**
 * Vérifie qu'un montant de pourboire facultatif invité (en centimes) est compris entre 1 € et 50 €.
 */
export function isValidGuestTipCents(amountCents: number): boolean {
  return (
    Number.isInteger(amountCents) &&
    amountCents >= GUEST_TIP_MIN_CENTS &&
    amountCents <= GUEST_TIP_MAX_CENTS
  );
}

/**
 * @deprecated Stub temporaire V1 conservé uniquement jusqu'à la refonte UI des Lots 4 et 5.
 * La V2 ne prélève aucuns frais de conciergerie ni pourcentage sur les cadeaux.
 */
export function calculateConciergeFeeEuros(_amountEuros: number): number {
  return 0;
}

/**
 * @deprecated Stub temporaire V1 conservé uniquement jusqu'à la refonte UI du Lot 5.
 * La V2 affiche directement le prix du produit sans majoration de livraison estimée.
 */
export function computeAllInTargetPrice(
  productPriceEuros: number,
  _includeShipping: boolean
): { targetPriceEuros: number; shippingCents: number } {
  const safeBaseCents =
    Number.isFinite(productPriceEuros) && productPriceEuros > 0
      ? Math.round(productPriceEuros * 100)
      : 0;
  return {
    targetPriceEuros: safeBaseCents / 100,
    shippingCents: 0,
  };
}
