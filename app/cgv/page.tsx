import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { LEGAL_ENTITY } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "CGU / CGV — Pass Liste Magique & Affiliation — CadeauBot",
  description:
    "Conditions générales d'utilisation et de vente CadeauBot : offre gratuite Freemium, Pass Liste Magique à 6,90 € TTC, pourboire facultatif, transparence affiliation, médiation et comparateur IA.",
};

export default function CgvPage() {
  return (
    <LegalPageShell
      eyebrow="Cadre contractuel & Transparence V2"
      title="Conditions Générales d'Utilisation & de Vente"
      summary="Ce document encadre l'utilisation gratuite et payante de CadeauBot (édité en Raison individuelle de droit suisse à destination des utilisateurs en France et Suisse romande), la vente du Pass Liste Magique (6,90 € TTC) ainsi que nos liens affiliés marchands."
      currentPath="/cgv"
    >
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          1. Objet et rôle d&apos;éditeur SaaS / comparateur (zéro fonds tiers)
        </h2>
        <p>
          <strong>{LEGAL_ENTITY.brandName}</strong> (édité par{" "}
          {LEGAL_ENTITY.legalName}, {LEGAL_ENTITY.legalForm}, établi en Suisse à{" "}
          {LEGAL_ENTITY.registeredAddress}) est un service logiciel en ligne
          permettant aux Parents de composer des listes de cadeaux assistées par
          intelligence artificielle, aux Invités de{" "}
          <strong>réserver un cadeau sans doublon</strong> puis d&apos;acheter
          directement auprès des sites marchands tiers via un comparateur de prix.
        </p>
        <p>
          <strong>
            CadeauBot n&apos;encaisse jamais de fonds pour le compte d&apos;un
            tiers, ne gère aucune cagnotte financière interne et n&apos;agit à
            aucun titre comme mandataire d&apos;achat ou prestataire de services
            de paiement.
          </strong>{" "}
          Les seuls paiements traités sur CadeauBot via{" "}
          <strong>Stripe</strong> concernent exclusivement des services
          numériques fournis directement par {LEGAL_ENTITY.brandName} (le{" "}
          <strong>Pass Liste Magique</strong> et les éventuels{" "}
          <strong>pourboires facultatifs</strong>).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          2. Offre Gratuite (Freemium) &amp; Pass Liste Magique (6,90 € TTC)
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Offre Gratuite :</strong> la création de compte Parent, la
            création et le partage de listes, la réservation anti-doublon par les
            proches, l&apos;ajout d&apos;articles par URL, 2 générations de
            suggestions IA par liste et 1 aperçu du comparateur de prix sont
            accessibles gratuitement.
          </li>
          <li>
            <strong>Pass Liste Magique (6,90 € TTC par liste) :</strong> paiement
            numérique unique, sans abonnement ni renouvellement automatique,
            débloquant immédiatement pour la liste concernée : les générations IA
            avancées (jusqu&apos;à 20 par jour), l&apos;accès complet au
            comparateur multi-marchands pour tous les cadeaux disponibles, la
            veille quotidienne des baisses de prix (≥ 10 %) avec alertes e-mail,
            et l&apos;affichage facultatif d&apos;un lien de cagnotte externe
            personnel.
          </li>
          <li>
            Le paiement du Pass s&apos;effectue par carte bancaire, Apple Pay ou
            Google Pay via <strong>Stripe Checkout</strong>. La facture ou le
            justificatif Stripe fait foi.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          3. Exécution immédiate &amp; droit de rétractation (Art. L221-28)
        </h2>
        <p>
          Le Pass Liste Magique constitue la fourniture d&apos;un contenu ou
          service numérique non fourni sur support matériel, activé immédiatement
          sur la liste dès confirmation du paiement Stripe.
        </p>
        <p>
          Conformément à l&apos;article{" "}
          <strong>L221-28 13° du Code de la consommation</strong>, avant de
          régler les 6,90 € TTC, le Parent donne son{" "}
          <strong>
            accord préalable exprès pour l&apos;exécution immédiate du service
          </strong>{" "}
          et reconnaît renoncer expressément à son droit de rétractation de 14
          jours une fois le Pass activé sur sa liste.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          4. Pourboire facultatif invité
        </h2>
        <p>
          Les Invités peuvent réserver un cadeau et consulter les liens
          marchands gratuitement et sans création de compte. S&apos;ils le
          souhaitent, ils ont la possibilité de verser un{" "}
          <strong>pourboire libre et facultatif</strong> (de 1,00 € à 50,00 €)
          pour soutenir l&apos;hébergement et l&apos;accès gratuit de
          CadeauBot. Ce pourboire rémunère exclusivement l&apos;éditeur et n&apos;est
          jamais reversé ni affecté au financement d&apos;un cadeau.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          5. Liens affiliés &amp; classement du comparateur de prix (Art. L111-7)
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Transparence affiliation :</strong> certains liens sortants
            vers les marchands (via notre route de redirection{" "}
            <code>/api/out</code>) contiennent un identifiant d&apos;affiliation
            (notamment Amazon Partenaires, Skimlinks ou partenaires directs).{" "}
            <strong>
              CadeauBot peut percevoir une commission sur les achats éligibles,
              sans aucun surcoût pour l&apos;utilisateur.
            </strong>
          </li>
          <li>
            <strong>Critères de classement :</strong> les offres affichées dans
            le comparateur sont classées prioritairement par prix TTC indicatif
            croissant parmi les résultats disponibles en stock relevés au moment
            de l&apos;analyse (et mis en cache jusqu&apos;à 24 heures). Les
            marchands non suivis ne figurent pas au comparateur ; la relation
            commerciale d&apos;affiliation n&apos;altère pas l&apos;ordre par
            prix croissant des offres comparées.
          </li>
          <li>
            Les prix et disponibilités affichés sur CadeauBot restent
            indicatifs : seul le prix figurant sur le site du marchand au moment
            du paiement fait foi.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          6. Achats chez les marchands tiers &amp; lien de cagnotte externe
        </h2>
        <p>
          Lorsque l&apos;Invité clique sur une offre et finalise son achat sur
          un site tiers (Fnac, Decathlon, Oxybul, Amazon, Cultura, etc.), le
          contrat de vente est conclu exclusivement entre l&apos;Invité et ce
          marchand tiers. La livraison, la facturation, les retours et les
          garanties légales ou commerciales relèvent uniquement du marchand
          vendeur.
        </p>
        <p>
          Dans le cadre du Pass Liste Magique, un Parent peut choisir d&apos;afficher
          un lien vers une solution de cagnotte ou de paiement entre proches
          externe (Twint, PayPal.me, Wero, Lydia…). Ce lien est configuré sous
          la seule responsabilité du Parent ; CadeauBot n&apos;intervient pas
          dans ces transferts et n&apos;y prélève aucune commission.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          7. Transparence IA (EU AI Act), médiation &amp; droit applicable
        </h2>
        <p>
          Les suggestions d&apos;idées et comparatifs tarifaires sont assistés
          par des systèmes d&apos;intelligence artificielle (Google Gemini via
          n8n) dont l&apos;utilisation reste facultative et soumise au contrôle du
          Parent lors de la sélection des cadeaux.
        </p>
        <p>
          <strong>Médiation de la consommation (France — Art. L612-1 C. conso) :</strong>{" "}
          en cas de litige non résolu après réclamation préalable écrite auprès de{" "}
          <a
            href={`mailto:${LEGAL_ENTITY.contactEmail}`}
            className="font-semibold text-forest underline"
          >
            {LEGAL_ENTITY.contactEmail}
          </a>
          , le consommateur résidant en France peut recourir gratuitement au
          médiateur de la consommation :{" "}
          <strong>{LEGAL_ENTITY.mediatorName}</strong> ({LEGAL_ENTITY.mediatorUrl}
          ), ou saisir la plateforme européenne de règlement en ligne des
          litiges.
        </p>
        <p>
          Les présentes conditions sont régies par le droit suisse pour
          l&apos;éditeur, sous réserve des dispositions impératives plus
          protectrices applicables au pays de résidence du consommateur (notamment
          le droit français de la consommation pour les résidents en France).
          Consultez également notre{" "}
          <Link
            href="/confidentialite"
            className="font-semibold text-forest underline"
          >
            Politique de confidentialité
          </Link>{" "}
          et nos{" "}
          <Link
            href="/mentions-legales"
            className="font-semibold text-forest underline"
          >
            Mentions légales
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
