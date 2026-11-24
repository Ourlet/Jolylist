import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { LEGAL_ENTITY } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Politique de confidentialité (RGPD & nLPD) — CadeauBot",
  description:
    "Protection des données personnelles (RGPD et nLPD suisse), hébergement Supabase Zurich et n8n Francfort, sécurité Stripe et opposition Bloctel sur CadeauBot.",
};

export default function ConfidentialitePage() {
  return (
    <LegalPageShell
      eyebrow="Protection des données (RGPD & nLPD)"
      title="Politique de confidentialité"
      summary="CadeauBot applique la minimisation des données dès la conception conformément au RGPD européen et à la nouvelle Loi fédérale sur la protection des données (nLPD suisse) : les invités réservent sans compte et vos coordonnées restent protégées."
      currentPath="/confidentialite"
    >
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          1. Responsable du traitement
        </h2>
        <p>
          Le responsable du traitement des données personnelles collectées sur{" "}
          <strong>{LEGAL_ENTITY.brandName}</strong> est{" "}
          <strong>{LEGAL_ENTITY.legalName}</strong> ({LEGAL_ENTITY.legalForm},{" "}
          {LEGAL_ENTITY.registeredAddress}). Pour toute question ou demande
          d&apos;exercice de droits, vous pouvez écrire à{" "}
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
          2. Données collectées, cloisonnement strict &amp; Bloctel
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Données des Parents :</strong> adresse email, mot de passe
            chiffré par Supabase Auth, nom de foyer optionnel, téléphone
            optionnel et adresse postale facultative, ainsi que les éventuelles
            coordonnées de paiement direct (IBAN, BIC, Twint, Wero ou lien de
            cagnotte externe) lorsque la participation directe est activée. Les
            listes de cadeaux publiques ne sont pas indexées par les moteurs de
            recherche (<code>noindex</code>). Par défaut, votre adresse postale
            et vos coordonnées de paiement direct ne sont jamais exposées sur la
            page publique : elles ne sont transmises qu&apos;au proche qui vient
            de valider une réservation ou une promesse de participation (et pour
            l&apos;adresse postale, uniquement si vous avez activé cette option
            sur votre liste).
          </li>
          <li>
            <strong>Opposition au démarchage téléphonique (Bloctel — Art. L223-2 C. conso) :</strong>{" "}
            CadeauBot n&apos;utilise jamais votre numéro de téléphone éventuel à
            des fins de prospection commerciale. Conformément à l&apos;article
            L223-2 du Code de la consommation, tout consommateur résidant en
            France peut s&apos;inscrire gratuitement sur la liste d&apos;opposition
            au démarchage téléphonique <strong>Bloctel</strong> (
            <code>www.bloctel.gouv.fr</code>).
          </li>
          <li>
            <strong>Données sur l&apos;enfant :</strong> uniquement un prénom ou
            surnom choisi par le Parent, un âge et des centres d&apos;intérêt
            pour orienter les suggestions IA. Aucun nom de famille ni document
            d&apos;identité n&apos;est requis.
          </li>
          <li>
            <strong>Données des Invités :</strong> prénom et message optionnel
            lors d&apos;une réservation anti-doublon ou promesse de participation
            (sans création de compte), ainsi que les réponses RSVP / allergies
            optionnelles si le module Fête est activé. Un jeton secret
            d&apos;annulation est généré pour le proche et seul son condensat
            cryptographique (<code>SHA-256</code>) est stocké en base. Lors de
            l&apos;achat d&apos;un Pass numérique par le Parent, les données de
            carte sont saisies exclusivement sur <strong>Stripe</strong> ;
            CadeauBot ne collecte ni ne stocke jamais de numéro de carte
            bancaire.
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
            Parent, hébergement et partage des listes, réservations anti-doublon
            et participations directes, comparateur multi-marchands, alertes
            e-mail transactionnelles (Pass activé, cadeau réservé, baisse de
            prix).
          </li>
          <li>
            <strong>Obligations légales :</strong> conservation des pièces
            justificatives relatives aux ventes numériques (Pass numériques
            Radar Prix IA, Pack Fête et Pack Complet) conformément aux
            obligations fiscales et comptables.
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
          4. Sous-traitants techniques &amp; localisation des données
        </h2>
        <p>
          Les données strictement nécessaires au fonctionnement du service sont
          traitées par nos prestataires techniques dans le respect du RGPD
          (clauses contractuelles types / décision d&apos;adéquation UE-Suisse /
          Data Privacy Framework) et de la nLPD suisse :
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Supabase (Zurich, Suisse) :</strong> authentification et base
            PostgreSQL hébergées en Suisse (pays reconnu adéquat par la
            Commission européenne), protégées par politiques Row-Level Security
            (RLS) et privilèges par colonne ;
          </li>
          <li>
            <strong>Orchestration n8n (Francfort-sur-le-Main, Allemagne / UE) :</strong>{" "}
            hébergement européen de nos workflows d&apos;automatisation et
            d&apos;e-mails transactionnels ;
          </li>
          <li>
            <strong>Google Gemini API (mode payant sans réentraînement) :</strong>{" "}
            traitement exclusif des critères de l&apos;enfant (âge, passions) ou
            intitulés de jouets pour suggérer des idées et comparer les prix
            publics, sans utilisation de vos données pour entraîner les modèles
            et sans transmission d&apos;adresse postale ni de données bancaires ;
          </li>
          <li>
            <strong>Stripe Payments Europe, Ltd. (Irlande / UE) :</strong>{" "}
            traitement des paiements des Pass numériques (Radar Prix IA, Pack
            Fête, Pack Complet) ;
          </li>
          <li>
            <strong>Vercel Inc. (États-Unis — certifié EU-U.S. &amp; Swiss-U.S. Data Privacy Framework) :</strong>{" "}
            hébergement applicatif web.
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
          6. Vos droits (RGPD &amp; nLPD) &amp; traceurs / cookies
        </h2>
        <p>
          Conformément au RGPD et à la nLPD suisse, vous disposez d&apos;un droit
          d&apos;accès, de rectification, d&apos;effacement, de limitation, de
          portabilité et d&apos;opposition en contactant{" "}
          <a
            href={`mailto:${LEGAL_ENTITY.contactEmail}`}
            className="font-semibold text-forest underline"
          >
            {LEGAL_ENTITY.contactEmail}
          </a>
          . Vous pouvez également introduire une réclamation auprès de la{" "}
          <strong>CNIL</strong> (<code>www.cnil.fr</code>, France) ou du{" "}
          <strong>PFPDT</strong> (Préposé fédéral à la protection des données et
          à la transparence, Suisse).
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
