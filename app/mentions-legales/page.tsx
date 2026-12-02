import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONFIG, isLegalIdentityComplete } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Mentions légales — Jolylist",
  description:
    "Mentions légales, éditeur, hébergement, transparence affiliation et intelligence artificielle de la plateforme Jolylist.",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function MentionsLegalesPage() {
  const identityReady = isLegalIdentityComplete();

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
            Informations légales
          </p>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-[#1F4E3D] sm:text-4xl">
            Mentions légales
          </h1>
          <p className="mt-2 text-sm text-[#665D55]">
            Dernière mise à jour : {LEGAL_CONFIG.lastUpdated}
          </p>
        </div>

        {!identityReady && (
          <div className="mb-8 rounded-2xl border border-[#A34326]/30 bg-[#FBECE7] p-4 text-sm text-[#7A2E17]">
            <strong>Mode pré-lancement :</strong> renseignez{" "}
            <code>NEXT_PUBLIC_LEGAL_ENTITY_NAME</code>,{" "}
            <code>NEXT_PUBLIC_LEGAL_ADDRESS</code> et{" "}
            <code>NEXT_PUBLIC_LEGAL_CONTACT_EMAIL</code> avant l&apos;ouverture
            commerciale (Stripe Live / régies d&apos;affiliation).
          </div>
        )}

        <div className="space-y-8 rounded-3xl border border-[#DFD5C5] bg-white p-6 shadow-sm sm:p-10">
          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              1. Éditeur du site
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Le site <strong>{LEGAL_CONFIG.brandName}</strong> (accessible à
              l&apos;adresse{" "}
              <span className="font-medium">{LEGAL_CONFIG.appUrl}</span>) est
              édité par :
            </p>
            <ul className="space-y-1.5 rounded-2xl bg-[#FAF6F0] p-4 text-sm text-[#241E1A]">
              <li>
                <strong>Éditeur :</strong>{" "}
                {LEGAL_CONFIG.entityName ||
                  "Jolylist (éditeur en cours de finalisation)"}
              </li>
              <li>
                <strong>Statut juridique :</strong> {LEGAL_CONFIG.legalForm}
              </li>
              {LEGAL_CONFIG.ide ? (
                <li>
                  <strong>Numéro d&apos;identification (IDE) :</strong>{" "}
                  {LEGAL_CONFIG.ide}
                </li>
              ) : (
                <li>
                  <strong>Registre du commerce &amp; TVA :</strong> activité
                  indépendante de droit suisse non inscrite au Registre du
                  commerce (chiffre d&apos;affaires inférieur au seuil légal de
                  100&nbsp;000&nbsp;CHF) et non assujettie à la TVA.
                </li>
              )}
              <li>
                <strong>Adresse :</strong>{" "}
                {LEGAL_CONFIG.address ||
                  "Suisse (communiquée sur demande à l'adresse ci-dessous)"}
              </li>
              <li>
                <strong>Directeur de la publication :</strong>{" "}
                {LEGAL_CONFIG.director ||
                  LEGAL_CONFIG.entityName ||
                  "Le responsable de publication"}
              </li>
              <li>
                <strong>Contact électronique :</strong>{" "}
                <a
                  href={`mailto:${LEGAL_CONFIG.contactEmail}`}
                  className="font-medium text-[#1F4E3D] underline underline-offset-2"
                >
                  {LEGAL_CONFIG.contactEmail}
                </a>
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              2. Hébergement &amp; Infrastructure technique
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Pour garantir la rapidité d&apos;affichage et la protection des
              données en Suisse et dans l&apos;Union européenne, Jolylist
              s&apos;appuie sur les prestataires suivants :
            </p>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#241E1A]">
              <li>
                <strong>Application web :</strong> Vercel Inc., 440 N Barranca
                Ave #4133, Covina, CA 91723, États-Unis (diffusion sécurisée
                HTTPS).
              </li>
              <li>
                <strong>Base de données &amp; authentification :</strong>{" "}
                Supabase Inc. — données hébergées en{" "}
                <strong>Suisse (région Zurich, AWS eu-central-2)</strong>.
              </li>
              <li>
                <strong>Automatisations &amp; comparateur :</strong> serveur
                dédié situé en{" "}
                <strong>Allemagne (Francfort, Union européenne)</strong>.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              3. Nature du service &amp; Absence d&apos;intermédiation financière
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Jolylist est un outil numérique d&apos;édition de listes de
              cadeaux, de comparaison d&apos;offres marchandes et de
              coordination entre proches (réservations sans doublon et suivi de
              participations).
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              <strong>
                Jolylist ne vend aucun produit physique, n&apos;encaisse ni ne
                détient aucun fonds pour le compte de tiers.
              </strong>{" "}
              Les achats de cadeaux s&apos;effectuent directement sur les sites
              des marchands partenaires, et les participations financières
              partielles éventuelles s&apos;effectuent directement entre
              particuliers (virement bancaire, Twint, Wero ou lien de cagnotte
              externe choisi par le parent), sans aucune commission ni
              intervention de Jolylist.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              4. Transparence sur l&apos;affiliation et le classement des offres
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Certains liens vers des boutiques marchandes (accessibles via nos
              boutons d&apos;achat) sont des <strong>liens affiliés</strong>.
              Lorsque vous effectuez un achat après avoir cliqué sur l&apos;un
              de ces liens, Jolylist peut percevoir une commission versée par le
              marchand, <strong>sans aucun surcoût pour vous</strong>.
            </p>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Le classement des offres comparées repose sur le prix total relevé
              (par ordre croissant) et la disponibilité détectée au moment de
              l&apos;analyse ; l&apos;existence d&apos;un partenariat
              d&apos;affiliation n&apos;influence pas l&apos;ordre d&apos;affichage
              des prix. Les prix et stocks affichés restent indicatifs : seul le
              prix affiché sur le site du marchand au moment de la commande fait
              foi.
            </p>
            <p className="rounded-xl border border-[#EFE8DC] bg-[#FAF6F0] p-3.5 text-sm italic text-[#665D55]">
              En tant que Partenaire Amazon, je réalise un bénéfice sur les
              achats remplissant les conditions requises.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              5. Transparence sur l&apos;intelligence artificielle (EU AI Act)
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              Conformément à l&apos;article 50 du Règlement européen sur
              l&apos;intelligence artificielle (EU AI Act), Jolylist informe ses
              utilisateurs que des systèmes d&apos;IA générative sont utilisés
              pour suggérer des idées cadeaux, comparer les offres publiques en
              ligne et rédiger des propositions de textes d&apos;invitation ou
              de remerciement. Chaque contenu généré reste modifiable et validé
              par le parent avant publication ou envoi.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#1F4E3D]">
              6. Propriété intellectuelle
            </h2>
            <p className="text-sm leading-relaxed text-[#241E1A]">
              La marque <strong>Jolylist</strong>, son logo, sa charte
              graphique, ses illustrations originales et son code source sont la
              propriété exclusive de l&apos;éditeur. Les noms, logos et visuels
              de produits marchands appartiennent à leurs titulaires respectifs
              et ne sont affichés qu&apos;à titre informatif pour identifier les
              cadeaux choisis par les utilisateurs.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
