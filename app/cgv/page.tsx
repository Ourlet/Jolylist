import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { LEGAL_ENTITY } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "CGU / CGV — Pass Numériques & Affiliation — CadeauBot",
  description:
    "Conditions générales d'utilisation et de vente CadeauBot : offre gratuite Freemium, Pass numériques (Radar Prix IA 4,90 € TTC, Pack Fête 7,90 € TTC, Pack Complet 9,90 € TTC), paiement direct entre proches (0 % frais), transparence affiliation et médiation.",
};

export default function CgvPage() {
  return (
    <LegalPageShell
      eyebrow="Cadre contractuel & Transparence V2"
      title="Conditions Générales d'Utilisation & de Vente"
      summary="Ce document encadre l'utilisation gratuite et payante de CadeauBot (édité en Raison individuelle de droit suisse à destination des utilisateurs en France et Suisse romande), la vente des Pass numériques (4,90 €, 7,90 € et 9,90 € TTC), le paiement direct entre proches sans frais ainsi que nos liens affiliés marchands."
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
          directement auprès des sites marchands tiers via un comparateur de prix,
          ou de participer directement auprès des Parents sans frais.
        </p>
        <p>
          <strong>
            CadeauBot n&apos;encaisse jamais de fonds pour le compte d&apos;un
            tiers, ne gère aucune cagnotte financière interne et n&apos;agit à
            aucun titre comme mandataire d&apos;achat ou prestataire de services
            de paiement.
          </strong>{" "}
          Les seuls paiements traités sur CadeauBot via{" "}
          <strong>Stripe</strong> concernent exclusivement les{" "}
          <strong>Pass numériques facultatifs</strong> fournis directement par{" "}
          {LEGAL_ENTITY.brandName} (<strong>Radar Prix IA</strong>,{" "}
          <strong>Pack Fête</strong> et <strong>Pack Complet</strong>).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          2. Offre Gratuite (Freemium) &amp; Pass Numériques (4,90 € / 7,90 € / 9,90 € TTC)
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Offre Gratuite (0 €) :</strong> la création de compte Parent,
            la création et le partage de listes, la réservation anti-doublon par
            les proches, la participation partielle directe entre proches (0 % de
            frais via IBAN / QR-facture suisse SIX / QR SEPA / Twint / Wero ou
            cagnotte externe), l&apos;ajout d&apos;articles manuellement ou par
            URL, les générations de suggestions IA découverte et un aperçu du
            comparateur de prix sont accessibles gratuitement.
          </li>
          <li>
            <strong>Radar Prix IA (4,90 € TTC par liste) :</strong> paiement
            numérique unique débloquant immédiatement pour la liste concernée les
            générations IA étendues, l&apos;accès complet au comparateur
            multi-marchands pour tous les cadeaux disponibles et la veille
            quotidienne des baisses de prix.
          </li>
          <li>
            <strong>Pack Fête (7,90 € TTC par liste) :</strong> paiement
            numérique unique débloquant immédiatement pour la liste concernée les
            5 thèmes visuels, le mot d&apos;accueil, la bannière de couverture,
            les invitations IA avec QR code imprimable, le suivi RSVP &amp;
            allergies et les remerciements IA.
          </li>
          <li>
            <strong>Pack Complet (9,90 € TTC par liste) :</strong> paiement
            numérique unique, sans abonnement ni renouvellement automatique,
            réunissant l&apos;ensemble des avantages du Pack Fête et du Radar
            Prix IA pour une même liste.
          </li>
          <li>
            Le paiement d&apos;un Pass s&apos;effectue par carte bancaire, Apple
            Pay ou Google Pay via <strong>Stripe Checkout</strong>. La facture ou
            le justificatif Stripe fait foi.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          3. Exécution immédiate &amp; droit de rétractation (Art. L221-28)
        </h2>
        <p>
          Les Pass numériques (4,90 €, 7,90 € ou 9,90 € TTC) constituent la
          fourniture d&apos;un contenu ou service numérique non fourni sur support
          matériel, activé immédiatement sur la liste dès confirmation du paiement
          Stripe.
        </p>
        <p>
          Conformément à l&apos;article{" "}
          <strong>L221-28 13° du Code de la consommation</strong>, avant de
          régler un Pass (4,90 €, 7,90 € ou 9,90 € TTC), le Parent donne son{" "}
          <strong>
            accord préalable exprès pour l&apos;exécution immédiate du service
          </strong>{" "}
          et reconnaît renoncer expressément à son droit de rétractation de 14
          jours une fois le Pass activé sur sa liste.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          4. Participation partielle directe entre proches (0 % de frais)
        </h2>
        <p>
          Les Invités peuvent réserver un cadeau, consulter les liens marchands
          et participer à un cadeau gratuitement et sans création de compte.
          Lorsque le Parent active la participation directe, les virements
          bancaires (IBAN, QR-facture suisse SIX, QR SEPA EPC), paiements
          instantanés (Twint, Wero) ou transferts vers une cagnotte externe
          (PayPal, Lydia/Sumeria, Leetchi…) s&apos;effectuent{" "}
          <strong>directement entre l&apos;Invité et le Parent</strong>, sans
          aucun transit de fonds par CadeauBot ni aucune commission prélevée par
          l&apos;éditeur.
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
          Un Parent peut choisir d&apos;activer la participation partielle
          directe (virement IBAN / QR-facture suisse SIX / QR SEPA / Twint /
          Wero) ou d&apos;afficher un lien vers une solution de cagnotte externe
          (PayPal.me, Lydia/Sumeria, Leetchi…). Ces moyens de réception sont
          configurés sous la seule responsabilité du Parent ; CadeauBot
          n&apos;intervient pas dans ces transferts et n&apos;y prélève aucune
          commission.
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
