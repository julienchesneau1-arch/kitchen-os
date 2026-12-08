/**
 * Dossier revendeur (Atelier 03 §3, PRD DOS-01) et découverte (S02) : lignes de texte pures, réutilisées
 * par le PDF et l'aperçu de partage. Aucune interprétation : on restitue ce qui est déclaré, et l'inconnu
 * reste écrit INCONNU avec son motif. Aucun score, aucun profil (Atelier 01 A11).
 */
import type { Discovery, Measured, ProjectContent } from '@kitchenos/domain';
import {
  APPLIANCE_ACTION_FR,
  BACK_KITCHEN_FR,
  BUDGET_SCOPE_FR,
  DISCOVERY_QUESTIONS_FR,
  FILE_KIND_FR,
  HORIZON_FR,
  PREF_TYPE_FR,
  PRIORITY_FR,
  PROJECT_KIND_FR,
  STORAGE_FR,
  UNKNOWN_FR,
  USAGE_FR,
} from './labels';
import type { PassportSnapshot } from './snapshot';

export const OVERVIEW_LIST_CAP = 6;

const unknownText = (m: Measured<unknown>): string => (m.kind === 'unknown' ? `INCONNU (${UNKNOWN_FR[m.unknownReason]})` : '');

export function discoveryAnswers(d: Discovery): readonly { readonly question: string; readonly answer: string; readonly unknown: boolean }[] {
  const row = <T>(k: keyof typeof DISCOVERY_QUESTIONS_FR, m: Measured<T>, fmt: (v: T) => string) => ({
    question: DISCOVERY_QUESTIONS_FR[k],
    answer: m.kind === 'known' ? fmt(m.value) : unknownText(m),
    unknown: m.kind === 'unknown',
  });
  return [
    row('motivation', d.motivation, (v) => v),
    row('household', d.household, (v) => `${v.adults} adulte(s), ${v.children} enfant(s)`),
    row('usages', d.usages, (v) => v.map((u) => USAGE_FR[u]).join(', ')),
    row('projectKind', d.projectKind, (v) => PROJECT_KIND_FR[v]),
    row('horizon', d.horizon, (v) => HORIZON_FR[v]),
    row('storage', d.storage, (v) => STORAGE_FR[v]),
    row('backKitchen', d.backKitchen, (v) => BACK_KITCHEN_FR[v]),
  ];
}

export function preferenceLines(d: Discovery): readonly string[] {
  return d.preferences.map((p) => {
    const action = p.applianceAction ? ` — ${APPLIANCE_ACTION_FR[p.applianceAction]}` : '';
    const note = p.note.trim() ? ` — note : ${p.note.trim()}` : '';
    return `${PREF_TYPE_FR[p.type]} : ${p.label}${action} [${PRIORITY_FR[p.priority]}] (rév. ${p.revision})${note}`;
  });
}

