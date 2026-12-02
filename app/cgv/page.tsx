import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONFIG, isMediatorConfigured } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Conditions Générales d'Utilisation et de Vente (CGU / CGV) — Jolylist",
  description:
    "Conditions générales d'utilisation de Jolylist et conditions générales de vente des Pass numériques (Radar Prix IA, Pack Fête, Pack Complet).",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function CgvPage() {
  const mediatorReady = isMediatorConfigured();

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
            Cadre contractuel
          </p>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-[#1F4E3D] sm:text-4xl">
            Conditions Générales d&apos;Utilisation et de Vente
          </h1>
          <p className="mt-2 text-sm text-[#665D55]">
            En vigueur au {LEGAL_CONFIG.lastUpdated}
          </p>
        </div>

        <div className="space-y-8 rounded-3xl border border-[#DFD5C5] bg-white p-6 shadow-sm sm:p-10">
          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              Article 1 — Objet et parties
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Les présentes Conditions Générales d&apos;Utilisation et de Vente
              («&nbsp;CGU/CGV&nbsp;») régissent l&apos;accès et l&apos;usage de
              la plateforme <strong>{LEGAL_CONFIG.brandName}</strong>, éditée
              par{" "}
              <strong>
                {LEGAL_CONFIG.entityName || LEGAL_CONFIG.brandName}
              </strong>{" "}
              ({LEGAL_CONFIG.legalForm}), ainsi que la vente de Pass numériques
              optionnels aux utilisateurs créateurs de listes («&nbsp;Parents&nbsp;»).
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              L&apos;utilisation du site par un Parent ou un proche invité
              («&nbsp;Invité&nbsp;») vaut acceptation pleine et entière des
              présentes conditions.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              Article 2 — Description du service gratuit
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Jolylist propose gratuitement aux particuliers :
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#241E1A]">
              <li>
                La création et le partage de listes de cadeaux privées via un
                lien dédié ;
              </li>
              <li>
                Une première session de suggestions d&apos;idées assistée par
                intelligence artificielle par liste, ainsi que l&apos;ajout
                illimité de produits par lien URL ;
              </li>
              <li>
                La réservation gratuite et sans création de compte par les
                Invités afin d&apos;éviter les doublons ;
              </li>
              <li>
                L&apos;activation facultative par le Parent d&apos;un suivi de
                participations financières partielles effectuées directement
                hors plateforme.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              Article 3 — Achats marchands et participations directes hors
              plateforme
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              <strong>3.1. Achats chez les marchands tiers :</strong> Jolylist
              redirige les utilisateurs vers des sites e-commerce tiers. Le
              contrat de vente du cadeau est conclu exclusivement entre
              l&apos;acheteur et le marchand choisi. Jolylist n&apos;est en
              aucun cas responsable des prix finaux, de la disponibilité des
              stocks, de la livraison, des retours ou des garanties légales des
              produits achetés chez des tiers.
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              <strong>
                3.2. Participations partielles directes entre particuliers :
              </strong>{" "}
              lorsque le Parent active cette option, Jolylist se limite à
              enregistrer la promesse de participation de l&apos;Invité (mise à
              jour indicative de la jauge) et à lui communiquer les coordonnées
              choisies par le Parent (IBAN / QR code SEPA, contact Twint ou
              Wero, ou lien vers une cagnotte externe telle que PayPal, Lydia ou
              Leetchi).
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              <strong>
                Aucun fonds ne transite par Jolylist et aucune commission
                n&apos;est prélevée sur ces transferts.
              </strong>{" "}
              Le Parent est seul responsable de l&apos;exactitude de ses
              coordonnées bancaires ou de son lien externe, de la vérification
              de la réception effective des fonds sur son compte et de
              l&apos;utilisation des sommes reçues. Jolylist ne garantit pas
              l&apos;exécution effective d&apos;une promesse de virement par un
              Invité.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              Article 4 — Pass numériques optionnels et tarifs (CGV)
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Pour une liste donnée, le Parent peut acheter un Pass numérique en{" "}
              <strong>paiement unique sans abonnement</strong> :
            </p>
            <div className="overflow-x-auto rounded-2xl border border-[#DFD5C5]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#FAF6F0] text-xs uppercase tracking-wider text-[#665D55]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Formule</th>
                    <th className="px-4 py-3 font-semibold">Tarif TTC</th>
                    <th className="px-4 py-3 font-semibold">
                      Fonctionnalités débloquées pour la liste
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  <tr>
                    <td className="px-4 py-3 font-semibold text-[#1F4E3D]">
                      Radar Prix IA
                    </td>
                    <td className="px-4 py-3 font-semibold">4,90&nbsp;€</td>
                    <td className="px-4 py-3 text-[#665D55]">
                      Générations d&apos;idées IA illimitées, comparateur
                      multi-marchands complet et veille quotidienne des prix /
                      stocks.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-[#1F4E3D]">
                      Pack Fête
                    </td>
                    <td className="px-4 py-3 font-semibold">7,90&nbsp;€</td>
                    <td className="px-4 py-3 text-[#665D55]">
                      5 thèmes visuels et bannière, invitations IA avec QR code
                      imprimable PDF, suivi RSVP &amp; allergies, remerciements
                      IA personnalisés.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-[#1F4E3D]">
                      Pack Complet
                    </td>
                    <td className="px-4 py-3 font-semibold">9,90&nbsp;€</td>
                    <td className="px-4 py-3 text-[#665D55]">
                      L&apos;ensemble des fonctionnalités Radar Prix IA et Pack
                      Fête réunies pour une liste.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-[#665D55]">
              Les prix sont exprimés en euros (EUR), nets de taxes (éditeur
              suisse non assujetti à la TVA). Le paiement est sécurisé et traité
              par <strong>Stripe</strong>. L&apos;activation du Pass est
              immédiate après confirmation du paiement et reste valable pendant
              toute la durée de vie de la liste concernée.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              Article 5 — Droit de rétractation (contenus numériques)
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Conformément à l&apos;article L221-28, 13° du Code de la
              consommation français (et aux dispositions européennes
              équivalentes), le droit de rétractation de 14 jours ne peut être
              exercé pour la fourniture d&apos;un contenu ou service numérique
              pleinement exécuté immédiatement après le paiement, lorsque le
              Parent a donné son accord préalable exprès et reconnu perdre son
              droit de rétractation en cochant la case dédiée avant la
              validation de sa commande Stripe.
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              En cas de dysfonctionnement technique avéré empêchant l&apos;accès
              aux options payées, le Parent peut contacter{" "}
              <a
                href={`mailto:${LEGAL_CONFIG.contactEmail}`}
                className="font-medium text-[#1F4E3D] underline"
              >
                {LEGAL_CONFIG.contactEmail}
              </a>{" "}
              afin d&apos;obtenir une résolution rapide ou un remboursement
              commercial.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              Article 6 — Obligations des utilisateurs &amp; Responsabilité
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Le Parent s&apos;engage à ne publier que des contenus licites et
              conformes à un usage familial. Jolylist est tenu à une obligation
              de moyens quant à la disponibilité de la plateforme et à
              l&apos;actualisation des prix comparés par IA, qui dépendent des
              informations publiées par les sites marchands tiers.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              Article 7 — Réclamations, Médiation &amp; Droit applicable
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Pour toute question ou réclamation, écrivez en priorité à{" "}
              <a
                href={`mailto:${LEGAL_CONFIG.contactEmail}`}
                className="font-medium text-[#1F4E3D] underline"
              >
                {LEGAL_CONFIG.contactEmail}
              </a>
              .
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              <strong>
                Médiation de la consommation (clients résidant en France) :
              </strong>{" "}
              conformément aux articles L612-1 et suivants du Code de la
              consommation, en cas de litige non résolu par notre service
              client, vous disposez du droit de recourir gratuitement à un
              médiateur de la consommation :{" "}
              {mediatorReady ? (
                <>
                  <strong>{LEGAL_CONFIG.mediatorName}</strong>
                  {LEGAL_CONFIG.mediatorAddress
                    ? ` (${LEGAL_CONFIG.mediatorAddress})`
                    : ""}{" "}
                  —{" "}
                  <a
                    href={LEGAL_CONFIG.mediatorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#1F4E3D] underline"
                  >
                    {LEGAL_CONFIG.mediatorUrl}
                  </a>
                  .
                </>
              ) : (
                <span className="text-[#665D55]">
                  coordonnées du médiateur en cours d&apos;enregistrement (à
                  renseigner via <code>NEXT_PUBLIC_LEGAL_MEDIATOR_NAME</code> et{" "}
                  <code>NEXT_PUBLIC_LEGAL_MEDIATOR_URL</code> avant
                  l&apos;ouverture des Pass payants en France).
                </span>
              )}
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Les présentes CGU/CGV sont régies par le{" "}
              <strong>droit suisse</strong>. Pour les consommateurs résidant
              dans l&apos;Union européenne (notamment en France), cette clause
              ne prive pas le consommateur de la protection que lui assurent les
              dispositions impératives de la loi de son pays de résidence.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
