'use client';
/**
 * Habillage Maison vivante du Studio (P2b, charte R11) : bandeau 64 px, étapes courtes, état d'enregistrement.
 * Aucune logique métier : les actions (annuler, rétablir) et l'état d'enregistrement viennent du Studio et de useProject.
 * - Un seul bouton « suite » (lien de navigation vers la présentation), distinct des actions primaires du panneau (D-R11-27).
 * - « Enregistré » n'est affiché qu'après une écriture réussie (V11-UX08) ; l'échec devient une alerte pleine largeur.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Check, CircleAlert, Download, Redo2, Undo2 } from 'lucide-react';
import type { LocalSave } from '../lib/use-project';
import { downloadBytes } from '../lib/download';
import { Wordmark } from './Shell';

const hhmm = (iso: string) => iso.slice(11, 16);
const hhmmss = (iso: string) => iso.slice(11, 19);

/** Bouton à icône : cible ≥ 44 px, nom accessible obligatoire (libellé visible au survol via title). */
export function IconButton({ label, onClick, disabled, children, testId, pressed, title, className = '' }: {
  label: string; onClick: () => void; disabled?: boolean; children: ReactNode; testId?: string; pressed?: boolean; title?: string; className?: string;
}) {
  return (
    <button type="button" aria-label={label} title={title ?? label} onClick={onClick} disabled={disabled} data-testid={testId}
      {...(pressed !== undefined ? { 'aria-pressed': pressed } : {})}
      className={`ko-target inline-flex items-center justify-center rounded-lg text-ko-ink transition-colors duration-fast ease-ko hover:bg-ko-sand-soft disabled:cursor-not-allowed disabled:opacity-40 ${className}`}>
      {children}
    </button>
  );
}

/** État d'enregistrement compact (bandeau) : jamais « enregistré » avant une écriture réussie. */
function SaveStatus({ save }: { save: LocalSave }) {
  if (save.status === 'error') {
    return <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ko-danger"><CircleAlert size={18} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Non enregistré</span></span>;
  }
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-sm text-ko-muted" data-testid="save-state" data-state={save.status}
      title={save.status === 'saved' ? `Brouillon enregistré dans ce navigateur à ${hhmmss(save.at)}` : 'Brouillon de ce navigateur chargé'}>
      {save.status === 'saved'
        ? <><span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-ko-sage-soft text-ko-ink"><Check size={14} aria-hidden="true" /></span><span className="sr-only sm:not-sr-only">Enregistré</span><span className="hidden tabular-nums sm:inline"> · {hhmm(save.at)}</span></>
        : <span className="sr-only sm:not-sr-only">Brouillon chargé</span>}
    </span>
  );
}

/** Échec d'écriture locale : alerte pleine largeur, motif et sortie sans perte (téléchargement du brouillon en mémoire). */
export function SaveErrorBanner({ save, draftJson }: { save: LocalSave; draftJson: () => string | null }) {
  if (save.status !== 'error') return null;
  return (
    <div role="alert" className="flex flex-col gap-2 border-b border-ko-danger bg-ko-danger-soft px-4 py-2 text-sm text-ko-danger sm:flex-row sm:items-center sm:gap-3" data-testid="save-state" data-state="error">
      {/* Mobile : texte sur toute la largeur, action dessous (PRD-G2-01). */}
      <p className="flex min-w-0 items-start gap-2 sm:flex-1" data-testid="save-error-text">
        <CircleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>Non enregistré dans ce navigateur ({save.error}, {hhmmss(save.at)}). Vos modifications restent affichées mais seront perdues à la fermeture : téléchargez le brouillon.</span>
      </p>
      <button type="button" className="btn self-start sm:self-auto" data-testid="save-download"
        onClick={() => { const raw = draftJson(); if (raw) downloadBytes(raw, 'kitchenos-brouillon-non-enregistre.json', 'application/json'); }}>
        <Download size={18} aria-hidden="true" />Télécharger le brouillon
      </button>
    </div>
  );
}

