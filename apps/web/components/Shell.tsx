'use client';
/** Navigation projet + barre de synchronisation (états explicites, PRD UX-01) + garde « projet illisible ». */
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Phase, SyncApi } from '../lib/use-project';
import { downloadBytes } from '../lib/download';
import { STORAGE_KEY } from '../lib/workspace';

const STEPS = [
  { href: '/decouverte/', label: '1. Découverte' },
  { href: '/room/', label: '2. Relevé' },
  { href: '/sources/', label: '3. Sources' },
  { href: '/studio/', label: '4. Studio' },
  { href: '/dossier/', label: '5. Dossier et partage' },
] as const;

export function ProjectNav({ current }: { current: string }) {
  return (
    <nav aria-label="Étapes du projet" className="flex flex-wrap items-center gap-1 text-sm">
      <Link href="/" className="mr-2 inline-flex min-h-[24px] items-center text-oak-700 underline">Accueil</Link>
      {STEPS.map((s) => (
        <Link key={s.href} href={s.href} aria-current={current === s.href ? 'page' : undefined}
          className={`rounded px-2 py-1 ${current === s.href ? 'bg-oak-600 text-white' : 'text-stone-700 hover:bg-stone-100'}`}>
          {s.label}
        </Link>
      ))}
      <Link href="/donnees/" aria-current={current === '/donnees/' ? 'page' : undefined} className="ml-auto inline-flex min-h-[24px] items-center text-stone-700 underline">Mes données</Link>
    </nav>
  );
}

const STATE_TEXT: Record<SyncApi['state'], string> = {
  never: 'Non enregistré sur le serveur bac à sable (brouillon uniquement dans ce navigateur).',
  pending: 'Envoi en attente (hors ligne ou réponse perdue) — il sera rejoué à l’identique.',
  dirty: 'Modifications locales non synchronisées.',
  synced: 'À jour avec le serveur bac à sable.',
  foreign: 'Ce navigateur est lié à un autre projet serveur.',
};

export function SyncBar({ sync }: { sync: SyncApi }) {
  const rev = sync.session?.server?.revision;
  return (
    <section aria-label="Synchronisation" className="panel flex flex-wrap items-center gap-2 py-2 text-sm" data-testid="sync-bar">
      <span data-testid="sync-state" data-state={sync.state}>
        {STATE_TEXT[sync.state]}{rev ? ` Révision serveur : ${rev}.` : ''}
      </span>
      <button type="button" className="btn btn-primary ml-auto" disabled={sync.sync.busy || sync.state === 'foreign'} onClick={() => void sync.syncDraft()}>
        {sync.state === 'never' ? 'Enregistrer sur le serveur bac à sable' : 'Synchroniser'}
      </button>
      <p role="status" aria-live="polite" className="w-full text-xs text-stone-700" data-testid="sync-message">{sync.sync.message}</p>
      {sync.sync.conflict && (
        <div role="alert" className="w-full space-y-2 rounded border border-amber-400 bg-amber-50 p-2 text-xs" data-testid="conflict">
          <p>Une autre version (révision {sync.sync.conflict.currentRevision ?? '?'}) a été enregistrée depuis un autre onglet ou appareil. Aucune fusion automatique.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => {
              const raw = window.localStorage.getItem(STORAGE_KEY) ?? '';
              downloadBytes(raw, 'kitchenos-mon-brouillon.json', 'application/json');
            }}>Télécharger mon brouillon</button>
            <button type="button" className="btn" onClick={() => { if (window.confirm('Remplacer votre brouillon local par la version du serveur ?')) void sync.takeServer(); }}>
              Reprendre la version du serveur
            </button>
            <button type="button" className="btn" disabled={sync.sync.conflict.currentRevision === null}
              onClick={() => { const c = sync.sync.conflict?.currentRevision; if (c && window.confirm(`Enregistrer votre brouillon comme nouvelle révision après la ${c} ?`)) void sync.syncDraft({ currentRevision: c }); }}>
              Enregistrer ma version par-dessus
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** États de chargement / illisible À L'INTÉRIEUR du cadre de page (le cadre est pré-rendu : premier écran sans JS). */
export function PhaseGuard({ phase, children }: { phase: Phase; children: ReactNode }) {
  if (phase.kind === 'loading') return <p className="text-sm" aria-busy="true" data-testid="phase-loading">Chargement du projet…</p>;
  if (phase.kind === 'corrupt') {
    return (
      <section className="panel space-y-2" aria-labelledby="corrupt-h">
        <h2 id="corrupt-h" className="text-lg font-semibold">Projet local illisible</h2>
        <p role="alert" className="text-sm">{phase.message}</p>
        <p className="text-sm">Rien n’a été modifié. Ouvrez le <Link href="/room/" className="underline">relevé</Link> pour exporter les données brutes ou réinitialiser.</p>
      </section>
    );
  }
  return <>{children}</>;
}

export function Page({ title, current, intro, children, wide }: { title: string; current: string; intro?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <main id="main" className={`mx-auto ${wide ? 'max-w-7xl' : 'max-w-4xl'} space-y-4 p-3 sm:p-6`}>
      <ProjectNav current={current} />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {intro && <div className="text-sm text-stone-700">{intro}</div>}
      </header>
      {children}
    </main>
  );
}
