import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { LEGAL_ENTITY } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Politique de confidentialité (RGPD) — CadeauBot",
  description:
    "Protection des données personnelles, cloisonnement Parent/Invité, sécurité Stripe et droits RGPD sur CadeauBot.",
};

export default function ConfidentialitePage() {
  return (
    <LegalPageShell
      eyebrow="Protection des données & RGPD"
      title="Politique de confidentialité"
      summary="CadeauBot applique le principe de minimisation des données dès la conception : les invités n'ont pas à créer de compte et ne voient jamais les adresses, e-mails ni messages privés."
      currentPath="/confidentialite"
    >
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          1. Responsable du traitement
        </h2>
        <p>
          Le responsable du traitement des données personnelles collectées sur{" "}
          <strong>{LEGAL_ENTITY.brandName}</strong> est{" "}
          <strong>{LEGAL_ENTITY.legalName}</strong> ({LEGAL_ENTITY.registeredAddress}).
          Pour toute demande liée à vos données personnelles, vous pouvez écrire à{" "}
          <a
            href={`mailto:${LEGAL_ENTITY.contactEmail}`}
            className="font-semibold text-forest underline"
          >
            {LEGAL_ENTITY.contactEmail}
          </a>
          .
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          2. Données collectées et cloisonnement strict
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Données des Parents :</strong> adresse email, mot de passe
            chiffré par Supabase Auth, nom de foyer, téléphone et adresse postale
            de livraison (nécessaires uniquement pour l&apos;expédition des
            cadeaux commandés). Les listes de cadeaux publiques ne sont pas
            indexées par les moteurs de recherche (<code>noindex</code>) et
            n&apos;exposent jamais vos coordonnées aux visiteurs.
          </li>
          <li>
            <strong>Données sur l&apos;enfant :</strong> uniquement un prénom ou
            surnom choisi par le Parent, une tranche d&apos;âge et des centres
            d&apos;intérêt pour orienter les suggestions IA. Aucun nom de famille
            ou document d&apos;identité n&apos;est requis.
          </li>
          <li>
            <strong>Données des Invités :</strong> prénom saisi et mot optionnel
            transmis en privé aux Parents (jamais visibles aux autres invités).
            Les données bancaires sont saisies et traitées exclusivement sur les
            pages hébergées par <strong>Stripe</strong> ; CadeauBot ne collecte ni
            ne stocke jamais de numéro de carte bancaire.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          3. Finalités et bases légales
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Exécution du contrat / mandat de conciergerie :</strong>{" "}
            gestion du compte parent, hébergement des listes, encaissement Stripe,
            comparatif marchands, passage et suivi des commandes, notifications
            e-mail transactionnelles.
          </li>
          <li>
            <strong>Obligations légales :</strong> conservation des écritures du
            Grand Livre comptable et pièces justificatives de paiement/remboursement.
          </li>
          <li>
            <strong>Sécurité et prévention de la fraude :</strong> journalisation
            technique minimale et limitation de débit sur les formulaires.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          4. Sous-traitants techniques
        </h2>
        <p>
          Les données strictement nécessaires au fonctionnement du service sont
          traitées par nos prestataires techniques :
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Supabase</strong> (authentification et base PostgreSQL protégée
            par politiques Row-Level Security / RLS) ;
          </li>
          <li>
            <strong>Stripe Payments Europe, Ltd.</strong> (traitement des paiements
            CB, Apple Pay, Google Pay et remboursements) ;
          </li>
          <li>
            <strong>Vercel Inc.</strong> (hébergement applicatif web) ;
          </li>
          <li>
            <strong>Orchestration IA (n8n + Google Gemini)</strong> : utilisés
            uniquement avec les critères de l&apos;enfant (âge, passions) ou
            intitulés de jouets pour générer des idées et comparer des offres
            marchandes publiques, sans transmission d&apos;adresse postale ni de
            données bancaires.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          5. Conservation &amp; suppression du compte en autonomie
        </h2>
        <p>
          Les données de profil et les listes sont conservées tant que le compte
          Parent est actif. Depuis{" "}
          <Link
            href="/dashboard/compte"
            className="font-semibold text-forest underline"
          >
            Mon compte &amp; Adresse
          </Link>
          , tout Parent peut supprimer définitivement son compte dès lors
          qu&apos;aucune cagnotte non soldée ni commande en cours ne subsiste :
          le profil, l&apos;adresse postale, les listes et les journaux d&apos;e-mails
          nominatifs sont immédiatement supprimés ou anonymisés, tandis que les
          écritures comptables légales sont conservées de manière anonyme (sans
          lien vers le compte supprimé) pendant la durée légale de 10 ans.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          6. Vos droits RGPD &amp; traceurs / cookies
        </h2>
        <p>
          Conformément au Règlement Général sur la Protection des Données (RGPD),
          vous disposez d&apos;un droit d&apos;accès, de rectification,
          d&apos;effacement, de limitation, de portabilité et d&apos;opposition en
          contactant{" "}
          <a
            href={`mailto:${LEGAL_ENTITY.contactEmail}`}
            className="font-semibold text-forest underline"
          >
            {LEGAL_ENTITY.contactEmail}
          </a>
          . Vous pouvez également introduire une réclamation auprès de la CNIL
          (www.cnil.fr).
        </p>
        <p>
          CadeauBot n&apos;utilise aucun cookie publicitaire ni de suivi marketing
          tiers : seuls des stockages techniques strictement nécessaires à
          l&apos;authentification Parent et au paiement Stripe sont utilisés.
        </p>
      </section>
    </LegalPageShell>
  );
}
