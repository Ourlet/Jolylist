import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { LEGAL_ENTITY } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "CGV & Mandat d'achat conciergerie — CadeauBot",
  description:
    "Conditions générales d'utilisation, de vente et mandat d'achat conciergerie CadeauBot : fonctionnement de la cagnotte, frais 5 % + 0,50 € plafonnés à 9 €, IA supervisée et remboursements Stripe.",
};

export default function CgvPage() {
  return (
    <LegalPageShell
      eyebrow="Cadre contractuel & Paiements"
      title="Conditions Générales & Mandat d'achat conciergerie"
      summary="Ce document encadre l'utilisation de CadeauBot par les Parents créateurs de listes et par les Invités contributeurs, ainsi que le mandat d'achat confié à la conciergerie CadeauBot."
      currentPath="/cgv"
    >
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          1. Objet et rôle de mandataire de conciergerie
        </h2>
        <p>
          <strong>{LEGAL_ENTITY.brandName}</strong> (édité par{" "}
          {LEGAL_ENTITY.legalName}) propose un service combinant la création de
          listes de cadeaux assistée par intelligence artificielle, la collecte de
          participations affectées via <strong>Stripe Checkout</strong>, et
          l&apos;achat pour compte auprès de sites marchands tiers dans le cadre
          d&apos;un <strong>mandat d&apos;achat conciergerie</strong>.
        </p>
        <p>
          En créant et en publiant une liste, le Parent donne mandat à{" "}
          {LEGAL_ENTITY.brandName} pour encaisser les participations destinées
          exclusivement au financement des cadeaux sélectionnés et pour exécuter
          les achats correspondants dès validation humaine par le Parent.{" "}
          <strong>
            Aucun virement d&apos;espèces ou versement financier direct n&apos;est
            effectué sur un compte bancaire personnel du Parent
          </strong>
          , garantissant l&apos;affectation stricte des fonds aux cadeaux ou bons
          d&apos;achat.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          2. Fonctionnement de la cagnotte &amp; report automatique (Waterfall)
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Les Invités participent librement sans création de compte, à partir
            d&apos;un montant minimum de 1,00 €.
          </li>
          <li>
            Chaque participation est affectée en priorité au cadeau choisi. Si une
            participation dépasse le reste à financer sur ce cadeau, ou si le
            cadeau est déjà financé à 100 % et que l&apos;Invité confirme quand
            même sa contribution, l&apos;excédent est automatiquement reporté sur
            le cadeau suivant encore ouvert dans la liste.
          </li>
          <li>
            Lorsque tous les cadeaux de la liste atteignent 100 %, les éventuels
            surplus sont crédités sur la ligne de{" "}
            <strong>bonus d&apos;économies</strong> de la liste.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          3. Tarification transparente &amp; TVA
        </h2>
        <p>
          La création de compte parent et la composition de listes sont gratuites.
          Lors de chaque paiement par carte bancaire (ou Apple Pay / Google Pay)
          via Stripe, des{" "}
          <strong>
            frais de conciergerie et de paiement sécurisé de 5 % + 0,50 € par
            transaction, plafonnés à 9,00 € maximum
          </strong>
          , s&apos;ajoutent au montant net affecté au cadeau. Leur montant exact
          est toujours affiché en clair avant confirmation du paiement.
        </p>
        <p>
          100 % du montant net de participation est affecté au financement du
          cadeau. Les sommes encaissées pour le compte des cadeaux constituent des
          fonds affectés sous mandat de débours ; seule la prestation de
          conciergerie constitue le chiffre d&apos;affaires du service et supporte
          la TVA applicable selon le régime fiscal de l&apos;éditeur.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          4. Transparence IA (EU AI Act) &amp; validation humaine en 2 étapes
        </h2>
        <p>
          L&apos;agent d&apos;intelligence artificielle (Gemini via n8n) propose
          des idées de cadeaux lors de la composition et réalise en lecture seule
          une comparaison indicative des prix et disponibilités chez différents
          marchands une fois un cadeau financé à 100 %.{" "}
          <strong>
            Aucun achat réel n&apos;est déclenché automatiquement sans
            validation explicite du Parent
          </strong>{" "}
          dans son tableau de bord.
        </p>
        <p>
          100 % des économies réalisées lorsqu&apos;une offre validée et
          commandée coûte moins cher que le montant collecté sont créditées sur le
          bonus d&apos;économies de la liste du Parent.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          5. Surcoût marchand, cadeaux partiels, reliquats &amp; cartes-cadeaux
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Offre marchande supérieure au budget :</strong> si le Parent
            sélectionne un marchand plus cher que le montant collecté (ex. par
            préférence d&apos;enseigne), il règle uniquement la différence via
            Stripe avant transmission de la commande à la conciergerie.
          </li>
          <li>
            <strong>Cadeaux partiellement financés :</strong> le Parent peut à
            tout moment compléter le solde par carte bancaire (avec frais de
            conciergerie plafonnés), réaffecter le montant collecté vers un autre
            cadeau ouvert de sa liste, ou demander la conversion en carte-cadeau
            ou bon d&apos;achat.
          </li>
          <li>
            <strong>Cartes-cadeaux &amp; bons d&apos;achat :</strong> la
            conversion d&apos;une cagnotte ou d&apos;un bonus en carte-cadeau (ex.
            carte multi-enseignes à montant exact ou enseigne dédiée selon les
            coupures disponibles chez l&apos;émetteur) est traitée manuellement
            par l&apos;opérateur conciergerie.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          6. Livraison, garanties &amp; remboursements
        </h2>
        <p>
          Les commandes validées sont passées auprès des marchands avec livraison
          à l&apos;adresse renseignée par le Parent dans son compte. Le Parent est
          responsable de l&apos;exactitude de cette adresse avant toute validation
          de commande. Les produits bénéficient des garanties légales et
          commerciales des marchands vendeurs ; CadeauBot assiste le Parent pour
          transmettre les informations de suivi et de service après-vente.
        </p>
        <p>
          En cas d&apos;indisponibilité définitive ou d&apos;annulation justifiée
          avant expédition, le Parent peut choisir un produit équivalent, un
          report sur sa liste ou l&apos;annulation : tout remboursement financier
          effectué via Stripe est strictement recrédité sur le{" "}
          <strong>moyen de paiement d&apos;origine du contributeur</strong> (jamais
          en espèces ni vers un autre compte).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">
          7. Droit applicable &amp; réclamations
        </h2>
        <p>
          Les présentes conditions sont soumises au droit français (sous réserve
          des dispositions impératives applicables au pays de résidence du
          consommateur dans l&apos;UE/EEE). Pour toute question ou réclamation
          relative à une participation ou une commande, contactez :{" "}
          <a
            href={`mailto:${LEGAL_ENTITY.contactEmail}`}
            className="font-semibold text-forest underline"
          >
            {LEGAL_ENTITY.contactEmail}
          </a>
          . Consultez également notre{" "}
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
