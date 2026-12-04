"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import { PasswordCriteriaChecklist } from "@/components/PasswordCriteriaChecklist";
import {
  evaluatePasswordStrength,
  translateAuthError,
} from "@/lib/auth-helpers";
import {
  clearLocalPublishedLists,
  deleteCurrentParentAccount,
  fetchCurrentParentProfile,
  getSupabaseClient,
  isSupabaseConfigured,
  updateParentEmail,
  updateParentPassword,
  updateParentProfileDetails,
  type ParentProfile,
} from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface Notice {
  type: "success" | "error";
  text: string;
}

export default function CompteParentPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ParentProfile | null>(null);

  // Formulaire Profil & Adresse
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [street, setStreet] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("France");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<Notice | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Formulaire Email
  const [newEmail, setNewEmail] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailNotice, setEmailNotice] = useState<Notice | null>(null);

  // Formulaire Mot de passe
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<Notice | null>(null);

  // Zone de danger : suppression de compte RGPD
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<{
    text: string;
    blockers?: string[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    const supabaseConfigured = isSupabaseConfigured();
    async function load() {
      const loaded = await fetchCurrentParentProfile();
      if (!active) return;
      if (supabaseConfigured && !loaded) {
        router.replace("/login?next=/dashboard/compte");
        return;
      }
      if (loaded) {
        setProfile(loaded);
        setFullName(loaded.fullName);
        setPhone(loaded.phone);
        setStreet(loaded.street);
        setPostalCode(loaded.postalCode);
        setCity(loaded.city);
        setCountry(loaded.country || "France");
        setNewEmail(loaded.email);

        const sbClient = getSupabaseClient();
        const sessionRes = sbClient ? await sbClient.auth.getSession() : null;
        const token = sessionRes?.data.session?.access_token;
        if (token && active) {
          try {
            const adminRes = await fetch("/api/admin/me", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (adminRes.ok && active) {
              const adminJson = (await adminRes.json()) as { isAdmin?: boolean };
              if (active) setIsAdmin(Boolean(adminJson.isAdmin));
            }
          } catch {
            // Silencieux pour les comptes parents standard
          }
        }
      }
      if (active) setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);
    const res = await updateParentProfileDetails({
      fullName,
      phone,
      street,
      postalCode,
      city,
      country,
    });
    setSavingProfile(false);
    setProfileNotice(
      res.ok
        ? {
            type: "success",
            text: "Tes coordonnées et ton adresse de livraison sont enregistrées ✓",
          }
        : { type: "error", text: res.error ?? "Impossible d'enregistrer." }
    );
  };

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setSavingEmail(true);
    setEmailNotice(null);
    const res = await updateParentEmail(newEmail);
    setSavingEmail(false);
    setEmailNotice(
      res.ok
        ? {
            type: "success",
            text: "Demande envoyée ! Vérifie ta boîte mail (et l'ancienne si besoin) pour confirmer le changement d'adresse.",
          }
        : {
            type: "error",
            text: translateAuthError(res.error) || "Erreur lors de la mise à jour.",
          }
    );
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordNotice(null);
    if (!evaluatePasswordStrength(newPassword).isValid) {
      setPasswordTouched(true);
      setPasswordNotice({
        type: "error",
        text: "Le mot de passe doit contenir au moins 10 caractères (avec majuscule, minuscule et chiffre).",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setConfirmTouched(true);
      setPasswordNotice({
        type: "error",
        text: "Les deux mots de passe ne correspondent pas.",
      });
      return;
    }

    setSavingPassword(true);
    const res = await updateParentPassword(newPassword);
    setSavingPassword(false);
    if (res.ok) {
      setNewPassword("");
      setConfirmPassword("");
      setPasswordTouched(false);
      setConfirmTouched(false);
      setPasswordNotice({
        type: "success",
        text: "Ton mot de passe a bien été mis à jour ✓",
      });
    } else {
      setPasswordNotice({
        type: "error",
        text:
          translateAuthError(res.error) ||
          "Erreur lors de la mise à jour du mot de passe.",
      });
    }
  };

  const handleSignOut = async () => {
    clearLocalPublishedLists();
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    router.push("/login");
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setDeletingAccount(true);
    setDeleteError(null);
    const res = await deleteCurrentParentAccount(deleteConfirmEmail);
    if (!res.ok) {
      setDeletingAccount(false);
      setDeleteError({
        text: res.error ?? "Impossible de supprimer ton compte pour le moment.",
        blockers: res.blockers,
      });
      return;
    }

    clearLocalPublishedLists();
    const client = getSupabaseClient();
    if (client) {
      try {
        await client.auth.signOut({ scope: "local" });
      } catch {
        // Session déjà supprimée côté serveur
      }
    }
    router.replace("/login?deleted=1");
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 sm:px-8 sm:py-12">
      {/* Barre supérieure */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-sm border border-outline-variant bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-colors duration-state-change hover:border-forest hover:bg-cream sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Retour à mes listes</span>
        </Link>

        {profile && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3.5 py-1.5 text-xs font-semibold text-forest-ink">
            <UserCheck className="h-3.5 w-3.5 text-forest" />
            Connecté : {profile.email}
          </span>
        )}
      </div>

      {/* Titre éditorial */}
      <div className="border-b border-cream-dark pb-6">
        <span className="text-xs font-semibold uppercase tracking-widest text-terracotta">
          Espace Personnel &amp; Sécurité
        </span>
        <h1 className="mt-1 font-serif text-3xl font-bold text-ink">
          Mon compte &amp; Coordonnées
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Gère tes identifiants et ton adresse de livraison facultative, partagée
          uniquement après réservation si tu actives l&apos;option sur ta liste.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-cream-dark bg-white p-8 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-forest" />
          Chargement de ton compte...
        </div>
      ) : (
        <>
          {!profile && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-terracotta/30 bg-terracotta-soft p-5">
              <div>
                <p className="text-sm font-bold text-terracotta-ink">
                  Tu n&apos;es pas encore connecté(e)
                </p>
                <p className="mt-0.5 text-xs text-terracotta-ink/90">
                  Connecte-toi ou crée un compte pour gérer ton e-mail, ton mot de
                  passe et ton adresse de livraison.
                </p>
              </div>
              <Link
                href="/login"
                className="rounded-sm bg-terracotta px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95"
              >
                Se connecter / S&apos;inscrire →
              </Link>
            </div>
          )}

          <div className="grid gap-8 lg:grid-cols-12">
            {/* Colonne Gauche : Profil & Adresse de livraison (7 cols) */}
            <section className="rounded-2xl border border-cream-dark bg-white p-6 sm:p-8 lg:col-span-7">
              <div className="flex items-start gap-2.5 border-b border-cream-dark pb-4">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
                <div>
                  <h2 className="font-serif text-xl font-bold text-ink">
                    Coordonnées &amp; Adresse postale (facultative)
                  </h2>
                  <p className="text-xs text-muted">
                    Visible par un proche uniquement après réservation d&apos;un
                    cadeau, si tu actives l&apos;option sur ta liste.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="mt-5 flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="fullName"
                      className="mb-1.5 block text-xs font-semibold text-ink"
                    >
                      Nom / Foyer affiché
                    </label>
                    <input
                      id="fullName"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ex : Camille Dupont"
                      className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-2.5 text-sm outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="phone"
                      className="mb-1.5 block text-xs font-semibold text-ink"
                    >
                      Téléphone (suivi colis)
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+41 79 123 45 67 ou +33 6 12 34 56 78"
                      className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-2.5 text-sm outline-none focus:border-forest"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="street"
                    className="mb-1.5 block text-xs font-semibold text-ink"
                  >
                    Adresse postale
                  </label>
                  <input
                    id="street"
                    type="text"
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="14 rue des Lilas"
                    className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-2.5 text-sm outline-none focus:border-forest"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="postalCode"
                      className="mb-1.5 block text-xs font-semibold text-ink"
                    >
                      Code postal
                    </label>
                    <input
                      id="postalCode"
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="69006"
                      className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-2.5 text-sm outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="city"
                      className="mb-1.5 block text-xs font-semibold text-ink"
                    >
                      Ville
                    </label>
                    <input
                      id="city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Lyon"
                      className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-2.5 text-sm outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="country"
                      className="mb-1.5 block text-xs font-semibold text-ink"
                    >
                      Pays
                    </label>
                    <input
                      id="country"
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-2.5 text-sm outline-none focus:border-forest"
                    />
                  </div>
                </div>

                {profileNotice && (
                  <p
                    className={cn(
                      "rounded-lg px-3.5 py-2.5 text-xs font-semibold",
                      profileNotice.type === "success"
                        ? "bg-forest-soft text-forest-ink"
                        : "bg-terracotta-soft text-terracotta-ink"
                    )}
                  >
                    {profileNotice.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={savingProfile || !profile}
                  className="inline-flex items-center justify-center gap-2 self-start rounded-sm bg-forest px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Enregistrer mon adresse de livraison</span>
                </button>
              </form>
            </section>

            {/* Colonne Droite : Email, Mot de passe & Déconnexion (5 cols) */}
            <div className="flex flex-col gap-6 lg:col-span-5">
              {/* Modifier Email */}
              <section className="rounded-2xl border border-cream-dark bg-white p-6">
                <div className="flex items-start gap-2.5 border-b border-cream-dark pb-3">
                  <Mail className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
                  <h2 className="font-serif text-lg font-bold text-ink">
                    Modifier mon adresse email
                  </h2>
                </div>

                <form onSubmit={handleUpdateEmail} className="mt-4 flex flex-col gap-3">
                  <label htmlFor="newEmail" className="text-xs font-semibold text-muted">
                    Adresse email du compte
                  </label>
                  <input
                    id="newEmail"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="nouveau@email.com"
                    className="w-full rounded-xl border border-cream-dark bg-cream/40 px-3.5 py-2.5 text-sm outline-none focus:border-forest"
                  />

                  {emailNotice && (
                    <p
                      className={cn(
                        "rounded-lg px-3 py-2 text-xs font-semibold",
                        emailNotice.type === "success"
                          ? "bg-forest-soft text-forest-ink"
                          : "bg-terracotta-soft text-terracotta-ink"
                      )}
                    >
                      {emailNotice.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={savingEmail || !profile}
                    className="inline-flex items-center justify-center gap-2 rounded-sm border border-forest bg-forest-soft/70 px-4 py-2.5 text-xs font-semibold text-forest-ink transition-colors hover:bg-forest hover:text-white disabled:opacity-50"
                  >
                    {savingEmail && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Mettre à jour mon email</span>
                  </button>
                </form>
              </section>

              {/* Modifier Mot de passe */}
              <section className="rounded-2xl border border-cream-dark bg-white p-6">
                <div className="flex items-start gap-2.5 border-b border-cream-dark pb-3">
                  <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-terracotta" />
                  <h2 className="font-serif text-lg font-bold text-ink">
                    Modifier mon mot de passe
                  </h2>
                </div>

                <form onSubmit={handleUpdatePassword} className="mt-4 flex flex-col gap-3">
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    onBlur={() => setPasswordTouched(true)}
                    placeholder="Nouveau mot de passe (min. 10 caractères)"
                    aria-label="Nouveau mot de passe"
                    className={cn(
                      "w-full rounded-xl border bg-cream/40 px-3.5 py-2.5 text-sm outline-none focus:border-forest",
                      passwordTouched &&
                        !evaluatePasswordStrength(newPassword).isValid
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
                    placeholder="Confirmer le nouveau mot de passe"
                    aria-label="Confirmer le nouveau mot de passe"
                    className={cn(
                      "w-full rounded-xl border bg-cream/40 px-3.5 py-2.5 text-sm outline-none focus:border-forest",
                      confirmTouched &&
                        (!confirmPassword || confirmPassword !== newPassword)
                        ? "border-terracotta"
                        : "border-cream-dark"
                    )}
                  />

                  <PasswordCriteriaChecklist
                    password={newPassword}
                    touched={passwordTouched}
                    confirmPassword={confirmPassword}
                    confirmTouched={confirmTouched}
                  />

                  {passwordNotice && (
                    <p
                      className={cn(
                        "rounded-lg px-3 py-2 text-xs font-semibold",
                        passwordNotice.type === "success"
                          ? "bg-forest-soft text-forest-ink"
                          : "bg-terracotta-soft text-terracotta-ink"
                      )}
                    >
                      {passwordNotice.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={savingPassword || !profile}
                    className="inline-flex items-center justify-center gap-2 rounded-sm bg-terracotta px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                  >
                    {savingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Mettre à jour mon mot de passe</span>
                  </button>
                </form>
              </section>

              {/* Session & Sécurité */}
              <section className="flex items-center justify-between gap-3 rounded-2xl border border-cream-dark bg-white p-5">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-muted">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-forest" />
                  Tes données sont protégées et restent strictement privées.
                </span>
                {profile && (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-outline-variant bg-cream px-3.5 py-2 text-xs font-semibold text-ink hover:border-terracotta hover:text-terracotta"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Se déconnecter
                  </button>
                )}
              </section>

              {isAdmin && (
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-terracotta/30 bg-terracotta-soft/45 p-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-terracotta-ink">
                      Back-Office Opérateur
                    </p>
                    <p className="mt-0.5 text-xs text-ink/85">
                      Accéder aux revenus Pass, pourboires, clics affiliés et
                      notifications.
                    </p>
                  </div>
                  <Link
                    href="/admin"
                    className="inline-flex items-center gap-1.5 rounded-sm bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Ouvrir /admin
                  </Link>
                </section>
              )}
            </div>
          </div>

          {/* Zone de danger : Suppression de compte RGPD */}
          {profile && (
            <section className="rounded-2xl border border-terracotta/35 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-terracotta" />
                  <div>
                    <h2 className="font-serif text-lg font-bold text-ink">
                      Zone de danger — Supprimer mon compte
                    </h2>
                    <p className="mt-0.5 text-xs text-muted">
                      Supprime définitivement ton profil, ton adresse et tes
                      listes à tout moment. Seuls les justificatifs comptables
                      obligatoires (achats de Pass) sont conservés de façon
                      anonyme.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteConfirm((prev) => !prev);
                    setDeleteError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-terracotta/45 bg-terracotta-soft px-4 py-2 text-xs font-semibold text-terracotta-ink hover:bg-terracotta hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {showDeleteConfirm ? "Annuler" : "Supprimer mon compte"}
                </button>
              </div>

              {showDeleteConfirm && (
                <form
                  onSubmit={handleDeleteAccount}
                  className="mt-5 flex flex-col gap-3 border-t border-cream-dark pt-5"
                >
                  <label
                    htmlFor="confirm-delete-email"
                    className="text-xs font-semibold text-ink"
                  >
                    Pour confirmer, saisis ton adresse e-mail exacte (
                    <span className="font-mono">{profile.email}</span>) :
                  </label>
                  <input
                    id="confirm-delete-email"
                    type="email"
                    required
                    value={deleteConfirmEmail}
                    onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                    placeholder={profile.email}
                    className="max-w-md rounded-xl border border-cream-dark bg-cream/40 px-3.5 py-2.5 text-sm outline-none focus:border-terracotta"
                  />

                  {deleteError && (
                    <div className="rounded-lg bg-terracotta-soft px-3.5 py-2.5 text-xs text-terracotta-ink">
                      <p className="font-semibold">{deleteError.text}</p>
                      {deleteError.blockers && deleteError.blockers.length > 1 && (
                        <ul className="mt-1 list-disc pl-4">
                          {deleteError.blockers.slice(1).map((b) => (
                            <li key={b}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div>
                    <button
                      type="submit"
                      disabled={
                        deletingAccount ||
                        deleteConfirmEmail.trim().toLowerCase() !==
                          profile.email.trim().toLowerCase()
                      }
                      className="inline-flex items-center gap-2 rounded-sm bg-terracotta px-5 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                    >
                      {deletingAccount ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Supprimer définitivement mon compte</span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {profileNotice?.type === "success" && (
            <div className="flex items-center gap-2 text-xs text-forest">
              <CheckCircle2 className="h-4 w-4" />
              Modifications enregistrées ✓
            </div>
          )}
        </>
      )}
    </div>
  );
}
