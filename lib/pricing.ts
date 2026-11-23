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
