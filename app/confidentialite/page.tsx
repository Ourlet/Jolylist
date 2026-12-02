import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Politique de confidentialité & Cookies — Jolylist",
  description:
    "Protection des données personnelles (RGPD et nLPD suisse), localisation en Suisse/UE, sécurité des coordonnées bancaires et mesure d'audience sans cookie.",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function ConfidentialitePage() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] px-4 py-12 text-[#241E1A] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <Link
            href="/"
            className="text-sm font-medium text-[#1F4E3D] underline-offset-4 hover:underline"
          >
            ← Retour à l&apos;accueil
          </Link>
          <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-[#A34326]">
            RGPD (UE) &amp; nLPD (Suisse)
          </p>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-[#1F4E3D] sm:text-4xl">
            Politique de confidentialité
          </h1>
          <p className="mt-2 text-sm text-[#665D55]">
            Dernière mise à jour : {LEGAL_CONFIG.lastUpdated}
          </p>
        </div>

        <div className="space-y-8 rounded-3xl border border-[#DFD5C5] bg-white p-6 shadow-sm sm:p-10">
          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              1. Responsable du traitement
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Le responsable du traitement des données collectées sur{" "}
              <strong>{LEGAL_CONFIG.brandName}</strong> est{" "}
              <strong>
                {LEGAL_CONFIG.entityName || LEGAL_CONFIG.brandName}
              </strong>{" "}
              ({LEGAL_CONFIG.legalForm}). Pour toute demande relative à vos
              données personnelles, contactez :{" "}
              <a
                href={`mailto:${LEGAL_CONFIG.contactEmail}`}
                className="font-medium text-[#1F4E3D] underline"
              >
                {LEGAL_CONFIG.contactEmail}
              </a>
              .
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Les traitements sont conformes à la{" "}
              <strong>
                Loi fédérale suisse sur la protection des données (nLPD)
              </strong>{" "}
              et au{" "}
              <strong>
                Règlement général européen sur la protection des données (RGPD)
              </strong>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              2. Données collectées et finalités
            </h2>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#241E1A]">
              <li>
                <strong>Compte Parent :</strong> adresse e-mail, nom/foyer
                affiché, et de manière strictement facultative adresse postale
                de livraison et numéro de téléphone.{" "}
                <em>Base légale : exécution du contrat.</em>
              </li>
              <li>
                <strong>Listes &amp; profil de l&apos;événement :</strong>{" "}
                prénom ou surnom de l&apos;enfant, tranche d&apos;âge, passions,
                date/lieu de l&apos;événement et sélection de cadeaux.{" "}
                <em>Base légale : exécution du contrat.</em>
              </li>
              <li>
                <strong>
                  Coordonnées de participation directe (facultatives) :
                </strong>{" "}
                nom du bénéficiaire, IBAN/BIC, numéro Twint/Wero ou lien de
                cagnotte externe. Ces informations sont protégées en base de
                données, <strong>ne sont jamais indexées publiquement</strong>{" "}
                et ne sont transmises qu&apos;aux Invités venant de valider une
                participation sur la liste concernée.{" "}
                <em>
                  Base légale : consentement / exécution du service choisi.
                </em>
              </li>
              <li>
                <strong>Participations &amp; RSVP des Invités :</strong> prénom
                (obligatoire), adresse e-mail (facultative, pour recevoir le
                récapitulatif et le lien d&apos;annulation), message privé aux
                parents, statut de présence et notes d&apos;allergies
                alimentaires éventuelles (Pack Fête). Les noms, messages et
                allergies ne sont jamais exposés publiquement : seul le Parent
                propriétaire de la liste y accède.{" "}
                <em>
                  Base légale : exécution du service / consentement explicite
                  pour les allergies.
                </em>
              </li>
              <li>
                <strong>Paiements des Pass Premium :</strong> traités
                directement par Stripe (Jolylist ne stocke jamais vos numéros de
                carte bancaire). Seuls l&apos;identifiant de transaction, le
                montant et la date sont conservés pour la comptabilité.{" "}
                <em>Base légale : exécution du contrat et obligation légale.</em>
              </li>
            </ul>
            <p className="rounded-xl bg-[#FAF6F0] p-3.5 text-xs leading-relaxed text-[#665D55]">
              <strong>
                Opposition au démarchage téléphonique (Bloctel — France) :
              </strong>{" "}
              si vous choisissez de renseigner votre numéro de téléphone dans
              votre profil, celui-ci n&apos;est jamais utilisé à des fins de
              prospection commerciale. Conformément à l&apos;article L223-2 du
              Code de la consommation, vous pouvez vous inscrire gratuitement
              sur la liste d&apos;opposition{" "}
              <a
                href="https://www.bloctel.gouv.fr"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#1F4E3D] underline"
              >
                bloctel.gouv.fr
              </a>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              3. Hébergement, sous-traitants et intelligence artificielle
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Jolylist ne vend ni ne loue jamais vos données personnelles. Elles
              sont uniquement traitées par les sous-traitants techniques
              strictement nécessaires :
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#241E1A]">
              <li>
                <strong>Supabase (Zurich, Suisse) :</strong> base de données
                PostgreSQL sécurisée par contrôle d&apos;accès par ligne (RLS)
                et authentification.
              </li>
              <li>
                <strong>
                  Serveur d&apos;automatisation n8n (Francfort, UE) :
                </strong>{" "}
                orchestration des suggestions cadeaux et veille prix.
              </li>
              <li>
                <strong>
                  Vercel (hébergement applicatif) &amp; Resend (e-mails
                  transactionnels) :
                </strong>{" "}
                encadrés par les Clauses Contractuelles Types (CCT) et le cadre
                Data Privacy Framework.
              </li>
              <li>
                <strong>Stripe :</strong> encaissement sécurisé des Pass
                numériques.
              </li>
              <li>
                <strong>
                  Google Gemini API (offre professionnelle payante) :
                </strong>{" "}
                génération de suggestions et de textes ; aucune donnée transmise
                à l&apos;API commerciale n&apos;est utilisée pour entraîner les
                modèles d&apos;IA. Nous recommandons par ailleurs de ne saisir
                aucune donnée sensible superflue dans les champs de préférences.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              4. Durées de conservation et suppression immédiate
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#241E1A]">
              <li>
                <strong>Compte Parent, listes, IBAN, RSVP et messages :</strong>{" "}
                conservés tant que le compte est actif, ou supprimés
                immédiatement à tout moment depuis{" "}
                <Link
                  href="/dashboard/compte"
                  className="font-medium text-[#1F4E3D] underline"
                >
                  Mon compte → Supprimer mon compte
                </Link>{" "}
                (et au plus tard après 24 mois d&apos;inactivité continue).
              </li>
              <li>
                <strong>
                  Justificatifs comptables (ventes de Pass Stripe) :
                </strong>{" "}
                conservés de façon anonymisée pendant <strong>10 ans</strong>{" "}
                conformément aux obligations comptables légales (art. 958f du
                Code des obligations suisse).
              </li>
              <li>
                <strong>Statistiques agrégées de clics marchands :</strong>{" "}
                journalisées sans donnée personnelle identifiante.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              5. Cookies et mesure d&apos;audience respectueuse (sans traceur
              publicitaire)
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              <strong>
                Jolylist n&apos;utilise aucun cookie publicitaire ni de suivi
                inter-sites.
              </strong>{" "}
              Seuls des mécanismes de stockage strictement nécessaires au
              fonctionnement du service (exemptés de consentement) sont
              utilisés :
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#241E1A]">
              <li>
                Session d&apos;authentification du Parent connecté (Supabase
                Auth) ;
              </li>
              <li>
                Jeton local d&apos;annulation stocké uniquement sur le
                navigateur de l&apos;Invité ayant réservé un cadeau afin de lui
                permettre de retrouver ou d&apos;annuler sa réservation sans
                créer de compte ;
              </li>
              <li>
                <strong>Mesure d&apos;audience anonyme sans cookie :</strong>{" "}
                nous utilisons une solution de statistiques agrégées hébergée en
                Union européenne, sans dépôt de cookie ni empreinte persistante
                et sans partage avec des tiers (conforme aux critères
                d&apos;exemption CNIL et à la nLPD). Aucune donnée personnelle
                (ni prénom d&apos;enfant, ni e-mail) n&apos;est transmise à cet
                outil.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              6. Vos droits
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Conformément au RGPD et à la nLPD, vous disposez d&apos;un droit
              d&apos;accès, de rectification, de portabilité, de limitation et
              d&apos;effacement de vos données. Vous pouvez supprimer votre
              compte directement depuis votre espace personnel ou nous écrire à{" "}
              <a
                href={`mailto:${LEGAL_CONFIG.contactEmail}`}
                className="font-medium text-[#1F4E3D] underline"
              >
                {LEGAL_CONFIG.contactEmail}
              </a>{" "}
              (réponse sous 30 jours maximum).
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Vous disposez également du droit d&apos;introduire une réclamation
              auprès de l&apos;autorité compétente : le{" "}
              <strong>PFPDT</strong> (Préposé fédéral à la protection des
              données et à la transparence, Suisse) ou la <strong>CNIL</strong>{" "}
              (France).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
