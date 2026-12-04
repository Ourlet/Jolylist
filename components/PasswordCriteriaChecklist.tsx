"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { evaluatePasswordStrength } from "@/lib/auth-helpers";
import { cn } from "@/lib/utils";

interface PasswordCriteriaChecklistProps {
  password: string;
  touched: boolean;
  confirmPassword?: string;
  confirmTouched?: boolean;
  className?: string;
}

/**
 * Affiche l'indice mot de passe puis, dès que le champ est touché (`onBlur`),
 * le suivi en direct des 4 critères requis et de la correspondance de confirmation.
 */
export function PasswordCriteriaChecklist({
  password,
  touched,
  confirmPassword,
  confirmTouched = false,
  className,
}: PasswordCriteriaChecklistProps) {
  const strength = evaluatePasswordStrength(password);
  const showConfirmFeedback =
    confirmTouched && confirmPassword !== undefined;
  const passwordsMatch =
    confirmPassword !== undefined &&
    confirmPassword.length > 0 &&
    password === confirmPassword;

  const items: Array<{ label: string; met: boolean }> = [
    { label: "Au moins 10 caractères", met: strength.minLength },
    { label: "1 majuscule (A-Z)", met: strength.hasUppercase },
    { label: "1 minuscule (a-z)", met: strength.hasLowercase },
    { label: "1 chiffre (0-9)", met: strength.hasDigit },
  ];

  return (
    <div className={cn("space-y-1.5", className)} aria-live="polite">
      {!touched ? (
        <p className="text-[11px] leading-snug text-muted">
          Min. 10 caractères, avec au moins une majuscule, une minuscule et un
          chiffre.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-cream-dark bg-cream/40 px-3 py-2 text-[11px]">
          {items.map((item) => (
            <li
              key={item.label}
              className={cn(
                "flex items-center gap-1.5 font-medium",
                item.met ? "text-forest" : "text-terracotta-ink"
              )}
            >
              {item.met ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-forest" />
              ) : (
                <XCircle className="h-3.5 w-3.5 shrink-0 text-terracotta-ink" />
              )}
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      )}

      {showConfirmFeedback && (
        <p
          className={cn(
            "text-[11px]",
            passwordsMatch
              ? "font-medium text-forest"
              : "font-semibold text-terracotta-ink"
          )}
        >
          {passwordsMatch
            ? "Les deux mots de passe correspondent ✓"
            : "Les deux mots de passe ne correspondent pas."}
        </p>
      )}
    </div>
  );
}