/** Aperçu une page : sections ordonnées, chacune une liste de lignes. */
export function dossierOverview(snapshot: PassportSnapshot, published: ProjectContent): readonly { readonly title: string; readonly lines: readonly string[] }[] {
  const d = published.discovery;
  const prefs = d.preferences;
  const by = (f: (p: (typeof prefs)[number]) => boolean) => prefs.filter(f).map((p) => p.label);
  /** Liste plafonnée : l'aperçu tient sur UNE page ; le détail complet figure aux pages suivantes. */
  const list = (xs: readonly string[], empty: string) =>
    xs.length === 0 ? empty : xs.length <= OVERVIEW_LIST_CAP ? xs.join(' · ') : `${xs.slice(0, OVERVIEW_LIST_CAP).join(' · ')} … et ${xs.length - OVERVIEW_LIST_CAP} autre(s), voir le détail`;
  const walls = published.room.walls;
  const knownWalls = walls.filter((w) => w.lengthMm.kind === 'known').length;
  const toConfirm = snapshot.results.filter((r) => r.status === 'FAIL' || r.status === 'UNKNOWN').length;
  const answers = discoveryAnswers(d);
  const q = (label: string) => answers.find((a) => a.question === label)!.answer;
  return [
    {
      title: 'Projet',
      lines: [
        `Type : ${q(DISCOVERY_QUESTIONS_FR.projectKind)} · Horizon : ${q(DISCOVERY_QUESTIONS_FR.horizon)} · Foyer : ${q(DISCOVERY_QUESTIONS_FR.household)}`,
        `Motivation : ${q(DISCOVERY_QUESTIONS_FR.motivation)}`,
        `Usages : ${q(DISCOVERY_QUESTIONS_FR.usages)} · Rangement : ${q(DISCOVERY_QUESTIONS_FR.storage)} · Arrière-cuisine : ${q(DISCOVERY_QUESTIONS_FR.backKitchen)}`,
      ],
    },
    {
      title: 'Relevé (déclaré, préliminaire)',
      lines: [
        `Murs à longueur connue : ${knownWalls}/${walls.length} · Ouvertures : ${published.room.openings.length} · Obstacles : ${published.room.obstacles.length}`,
        `Mesures et points à confirmer par le professionnel : ${toConfirm} contrôle(s) · ${snapshot.unknowns.length} valeur(s) inconnue(s)`,
      ],
    },
    {
      title: 'Préférences',
      lines: [
        `Indispensables : ${list(by((p) => p.priority === 'must_have' && p.type !== 'appliance' && p.type !== 'constraint'), 'aucune déclarée')}`,
        `Souhaités : ${list(by((p) => p.priority === 'nice_to_have' && p.type !== 'appliance' && p.type !== 'constraint'), 'aucun déclaré')}`,
        `Non tranchés : ${list(by((p) => p.priority === 'unknown' && p.type !== 'appliance'), 'aucun')}`,
        `Arbitrages : ${list(d.tradeoffs.map((t) => t.statement), 'aucun déclaré')}`,
      ],
    },
    {
      title: 'Appareils et contraintes',
      lines: [
        `Conservés : ${list(by((p) => p.applianceAction === 'keep'), 'aucun déclaré')}`,
        `Remplacés : ${list(by((p) => p.applianceAction === 'replace'), 'aucun déclaré')} · Ajoutés : ${list(by((p) => p.applianceAction === 'add'), 'aucun déclaré')}`,
        `Contraintes : ${list(by((p) => p.type === 'constraint'), 'aucune déclarée')}`,
      ],
    },
    {
      title: 'Budget et périmètre',
      lines: [budgetText(snapshot)],
    },
    {
      title: 'Sources partagées',
      lines: [
        `Inspirations : ${list(published.sources.inspirations.map((i) => i.label || i.url), 'aucune')}`,
        `Fichiers de référence : ${list(published.sources.files.map((f) => `${FILE_KIND_FR[f.kind]} « ${f.label} »`), 'aucun')}`,
        snapshot.withheld.files + snapshot.withheld.inspirations > 0
          ? `Sources non partagées par le client (retenues) : ${snapshot.withheld.files} fichier(s), ${snapshot.withheld.inspirations} lien(s).`
          : 'Aucune source retenue.',
      ],
    },
    {
      title: 'Consentement',
      lines: [
        'Chaque partage est soumis à l’accord explicite du client, enregistré avec sa date, la version du texte accepté, la révision partagée et une date d’expiration ; il est révocable à tout moment.',
      ],
    },
  ];
}

export function budgetText(snapshot: Pick<PassportSnapshot, 'budget'>): string {
  const e = snapshot.budget.envelope;
  const scope = snapshot.budget.scopeIncluded;
  if (e.kind === 'unknown') return `Budget déclaré : INCONNU (${UNKNOWN_FR[e.unknownReason]}). Aucun montant supposé.`;
  const v = e.value;
  const eur = (c: number) => `${Math.round(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} EUR`;
  const sc = scope.length ? ` — postes déclarés inclus : ${scope.map((x) => BUDGET_SCOPE_FR[x]).join(', ')}` : '';
  return v.mode === 'amount'
    ? `Budget déclaré : ${eur(v.amountCents)} ${v.taxBasis} (déclaratif, pas un devis)${sc}.`
    : `Budget déclaré : ${eur(v.minCents)} à ${eur(v.maxCents)} ${v.taxBasis} (déclaratif, pas un devis)${sc}.`;
}
