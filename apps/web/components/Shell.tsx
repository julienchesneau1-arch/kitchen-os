'use client';
/** Navigation projet + barre de synchronisation (états explicites, PRD UX-01) + garde « projet illisible ». */
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LocalSave, Phase, SyncApi } from '../lib/use-project';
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
    <nav aria-label="Étapes du projet" className="flex flex-wrap items-center gap-1 text-[15px]">
      <Wordmark className="mr-3" />
      {STEPS.map((s) => (
        <Link key={s.href} href={s.href} aria-current={current === s.href ? 'page' : undefined}
          className={`inline-flex min-h-[36px] items-center rounded-lg px-2.5 transition-colors duration-fast ${current === s.href ? 'bg-ko-ink text-ko-surface' : 'text-ko-muted hover:bg-ko-sand-soft hover:text-ko-ink'}`}>
          {s.label}
        </Link>
      ))}
      <Link href="/donnees/" aria-current={current === '/donnees/' ? 'page' : undefined} className="ml-auto inline-flex min-h-[36px] items-center text-ko-muted underline underline-offset-2 hover:text-ko-ink">Mes données</Link>
    </nav>
  );
}

/** Mot-symbole « kitchenos. » (proposition de la charte, logo non définitif) ; lien vers l'accueil. */
export function Wordmark({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" aria-label="kitchenos. — Accueil" className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center font-display leading-none text-ko-ink ${compact ? 'text-[26px]' : 'text-[28px]'} ${className}`}>
      {compact ? <span aria-hidden="true">k</span> : <span aria-hidden="true">kitchenos</span>}<span aria-hidden="true" className="text-ko-clay">.</span>
    </Link>
  );
}

const STATE_TEXT: Record<SyncApi['state'], string> = {
  never: 'Non enregistré sur le serveur bac à sable (brouillon uniquement dans ce navigateur).',
  pending: 'Envoi en attente (hors ligne ou réponse perdue) — il sera rejoué à l’identique.',
  dirty: 'Modifications locales non synchronisées.',
  synced: 'À jour avec le serveur bac à sable.',
  foreign: 'Ce navigateur est lié à un autre projet serveur.',
};

const hhmmss = (iso: string) => iso.slice(11, 19);

/**
 * État d'enregistrement dans CE navigateur, issu du résultat réel de l'écriture (V11-UX08) : « enregistré » n'est
 * affiché qu'après une écriture réussie ; un échec reste affiché (alerte) avec le motif et une sortie sans perte.
 */
function LocalSaveState({ save, draftJson }: { save: LocalSave; draftJson: () => string | null }) {
  if (save.status === 'error') {
    return (
      <div role="alert" className="flex w-full flex-wrap items-center gap-2 rounded border border-ko-danger bg-ko-danger-soft p-2 text-xs text-ko-danger" data-testid="save-state" data-state="error">
        <span>Non enregistré dans ce navigateur ({save.error}, {hhmmss(save.at)}). Vos modifications restent affichées mais seront perdues à la fermeture : téléchargez le brouillon.</span>
        <button type="button" className="btn" data-testid="save-download" onClick={() => { const raw = draftJson(); if (raw) downloadBytes(raw, 'kitchenos-brouillon-non-enregistre.json', 'application/json'); }}>Télécharger le brouillon</button>
      </div>
    );
  }
  return (
    <span className="text-xs text-ko-muted" data-testid="save-state" data-state={save.status}>
      {save.status === 'saved' ? `Brouillon enregistré dans ce navigateur (${hhmmss(save.at)}).` : 'Brouillon de ce navigateur chargé.'}
    </span>
  );
}

/**
 * Barre d'état du projet : enregistrement local (si fourni) puis synchronisation serveur bac à sable.
 * `secondary` : écran qui porte déjà son action primaire (Studio, V11-UX02) → le bouton de synchronisation y est secondaire.
 */
export function SyncBar({ sync, local, secondary }: { sync: SyncApi; local?: { save: LocalSave; draftJson: () => string | null }; secondary?: boolean }) {
  const rev = sync.session?.server?.revision;
  return (
    <section aria-label="Enregistrement et synchronisation" className="panel flex flex-wrap items-center gap-2 py-2 text-sm" data-testid="sync-bar">
      {local && local.save.status !== 'error' && <LocalSaveState save={local.save} draftJson={local.draftJson} />}
      <span data-testid="sync-state" data-state={sync.state}>
        {STATE_TEXT[sync.state]}{rev ? ` Révision serveur : ${rev}.` : ''}
      </span>
      <button type="button" className={`btn ${secondary ? '' : 'btn-primary '}ml-auto`} data-testid="sync-button" disabled={sync.sync.busy || sync.state === 'foreign'} onClick={() => void sync.syncDraft()}>
        {sync.state === 'never' ? 'Enregistrer sur le serveur bac à sable' : 'Synchroniser'}
      </button>
      {local && local.save.status === 'error' && <LocalSaveState save={local.save} draftJson={local.draftJson} />}
      <p role="status" aria-live="polite" className="w-full text-xs text-ko-muted" data-testid="sync-message">{sync.sync.message}</p>
      {sync.sync.conflict && (
        <div role="alert" className="w-full space-y-2 rounded border border-ko-warning bg-ko-warning-soft p-2 text-xs" data-testid="conflict">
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
    <main id="main" className={`mx-auto ${wide ? 'max-w-7xl' : 'max-w-4xl'} space-y-5 p-3 sm:p-6`}>
      <ProjectNav current={current} />
      <header className="space-y-2 pt-2">
        <h1 className="text-[40px] leading-[1.05] sm:text-[48px]">{title}</h1>
        <span aria-hidden="true" className="block h-[3px] w-10 rounded bg-ko-clay" />
        {intro && <div className="max-w-3xl text-[15px] text-ko-muted">{intro}</div>}
      </header>
      {children}
    </main>
  );
}
