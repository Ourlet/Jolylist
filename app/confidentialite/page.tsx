import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { LEGAL_ENTITY } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Politique de confidentialité (RGPD) — CadeauBot",
  description:
    "Protection des données personnelles, minimisation dès la conception, protection de l'adresse postale, sécurité Stripe et droits RGPD sur CadeauBot.",
};

export default function ConfidentialitePage() {
  return (
    <LegalPageShell
      eyebrow="Protection des données & RGPD"
      title="Politique de confidentialité"
      summary="CadeauBot applique la minimisation des données dès la conception : les invités réservent sans créer de compte et vos coordonnées restent protégées."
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
            chiffré par Supabase Auth, nom de foyer optionnel et adresse postale
            facultative. Les listes de cadeaux publiques ne sont pas indexées par
            les moteurs de recherche (<code>noindex</code>). Par défaut, votre
            adresse postale n&apos;est jamais visible aux visiteurs ; elle ne
            peut être affichée qu&apos;au proche qui vient de réserver un cadeau,
            et uniquement si vous avez explicitement activé cette option sur votre
            liste.
          </li>
          <li>
            <strong>Données sur l&apos;enfant :</strong> uniquement un prénom ou
            surnom choisi par le Parent, un âge et des centres d&apos;intérêt
            pour orienter les suggestions IA. Aucun nom de famille ni document
            d&apos;identité n&apos;est requis.
          </li>
          <li>
            <strong>Données des Invités :</strong> prénom et message optionnel
            lors d&apos;une réservation anti-doublon (sans création de compte).
            Un jeton secret d&apos;annulation est généré côté navigateur et seul
            son condensat cryptographique (<code>SHA-256</code>) est stocké en
            base. Lors d&apos;un paiement facultatif (Pass ou pourboire), les
            données de carte sont saisies exclusivement sur{" "}
            <strong>Stripe</strong> ; CadeauBot ne collecte ni ne stocke jamais de
            numéro de carte bancaire.
          </li>
          <li>
            <strong>Clics sortants vers les marchands :</strong> lorsque vous
            cliquez sur une offre via <code>/api/out</code>, seuls le marchand,
            l&apos;URL cible, le réseau affilié, la liste et le cadeau concernés
            sont enregistrés à des fins statistiques, sans adresse IP ni donnée
            nominative.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          3. Finalités et bases légales
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Exécution du contrat / service :</strong> gestion du compte
            Parent, hébergement et partage des listes, réservations anti-doublon,
            comparateur multi-marchands, alertes e-mail transactionnelles (Pass
            activé, cadeau réservé, baisse de prix).
          </li>
          <li>
            <strong>Obligations légales :</strong> conservation des pièces
            justificatives relatives aux ventes numériques (Pass Liste Magique et
            pourboires) conformément aux obligations fiscales et comptables.
          </li>
          <li>
            <strong>Sécurité et prévention des abus :</strong> limitation de débit
            en mémoire vive et protection anti-injection/SSRF sur l&apos;extraction
            de liens produits.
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
            par politiques Row-Level Security / RLS et privilèges par colonne) ;
          </li>
          <li>
            <strong>Stripe Payments Europe, Ltd.</strong> (traitement des paiements
            du Pass Liste Magique et des pourboires facultatifs) ;
          </li>
          <li>
            <strong>Vercel Inc.</strong> (hébergement applicatif web) ;
          </li>
          <li>
            <strong>Orchestration IA (n8n + Google Gemini)</strong> : utilisés
            uniquement avec les critères de l&apos;enfant (âge, passions) ou
            intitulés de jouets pour suggérer des idées et comparer les prix
            marchands publics, sans transmission d&apos;adresse postale ni de
            données bancaires.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          5. Conservation &amp; suppression immédiate du compte
        </h2>
        <p>
          Les données de profil et les listes sont conservées tant que le compte
          Parent est actif. Depuis{" "}
          <Link
            href="/dashboard/compte"
            className="font-semibold text-forest underline"
          >
            Mon compte &amp; Coordonnées
          </Link>
          , tout Parent peut supprimer définitivement et à tout moment son compte
          en autonomie : le profil, l&apos;adresse postale, les listes, les
          réservations associées et les journaux d&apos;e-mails nominatifs sont
          immédiatement supprimés ou anonymisés. Les éventuelles lignes de ventes
          numériques (<code>digital_sales</code>) soumises à l&apos;obligation
          légale de conservation comptable de 10 ans sont automatiquement
          dissociées de votre identité (clé utilisateur mise à <code>null</code>).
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
          CadeauBot ne dépose aucun cookie publicitaire ni traceur marketing
          tiers sur ses pages : seuls des stockages techniques strictement
          nécessaires à la session Parent, à la mémorisation locale du jeton de
          réservation invité et au paiement Stripe sont utilisés. Lorsque vous
          quittez CadeauBot pour consulter un site marchand partenaire, les
          éventuels cookies de suivi d&apos;affiliation relèvent de la politique du
          marchand et du réseau partenaire concernés.
        </p>
      </section>
    </LegalPageShell>
  );
}
