'use client';
/**
 * S02 Découverte (PRD S02, Atelier 01/02). Chaque réponse est éditable ; « je ne sais pas » ≠ « pas encore répondu ».
 * La liste de souhaits vient AVANT le budget (A01). Aucune question de profilage (A11) : seuls les usages déclarés.
 */
import { useState } from 'react';
import type {
  ApplianceAction, BackKitchen, Discovery, Horizon, Measured, Preference, PreferencePriority, PreferenceType,
  ProjectKind, StorageNeed, Usage,
} from '@kitchenos/domain';
import { known, provenance, unknown } from '@kitchenos/domain';
import {
  APPLIANCE_ACTION_FR, BACK_KITCHEN_FR, DISCOVERY_QUESTIONS_FR, HORIZON_FR, PREF_TYPE_FR, PRIORITY_FR,
  PROJECT_KIND_FR, STORAGE_FR, USAGE_FR,
} from '@kitchenos/passport/labels';
import { newLocalId, nowIso } from '../lib/ids';
import type { ProjectApi } from '../lib/use-project';

const client = () => provenance({ sourceType: 'user_input', enteredBy: 'client', enteredAt: nowIso() });
const dontKnow = () => unknown('client_does_not_know', client());
const notYet = () => unknown('not_yet_asked', client());

type Upd = (fn: (d: Discovery) => Discovery) => void;

function StateNote({ m }: { m: Measured<unknown> }) {
  const t = m.kind === 'known' ? 'Répondu' : m.unknownReason === 'client_does_not_know' ? 'Je ne sais pas' : 'Pas encore répondu';
  return <span className="badge bg-ko-sand-soft text-ko-muted" data-state={m.kind === 'known' ? 'known' : m.unknownReason}>{t}</span>;
}

/** Question à choix unique : options + « je ne sais pas » + « effacer ». */
function Choice<T extends string>({ id, label, value, options, onChange }: {
  id: string; label: string; value: Measured<T>; options: Readonly<Record<T, string>>; onChange: (m: Measured<T>) => void;
}) {
  const cur = value.kind === 'known' ? value.value : value.unknownReason === 'client_does_not_know' ? '__dk' : '';
  return (
    <fieldset className="space-y-1" data-testid={`q-${id}`}>
      <legend className="flex items-center gap-2 text-sm font-medium">{label} <StateNote m={value} /></legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {(Object.keys(options) as T[]).map((k) => (
          <label key={k} className="inline-flex items-center gap-1">
            <input type="radio" name={id} checked={cur === k} onChange={() => onChange(known(k, client()))} /> {options[k]}
          </label>
        ))}
        <label className="inline-flex items-center gap-1">
          <input type="radio" name={id} checked={cur === '__dk'} onChange={() => onChange(dontKnow())} /> Je ne sais pas
        </label>
        {cur !== '' && <button type="button" className="text-xs underline" onClick={() => onChange(notYet())}>Effacer la réponse</button>}
      </div>
    </fieldset>
  );
}

export function DiscoveryEditor({ project }: { project: ProjectApi }) {
  const d = project.ws!.draft.discovery;
  const upd: Upd = (fn) => project.update((c) => ({ ...c, discovery: fn(c.discovery) }));
  return (
    <div className="space-y-4">
      <MotivationHousehold d={d} upd={upd} />
      <Wishlist d={d} upd={upd} />
      <section className="panel space-y-3" aria-labelledby="usage-h">
        <h2 id="usage-h" className="text-sm font-semibold">Usages et projet</h2>
        <Usages value={d.usages} onChange={(m) => upd((x) => ({ ...x, usages: m }))} />
        <Choice<ProjectKind> id="projectKind" label={DISCOVERY_QUESTIONS_FR.projectKind} value={d.projectKind} options={PROJECT_KIND_FR} onChange={(m) => upd((x) => ({ ...x, projectKind: m }))} />
        <Choice<Horizon> id="horizon" label={DISCOVERY_QUESTIONS_FR.horizon} value={d.horizon} options={HORIZON_FR} onChange={(m) => upd((x) => ({ ...x, horizon: m }))} />
        <Choice<StorageNeed> id="storage" label={DISCOVERY_QUESTIONS_FR.storage} value={d.storage} options={STORAGE_FR} onChange={(m) => upd((x) => ({ ...x, storage: m }))} />
        <Choice<BackKitchen> id="backKitchen" label={DISCOVERY_QUESTIONS_FR.backKitchen} value={d.backKitchen} options={BACK_KITCHEN_FR} onChange={(m) => upd((x) => ({ ...x, backKitchen: m }))} />
      </section>
      <Tradeoffs d={d} upd={upd} />
      <p className="text-xs text-ko-muted">
        Le budget (facultatif) se déclare à l’étape « Relevé », après vos souhaits. Aucune question ne sert à vous profiler :
        seules vos réponses explicites figurent dans le dossier.
      </p>
    </div>
  );
}

