"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { JolylistLogo } from "@/components/JolylistLogo";
import { PasswordCriteriaChecklist } from "@/components/PasswordCriteriaChecklist";
import {
  evaluatePasswordStrength,
  sanitizeNextPath,
  translateAuthError,
} from "@/lib/auth-helpers";
import {
  getSupabaseClient,
  isSupabaseConfigured,
  requestParentPasswordReset,
} from "@/lib/supabase";
import { cn } from "@/lib/utils";

type AuthMode = "signin" | "signup" | "forgot";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [nextPath, setNextPath] = useState<string>("/dashboard");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const supabaseConfigured = isSupabaseConfigured();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const safeNext = sanitizeNextPath(params.get("next"), "/dashboard");
    const deleted = params.get("deleted") === "1";
    const reset = params.get("reset") === "1";
    const initialMode: AuthMode =
      params.get("mode") === "signup" ? "signup" : "signin";

    const frameId = window.requestAnimationFrame(() => {
      setNextPath(safeNext);
      setMode(initialMode);
      if (deleted) {
        setFeedback({
          type: "success",
          text: "Ton compte et tes données personnelles ont bien été supprimés.",
        });
      } else if (reset) {
        setFeedback({
          type: "success",
          text: "Ton mot de passe a été mis à jour. Tu peux maintenant te connecter.",
        });
      }
    });

    const client = getSupabaseClient();
    if (client && !deleted) {
      void client.auth.getUser().then(({ data }) => {
        if (data.user) {
          router.replace(safeNext);
        }
      });
    }

    return () => window.cancelAnimationFrame(frameId);
  }, [router]);

  const handleGoogleSignIn = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      router.push(nextPath);
      return;
    }

    setLoading(true);
    setFeedback(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}${nextPath}`,
      },
    });
    if (error) {
      setLoading(false);
      setFeedback({
        type: "error",
        text: "La connexion avec Google n'est pas disponible pour le moment. Utilise ton e-mail et ton mot de passe ci-dessous.",
      });
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();

    if (mode === "forgot") {
      if (!email.trim()) {
        setFeedback({
          type: "error",
          text: "Indique ton adresse e-mail.",
        });
        return;
      }
      setLoading(true);
      setFeedback(null);
      const res = await requestParentPasswordReset(email);
      setLoading(false);
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.error ?? "Impossible d'envoyer le lien de réinitialisation.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Si un compte existe avec cet e-mail, un lien de réinitialisation vient d'y être envoyé. Pense à vérifier tes spams.",
      });
      return;
    }

    if (!supabase) {
      router.push(nextPath);
      return;
    }

    if (mode === "signup") {
      if (!evaluatePasswordStrength(password).isValid) {
        setPasswordTouched(true);
        setFeedback({
          type: "error",
          text: "Le mot de passe doit contenir au moins 10 caractères (avec majuscule, minuscule et chiffre).",
        });
        return;
      }
      if (password !== confirmPassword) {
        setConfirmTouched(true);
        setFeedback({
          type: "error",
          text: "Les deux mots de passe ne correspondent pas.",
        });
        return;
      }
    } else if (password.length < 6) {
      setFeedback({
        type: "error",
        text: "Le mot de passe doit contenir au moins 6 caractères.",
      });
      return;
    }

    setLoading(true);
    setFeedback(null);

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${nextPath}`,
          },
        });
        if (error) {
          setFeedback({ type: "error", text: translateAuthError(error.message) });
          return;
        }
        if (data.session) {
          router.push(nextPath);
          return;
        }
        setFeedback({
          type: "success",
          text: "Compte créé ! Vérifie ta boîte mail pour confirmer ton adresse, puis connecte-toi.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setFeedback({ type: "error", text: translateAuthError(error.message) });
          return;
        }
        router.push(nextPath);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-14 sm:px-8">
      <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-cream-dark bg-white p-8 shadow-sm sm:p-10">
        <div className="flex flex-col gap-2 text-center">
          <JolylistLogo size="md" className="mx-auto" />
          <h1 className="font-serif text-3xl font-bold text-ink">
            {mode === "forgot"
              ? "Mot de passe oublié"
              : mode === "signup"
                ? "Créer mon compte parent"
                : "Accéder à mes listes"}
          </h1>
          <p className="text-xs leading-relaxed text-muted">
            {mode === "forgot"
              ? "Indique ton adresse e-mail pour recevoir un lien de réinitialisation."
              : "Retrouve tes listes, partage-les en un clic et suis les réservations de tes proches."}
          </p>
          {supabaseConfigured && (
            <span className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-[11px] font-semibold text-forest-ink">
              <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
              Connexion sécurisée
            </span>
          )}
        </div>

        {mode === "forgot" ? (
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setFeedback(null);
            }}
            className="inline-flex items-center gap-1.5 self-start text-xs font-semibold text-forest hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à la connexion
          </button>
        ) : (
          <>
            {/* Onglets Connexion / Inscription */}
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-cream p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setFeedback(null);
                  setPasswordTouched(false);
                  setConfirmTouched(false);
                }}
                className={cn(
                  "rounded-sm py-2 text-xs font-semibold transition-colors",
                  mode === "signin"
                    ? "bg-white text-ink shadow-2xs"
                    : "text-muted hover:text-ink"
                )}
              >
                Se connecter
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setFeedback(null);
                  setPasswordTouched(false);
                  setConfirmTouched(false);
                }}
                className={cn(
                  "rounded-sm py-2 text-xs font-semibold transition-colors",
                  mode === "signup"
                    ? "bg-white text-ink shadow-2xs"
                    : "text-muted hover:text-ink"
                )}
              >
                Créer un compte
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full rounded-sm border border-outline-variant bg-cream/70 py-3 text-sm font-semibold text-ink transition-colors duration-state-change hover:border-forest hover:bg-cream disabled:opacity-60"
            >
              Continuer avec Google
            </button>

            <div className="flex items-center gap-3 text-xs text-muted">
              <div className="h-px flex-1 bg-cream-dark" />
              <span>ou par email</span>
              <div className="h-px flex-1 bg-cream-dark" />
            </div>
          </>
        )}

        <form onSubmit={handleEmailAuth} className="flex flex-col gap-3">
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Email"
            placeholder="prenom.nom@email.com"
            className="w-full rounded-xl border border-cream-dark bg-white px-4 py-3 text-sm text-ink outline-none focus:border-forest"
          />

          {mode !== "forgot" && (
            <>
              <input
                type="password"
                required
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => {
                  if (mode === "signup") {
                    setPasswordTouched(true);
                  }
                }}
                aria-label="Mot de passe"
                placeholder={
                  mode === "signup"
                    ? "Mot de passe (min. 10 caractères)"
                    : "Mot de passe"
                }
                className={cn(
                  "w-full rounded-xl border bg-white px-4 py-3 text-sm text-ink outline-none focus:border-forest",
                  mode === "signup" &&
                    passwordTouched &&
                    !evaluatePasswordStrength(password).isValid
                    ? "border-terracotta"
                    : "border-cream-dark"
                )}
              />

              {mode === "signup" && (
                <>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onBlur={() => setConfirmTouched(true)}
                    aria-label="Confirmer le mot de passe"
                    placeholder="Confirmer le mot de passe"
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
                </>
              )}

              {mode === "signin" && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setFeedback(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-terracotta hover:underline"
                  >
                    <KeyRound className="h-3 w-3" />
                    Mot de passe oublié ?
                  </button>
                </div>
              )}
            </>
          )}

          {feedback && (
            <p
              className={cn(
                "rounded-lg px-3.5 py-2.5 text-xs font-semibold",
                feedback.type === "error"
                  ? "bg-terracotta-soft text-terracotta-ink"
                  : "bg-forest-soft text-forest-ink"
              )}
            >
              {feedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-sm bg-forest py-3.5 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {mode === "forgot"
                ? "Envoyer le lien de réinitialisation"
                : mode === "signup"
                  ? "Créer mon compte parent"
                  : "Accéder à mes listes"}
            </span>
          </button>

          {mode === "signup" && (
            <p className="text-center text-[11px] leading-relaxed text-muted">
              En créant un compte, tu acceptes nos{" "}
              <Link
                href="/cgv"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-ink"
              >
                CGU / CGV
              </Link>{" "}
              et notre{" "}
              <Link
                href="/confidentialite"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-ink"
              >
                Politique de confidentialité
              </Link>
              .
            </p>
          )}
        </form>

        <Link
          href="/liste/demo"
          className="rounded-sm border border-outline-variant bg-white py-2.5 text-center text-xs font-semibold text-muted transition-colors hover:border-forest hover:text-ink"
        >
          Voir un exemple de liste invité →
        </Link>
      </div>
    </div>
  );
}
