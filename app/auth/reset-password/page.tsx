"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { JolylistLogo } from "@/components/JolylistLogo";
import { PasswordCriteriaChecklist } from "@/components/PasswordCriteriaChecklist";
import {
  evaluatePasswordStrength,
  translateAuthError,
} from "@/lib/auth-helpers";
import { getSupabaseClient, updateParentPassword } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type RecoveryState = "checking" | "ready" | "invalid" | "done";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [status, setStatus] = useState<RecoveryState>("checking");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      const frameId = window.requestAnimationFrame(() => setStatus("invalid"));
      return () => window.cancelAnimationFrame(frameId);
    }

    let active = true;
    let settled = false;

    const markReady = () => {
      if (!active || settled) return;
      settled = true;
      setStatus("ready");
    };

    const markInvalid = (reason?: string) => {
      if (!active || settled) return;
      settled = true;
      if (reason) setErrorMsg(reason);
      setStatus("invalid");
    };

    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(
      window.location.hash.replace(/^#/, "")
    );
    const hasRecoverySignal =
      searchParams.get("type") === "recovery" ||
      hashParams.get("type") === "recovery" ||
      Boolean(searchParams.get("code")?.trim());

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (
        session &&
        (event === "PASSWORD_RECOVERY" ||
          (event === "SIGNED_IN" && hasRecoverySignal))
      ) {
        markReady();
      }
    });

    async function verifyRecoverySession() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code")?.trim();
      if (code) {
        const { data, error } = await client!.auth.exchangeCodeForSession(code);
        params.delete("code");
        const query = params.toString();
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${query ? `?${query}` : ""}`
        );
        if (data.session) {
          markReady();
          return;
        }
        if (error) {
          markInvalid(translateAuthError(error.message));
          return;
        }
      }

      if (hasRecoverySignal) {
        const { data } = await client!.auth.getUser();
        if (data.user) {
          markReady();
          return;
        }
      }

      window.setTimeout(async () => {
        if (!active || settled) return;
        if (hasRecoverySignal) {
          const retry = await client!.auth.getUser();
          if (retry.data.user) {
            markReady();
            return;
          }
        }
        markInvalid();
      }, 1200);
    }

    void verifyRecoverySession();

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!evaluatePasswordStrength(password).isValid) {
      setPasswordTouched(true);
      setErrorMsg(
        "Le mot de passe doit contenir au moins 10 caractères (avec majuscule, minuscule et chiffre)."
      );
      return;
    }
    if (password !== confirmPassword) {
      setConfirmTouched(true);
      setErrorMsg("Les deux mots de passe ne correspondent pas.");
      return;
    }

    setSaving(true);
    const res = await updateParentPassword(password);
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(translateAuthError(res.error));
      return;
    }

    setStatus("done");
    window.setTimeout(() => {
      router.replace("/dashboard");
    }, 1500);
  };

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-14 sm:px-8">
      <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-cream-dark bg-white p-8 shadow-sm sm:p-10">
        <div className="flex flex-col gap-2 text-center">
          <JolylistLogo size="md" className="mx-auto" />
          <h1 className="font-serif text-2xl font-bold text-ink sm:text-3xl">
            Nouveau mot de passe
          </h1>
        </div>

        {status === "checking" && (
          <div className="flex flex-col items-center gap-3 py-6 text-center text-sm text-muted">
            <Loader2 className="h-6 w-6 animate-spin text-forest" />
            <p>Vérification du lien sécurisé de réinitialisation...</p>
          </div>
        )}

        {status === "invalid" && (
          <div className="flex flex-col gap-4 rounded-xl border border-terracotta/30 bg-terracotta-soft p-5 text-xs leading-relaxed text-terracotta-ink">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">
                  Lien de réinitialisation invalide ou expiré.
                </p>
                <p className="mt-1">
                  {errorMsg ||
                    "Ce lien a peut-être déjà été utilisé ou sa validité a expiré. Demande un nouveau lien depuis la page de connexion."}
                </p>
              </div>
            </div>
            <Link
              href="/login"
              className="rounded-sm bg-terracotta px-4 py-2.5 text-center text-xs font-semibold text-white hover:opacity-95"
            >
              Retour à la connexion →
            </Link>
          </div>
        )}

        {status === "done" && (
          <div className="flex flex-col gap-4 rounded-xl border border-forest/25 bg-forest-soft p-5 text-xs leading-relaxed text-forest-ink">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
              <div>
                <p className="font-bold">
                  Mot de passe mis à jour avec succès ✓
                </p>
                <p className="mt-1">
                  Redirection vers tes listes en cours...
                </p>
              </div>
            </div>
            <Link
              href="/dashboard"
              className="rounded-sm bg-forest px-4 py-2.5 text-center text-xs font-semibold text-white hover:opacity-95"
            >
              Accéder à mes listes →
            </Link>
          </div>
        )}

        {status === "ready" && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <p className="text-xs leading-relaxed text-muted">
              Choisis un nouveau mot de passe d&apos;au moins 10 caractères pour
              sécuriser ton compte.
            </p>

            <input
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => setPasswordTouched(true)}
              aria-label="Nouveau mot de passe"
              placeholder="Nouveau mot de passe (min. 10 caractères)"
              className={cn(
                "w-full rounded-xl border bg-white px-4 py-3 text-sm text-ink outline-none focus:border-forest",
                passwordTouched && !evaluatePasswordStrength(password).isValid
                  ? "border-terracotta"
                  : "border-cream-dark"
              )}
            />
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              onBlur={() => setConfirmTouched(true)}
              aria-label="Confirmer le nouveau mot de passe"
              placeholder="Confirmer le nouveau mot de passe"
              className={cn(
                "w-full rounded-xl border bg-white px-4 py-3 text-sm text-ink outline-none focus:border-forest",
                confirmTouched &&
                  (!confirmPassword || confirmPassword !== password)
                  ? "border-terracotta"
                  : "border-cream-dark"
              )}
            />

            <PasswordCriteriaChecklist
              password={password}
              touched={passwordTouched}
              confirmPassword={confirmPassword}
              confirmTouched={confirmTouched}
            />

            {errorMsg && (
              <p className="rounded-lg bg-terracotta-soft px-3.5 py-2.5 text-xs font-semibold text-terracotta-ink">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-sm bg-forest py-3.5 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              <span>Enregistrer mon nouveau mot de passe</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