function MotivationHousehold({ d, upd }: { d: Discovery; upd: Upd }) {
  const motivation = d.motivation.kind === 'known' ? d.motivation.value : '';
  const hh = d.household.kind === 'known' ? d.household.value : null;
  const [adults, setAdults] = useState(hh ? String(hh.adults) : '');
  const [children, setChildren] = useState(hh ? String(hh.children) : '');
  const [hhError, setHhError] = useState<string | null>(null);
  const commitHousehold = (a: string, c: string) => {
    if (a.trim() === '' && c.trim() === '') return (setHhError(null), upd((x) => ({ ...x, household: notYet() })));
    const na = a.trim() === '' ? 0 : Number(a);
    const nc = c.trim() === '' ? 0 : Number(c);
    if (![na, nc].every((n) => Number.isInteger(n) && n >= 0 && n <= 20) || na + nc < 1) {
      return setHhError('Entier de 0 à 20, au moins une personne. Réponse précédente conservée.');
    }
    setHhError(null);
    upd((x) => ({ ...x, household: known({ adults: na, children: nc }, client()) }));
  };
  return (
    <section className="panel space-y-3" aria-labelledby="motif-h">
      <h2 id="motif-h" className="text-sm font-semibold">Votre projet</h2>
      <div className="space-y-1">
        <label htmlFor="motivation" className="flex items-center gap-2 text-sm font-medium">{DISCOVERY_QUESTIONS_FR.motivation} <StateNote m={d.motivation} /></label>
        <textarea id="motivation" className="field min-h-[4rem]" maxLength={1000} defaultValue={motivation}
          placeholder="Ex. : la cuisine actuelle manque de plan de travail"
          onBlur={(e) => {
            const v = e.target.value.trim();
            upd((x) => ({ ...x, motivation: v ? known(v, client()) : x.motivation.kind === 'known' ? notYet() : x.motivation }));
          }} />
        <label className="inline-flex items-center gap-1 text-xs">
          <input type="checkbox" checked={d.motivation.kind === 'unknown' && d.motivation.unknownReason === 'client_does_not_know'}
            onChange={(e) => upd((x) => ({ ...x, motivation: e.target.checked ? dontKnow() : notYet() }))} /> Je ne sais pas encore
        </label>
      </div>
      <fieldset className="space-y-1" data-testid="q-household">
        <legend className="flex items-center gap-2 text-sm font-medium">{DISCOVERY_QUESTIONS_FR.household} <StateNote m={d.household} /></legend>
        <div className="flex flex-wrap gap-3 text-sm">
          <label>Adultes <input className="field ml-1 w-20" inputMode="numeric" value={adults} onChange={(e) => setAdults(e.target.value)} onBlur={() => commitHousehold(adults, children)} /></label>
          <label>Enfants <input className="field ml-1 w-20" inputMode="numeric" value={children} onChange={(e) => setChildren(e.target.value)} onBlur={() => commitHousehold(adults, children)} /></label>
        </div>
        {hhError && <p role="alert" className="text-xs text-ko-danger">{hhError}</p>}
      </fieldset>
    </section>
  );
}

function Usages({ value, onChange }: { value: Measured<readonly Usage[]>; onChange: (m: Measured<readonly Usage[]>) => void }) {
  const sel = value.kind === 'known' ? value.value : [];
  const toggle = (u: Usage, on: boolean) => {
    const next = on ? [...sel, u] : sel.filter((x) => x !== u);
    onChange(next.length ? known(next, client()) : notYet());
  };
  return (
    <fieldset className="space-y-1" data-testid="q-usages">
      <legend className="flex items-center gap-2 text-sm font-medium">{DISCOVERY_QUESTIONS_FR.usages} <StateNote m={value} /></legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {(Object.keys(USAGE_FR) as Usage[]).map((u) => (
          <label key={u} className="inline-flex items-center gap-1">
            <input type="checkbox" checked={sel.includes(u)} onChange={(e) => toggle(u, e.target.checked)} /> {USAGE_FR[u]}
          </label>
        ))}
        <label className="inline-flex items-center gap-1">
          <input type="checkbox" checked={value.kind === 'unknown' && value.unknownReason === 'client_does_not_know'}
            onChange={(e) => onChange(e.target.checked ? dontKnow() : notYet())} /> Je ne sais pas
        </label>
      </div>
    </fieldset>
  );
}