/** Bandeau du Studio : identité, projet, état d'enregistrement, annuler / rétablir, suite unique. */
export function StudioHeader({ projectName, save, history, heading = 'Studio d’implantation', kicker = 'Studio' }: {
  projectName: string | null; save: LocalSave | null;
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void } | null;
  heading?: string; kicker?: string;
}) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-1 border-b border-ko-sand bg-ko-surface px-2 sm:gap-3 sm:px-5" data-testid="studio-header">
      <Wordmark className="hidden sm:inline-flex" />
      <Wordmark compact className="sm:hidden" />
      <span className="hidden text-[11px] font-semibold uppercase tracking-[0.24em] text-ko-muted md:inline">{kicker}</span>
      <span aria-hidden="true" className="mx-1 hidden h-8 w-px bg-ko-sand sm:block" />
      <div className="min-w-0 flex-1">
        <h1 className="sr-only">{heading}</h1>
        <p className="truncate font-display text-[22px] leading-tight sm:text-[26px]" data-testid="project-title">{projectName?.trim() || 'Mon projet'}</p>
      </div>
      {save && <SaveStatus save={save} />}
      {history && (
        <div role="toolbar" aria-label="Historique" className="flex items-center">
          <IconButton label="Annuler" title="Annuler (Ctrl+Z)" onClick={history.undo} disabled={!history.canUndo} testId="studio-undo"><Undo2 size={20} aria-hidden="true" /></IconButton>
          <IconButton label="Rétablir" title="Rétablir (Ctrl+Maj+Z)" onClick={history.redo} disabled={!history.canRedo} testId="studio-redo"><Redo2 size={20} aria-hidden="true" /></IconButton>
        </div>
      )}
      <span aria-hidden="true" className="mx-1 hidden h-8 w-px bg-ko-sand sm:block" />
      <Link href="/dossier/" data-testid="studio-next" aria-label="Continuer : présentation et partage"
        className="ko-target inline-flex items-center gap-2 rounded-full bg-ko-ink px-4 text-base font-semibold text-ko-surface transition-colors duration-fast ease-ko hover:bg-[#1A2620] sm:px-5">
        Continuer<ArrowRight size={18} aria-hidden="true" />
      </Link>
    </header>
  );
}

type StepState = 'done' | 'current' | 'todo';
/** Étapes courtes, navigation libre (charte) : Pièce, Implantation, Matières (P3b2b), Présentation. */
export function StepBar({ roomClosed, current = 'studio' }: { roomClosed: boolean; current?: 'studio' | 'matieres' }) {
  const steps: readonly { href: string; label: string; state: StepState; n: number }[] = [
    { href: '/room/', label: 'Pièce', state: roomClosed ? 'done' : 'todo', n: 1 },
    { href: '/studio/', label: 'Implantation', state: current === 'studio' ? 'current' : 'todo', n: 2 },
    { href: '/matieres/', label: 'Matières', state: current === 'matieres' ? 'current' : 'todo', n: 3 },
    { href: '/dossier/', label: 'Présentation', state: 'todo', n: 4 },
  ];
  return (
    <nav aria-label="Étapes du projet" className="shrink-0 border-b border-ko-sand bg-ko-paper" data-testid="studio-steps">
      <ol className="mx-auto flex max-w-3xl items-center justify-between gap-1 px-2 sm:gap-3 sm:px-6">
        {steps.map((s, i) => (
          <li key={s.href} className="flex flex-1 items-center gap-1 sm:gap-3 last:flex-none">
            <Link href={s.href} aria-current={s.state === 'current' ? 'step' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-1 text-[15px] transition-colors duration-fast ${s.state === 'current' ? 'border-ko-ink font-semibold text-ko-ink' : 'border-transparent text-ko-muted hover:text-ko-ink'}`}>
              <span aria-hidden="true" className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.state === 'todo' ? 'border border-ko-line text-ko-muted' : 'bg-ko-ink text-ko-surface'}`}>
                {s.state === 'done' ? <Check size={14} /> : s.n}
              </span>
              {s.label}
              {s.state === 'done' && <span className="sr-only"> (relevé fermé)</span>}
            </Link>
            {i < steps.length - 1 && <span aria-hidden="true" className="h-px min-w-3 flex-1 bg-ko-sand" />}
          </li>
        ))}
      </ol>
    </nav>
  );
}
