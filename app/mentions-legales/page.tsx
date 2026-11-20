import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { LEGAL_ENTITY } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Mentions légales — CadeauBot",
  description:
    "Informations légales sur l'éditeur, l'hébergement et les prestataires de paiement de CadeauBot.",
};

export default function MentionsLegalesPage() {
  return (
    <LegalPageShell
      eyebrow="Informations réglementaires"
      title="Mentions légales"
      summary="Identité de l'éditeur, directeur de publication, hébergement et prestataire de services de paiement du site CadeauBot."
      currentPath="/mentions-legales"
    >
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          1. Éditeur du service
        </h2>
        <dl className="grid gap-2 rounded-xl border border-cream-dark bg-cream/40 p-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
              Nom du service
            </dt>
            <dd className="font-semibold text-ink">{LEGAL_ENTITY.brandName}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
              Raison sociale / Exploitant
            </dt>
            <dd className="font-semibold text-ink">{LEGAL_ENTITY.legalName}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
              Forme juridique
            </dt>
            <dd className="text-ink">{LEGAL_ENTITY.legalForm}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
              Immatriculation (SIRET / RCS)
            </dt>
            <dd className="text-ink">{LEGAL_ENTITY.siret}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
              Adresse du siège social
            </dt>
            <dd className="text-ink">{LEGAL_ENTITY.registeredAddress}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
              Directeur de la publication
            </dt>
            <dd className="text-ink">{LEGAL_ENTITY.directorName}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
              Contact support &amp; réclamations
            </dt>
            <dd>
              <a
                href={`mailto:${LEGAL_ENTITY.contactEmail}`}
                className="font-semibold text-forest underline"
              >
                {LEGAL_ENTITY.contactEmail}
              </a>
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          2. Hébergement applicatif &amp; base de données
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Hébergement web :</strong> Vercel Inc., 440 N Barranca Ave
            #4133, Covina, CA 91723, États-Unis (infrastructure cloud distribuée).
          </li>
          <li>
            <strong>Base de données &amp; authentification :</strong> Supabase
            Inc. (PostgreSQL géré avec chiffrement et contrôle d&apos;accès RLS).
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          3. Services de paiement sécurisés
        </h2>
        <p>
          Les paiements par carte bancaire, Apple Pay et Google Pay sont assurés
          par <strong>Stripe Payments Europe, Ltd.</strong> (1 Grand Canal Street
          Lower, Grand Canal Dock, Dublin, Irlande), établissement de monnaie
          électronique agréé.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          4. Propriété intellectuelle &amp; transparence IA
        </h2>
        <p>
          L&apos;ensemble des contenus éditoriaux, interfaces, codes et marques{" "}
          {LEGAL_ENTITY.brandName} sont protégés par le droit de la propriété
          intellectuelle. Les marques marchandes citées ou liées depuis une liste
          appartiennent à leurs propriétaires respectifs. Conformément au
          règlement européen sur l&apos;IA (EU AI Act), les utilisateurs sont
          informés que les suggestions de cadeaux et vérifications tarifaires
          sont assistées par des systèmes d&apos;IA sous supervision humaine des
          Parents et de la conciergerie.
        </p>
        <p>
          Voir aussi :{" "}
          <Link href="/cgv" className="font-semibold text-forest underline">
            CGV &amp; Mandat d&apos;achat
          </Link>{" "}
          •{" "}
          <Link
            href="/confidentialite"
            className="font-semibold text-forest underline"
          >
            Politique de confidentialité
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
