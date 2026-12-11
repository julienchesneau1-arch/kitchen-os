import Link from 'next/link';
import { HomeOrigin } from '../components/HomeOrigin';
import { ResumeLink } from '../components/ResumeLink';

/** S01 Accueil : démarrer, reprendre, inspiration, lien partenaire — sans mur d'inscription (PRD S01, P-01). */
export default function Home() {
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-wide text-ko-clay-text">KitchenOS · bac à sable L2</p>
        <h1 className="text-[40px] leading-[1.05] sm:text-[56px]">Préparez votre projet de cuisine avant le rendez-vous</h1>
        <p className="text-ko-muted">
          Dites ce que vous voulez, relevez votre pièce en millimètres, ajoutez photos et inspirations, puis partagez un dossier
          daté et versionné avec le professionnel de votre choix. Le professionnel garde le métré, la conception et le devis.
        </p>
      </header>
      <HomeOrigin />
      <div className="flex flex-wrap gap-3">
        <Link href="/decouverte/" className="btn btn-primary text-base">Démarrer par mes envies</Link>
        <Link href="/room/" className="btn text-base">Relever ma pièce</Link>
        <Link href="/sources/" className="btn text-base">Ajouter des inspirations</Link>
        <ResumeLink />
      </div>
      <p className="text-sm text-ko-muted">Vous avez un lien de reprise ? Ouvrez-le simplement dans ce navigateur.</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-ko-muted">
        <li>Aucun compte : votre brouillon reste dans ce navigateur tant que vous ne l’enregistrez pas.</li>
        <li>Toutes les étapes sont facultatives : vous pouvez ignorer le relevé et partager seulement vos envies.</li>
        <li>Une cote inconnue reste inconnue : rien n’est deviné ni corrigé en silence.</li>
        <li>Aucun prix : KitchenOS n’établit ni devis ni estimation.</li>
      </ul>
    </main>
  );
}