function Wishlist({ d, upd }: { d: Discovery; upd: Upd }) {
  const [label, setLabel] = useState('');
  const [type, setType] = useState<PreferenceType>('wish');
  const [priority, setPriority] = useState<PreferencePriority>('unknown');
  const [action, setAction] = useState<ApplianceAction>('keep');
  const add = () => {
    const l = label.trim().slice(0, 200);
    if (!l) return;
    const p: Preference = {
      id: newLocalId('pref'), type, label: l, priority, applianceAction: type === 'appliance' ? action : null, note: '', provenance: client(), revision: 1,
    };
    upd((x) => ({ ...x, preferences: [...x.preferences, p] }));
    setLabel('');
  };
  const patch = (id: string, f: Partial<Preference>) =>
    upd((x) => ({ ...x, preferences: x.preferences.map((p) => (p.id === id ? { ...p, ...f, provenance: client() } : p)) }));
  return (
    <section className="panel space-y-3" aria-labelledby="wish-h">
      <h2 id="wish-h" className="text-sm font-semibold">Liste de souhaits, appareils, contraintes et style</h2>
      <p className="text-xs text-ko-muted">Notez tout ce qui compte, même incertain : « Non tranché » reste visible dans le dossier.</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-end">
        <label className="text-xs">Élément<input className="field mt-1" value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Ex. : îlot, lave-vaisselle, pas de poignées" /></label>
        <label className="text-xs">Type<select className="field mt-1" value={type} onChange={(e) => setType(e.target.value as PreferenceType)}>
          {(Object.keys(PREF_TYPE_FR) as PreferenceType[]).map((k) => <option key={k} value={k}>{PREF_TYPE_FR[k]}</option>)}</select></label>
        {type === 'appliance' && (
          <label className="text-xs">Appareil<select className="field mt-1" value={action} onChange={(e) => setAction(e.target.value as ApplianceAction)}>
            {(Object.keys(APPLIANCE_ACTION_FR) as ApplianceAction[]).map((k) => <option key={k} value={k}>{APPLIANCE_ACTION_FR[k]}</option>)}</select></label>
        )}
        <label className="text-xs">Priorité<select className="field mt-1" value={priority} onChange={(e) => setPriority(e.target.value as PreferencePriority)}>
          {(Object.keys(PRIORITY_FR) as PreferencePriority[]).map((k) => <option key={k} value={k}>{PRIORITY_FR[k]}</option>)}</select></label>
        <button type="button" className="btn" onClick={add} disabled={!label.trim()}>Ajouter</button>
      </div>
      {d.preferences.length === 0 ? (
        <p className="text-sm text-ko-muted" data-testid="wishlist-empty">Aucun élément pour l’instant.</p>
      ) : (
        <ul className="divide-y divide-ko-sand" data-testid="wishlist">
          {d.preferences.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
              <span className="badge bg-ko-sand-soft">{PREF_TYPE_FR[p.type]}{p.applianceAction ? ` · ${APPLIANCE_ACTION_FR[p.applianceAction]}` : ''}</span>
              <span className="mr-auto">{p.label}</span>
              <label className="text-xs"><span className="sr-only">Priorité de {p.label}</span>
                <select className="field w-auto" value={p.priority} onChange={(e) => patch(p.id, { priority: e.target.value as PreferencePriority })}>
                  {(Object.keys(PRIORITY_FR) as PreferencePriority[]).map((k) => <option key={k} value={k}>{PRIORITY_FR[k]}</option>)}
                </select></label>
              <button type="button" className="btn px-2" aria-label={`Retirer ${p.label}`} onClick={() => upd((x) => ({ ...x, preferences: x.preferences.filter((q) => q.id !== p.id) }))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Tradeoffs({ d, upd }: { d: Discovery; upd: Upd }) {
  const [t, setT] = useState('');
  const add = () => {
    const s = t.trim().slice(0, 500);
    if (!s) return;
    upd((x) => ({ ...x, tradeoffs: [...x.tradeoffs, { id: newLocalId('arb'), statement: s, provenance: client() }] }));
    setT('');
  };
  return (
    <section className="panel space-y-2" aria-labelledby="trade-h">
      <h2 id="trade-h" className="text-sm font-semibold">Arbitrages</h2>
      <div className="flex gap-2">
        <label className="flex-1 text-xs">Arbitrage déjà fait<input className="field mt-1" value={t} maxLength={500} onChange={(e) => setT(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Ex. : îlot plutôt que table" /></label>
        <button type="button" className="btn self-end" onClick={add} disabled={!t.trim()}>Ajouter</button>
      </div>
      <ul className="list-disc pl-5 text-sm" data-testid="tradeoffs">
        {d.tradeoffs.map((x) => (
          <li key={x.id}>{x.statement} <button type="button" className="text-xs underline" aria-label={`Retirer l’arbitrage ${x.statement}`}
            onClick={() => upd((y) => ({ ...y, tradeoffs: y.tradeoffs.filter((z) => z.id !== x.id) }))}>retirer</button></li>
        ))}
      </ul>
    </section>
  );
}
