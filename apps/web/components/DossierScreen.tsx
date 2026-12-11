'use client';
/**
 * S08 Passport serveur + partage (PRD S08, DOS-01, TR-01, TR-03, T19, API-16).
 * - Le Passport est figé à une révision SERVEUR ; un brouillon non synchronisé n'est jamais partagé.
 * - Aperçu de partage : ce que le destinataire verra / ce qui reste privé.
 * - Consentement explicite, texte et version affichés tels qu'enregistrés ; lien expirant et révocable.
 * - L'e-mail est déposé dans la boîte d'envoi BAC À SABLE : rien n'est envoyé.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ProjectContent } from '@kitchenos/domain';
import { SHARE_POLICY } from '@kitchenos/domain';
import { FILE_KIND_FR } from '@kitchenos/passport/labels';
import { publishableContent } from '@kitchenos/passport/publish';
import type { GrantView, PassportView, ProjectView } from '../lib/api-client';
import { api, errorText } from '../lib/api-client';
import { downloadBytes } from '../lib/download';
import { newIdempotencyKey } from '../lib/ids';
import { useProject } from '../lib/use-project';
import { Page, PhaseGuard, SyncBar } from './Shell';

const STATUS_FR: Record<ProjectView['status'], string> = {
  draft: 'Brouillon',
  ready_to_share: 'Prêt à partager (dossier généré — ce n’est pas une validation de faisabilité)',
  shared: 'Partagé',
};
const GRANT_FR: Record<GrantView['status'], string> = { active: 'Actif', revoked: 'Révoqué', expired: 'Expiré' };
const ACTION_FR: Record<string, string> = { view: 'consultation', download_pdf: 'PDF', download_json: 'JSON', download_csv: 'CSV', download_file: 'fichier' };

export function DossierScreen() {
  const project = useProject();
  return (
    <Page title="Dossier et partage" current="/dossier/"
        intro={<>Figez une révision dans un Passport (PDF, JSON, fiche CSV), vérifiez ce que le destinataire verra, puis partagez avec votre accord explicite.</>}>
      <PhaseGuard phase={project.phase}>
        <SyncBar sync={project.sync} local={{ save: project.local, draftJson: () => (project.ws ? JSON.stringify(project.ws.draft) : null) }} />
        {project.ws && <Dossier project={project} />}
      </PhaseGuard>
    </Page>
  );
}

async function save(r: Awaited<ReturnType<typeof api.exportPassport>>, setMsg: (s: string) => void) {
  if (!r.ok) return setMsg(errorText(r));
  downloadBytes(new Uint8Array(await r.body.blob.arrayBuffer()), r.body.filename, r.body.blob.type || 'application/octet-stream');
}

function Dossier({ project }: { project: ReturnType<typeof useProject> }) {
  const link = project.sync.session?.server ?? null;
  const [view, setView] = useState<ProjectView | null>(null);
  const [passports, setPassports] = useState<PassportView[]>([]);
  const [grants, setGrants] = useState<GrantView[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  /** Lien créé : affiché une seule fois, conservé à l'écran après la création (le formulaire disparaît). */
  const [created, setCreated] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!link) return;
    const [p, pp, g] = await Promise.all([
      api.getProject(link.ownerToken, link.projectId),
      api.listPassports(link.ownerToken, link.projectId),
      api.listShares(link.ownerToken, link.projectId),
    ]);
    if (p.ok) setView(p.body.project); else setMsg(errorText(p));
    if (pp.ok) setPassports(pp.body.passports);
    if (g.ok) setGrants(g.body.grants);
    return pp.ok ? pp.body.passports : null;
  }, [link]);
  useEffect(() => void refresh(), [refresh]);

  if (!link) {
    return <p className="panel text-sm" data-testid="dossier-need-server">Le dossier partageable est généré par le serveur bac à sable : enregistrez d’abord le projet (bouton ci-dessus). Le Passport local reste disponible depuis le <Link href="/room/" className="underline">relevé</Link>.</p>;
  }

  const generate = async () => {
    setBusy(true);
    setMsg('Demande envoyée…');
    const r = await api.requestPassport(link.ownerToken, link.projectId, link.revision, newIdempotencyKey());
    if (!r.ok) {
      setBusy(false);
      return setMsg(`Refusé : ${errorText(r)}`);
    }
    setMsg(`Passport de la révision ${r.body.passport.revision} en file d’attente (statut : ${r.body.passport.status}).`);
    // Suivi du job : statut immédiat (PRD PERF-03), puis relecture jusqu'à 30 s.
    for (let i = 0; i < 30; i++) {
      const list = await refresh();
      const cur = list?.find((x) => x.passportId === r.body.passport.passportId);
      if (cur && cur.status !== 'queued') {
        setMsg(cur.status === 'ready' ? `Passport prêt (révision ${cur.revision}).` : 'Génération échouée : réessayez ; le brouillon est intact.');
        break;
      }
      await new Promise((res) => setTimeout(res, 1000));
    }
    setBusy(false);
  };

  const ready = passports.filter((p) => p.status === 'ready');
  const latest = ready[ready.length - 1] ?? null;
  const active = grants.find((g) => g.status === 'active') ?? null;
  const dirty = project.sync.state !== 'synced';

  return (
    <div className="space-y-4">
      <section className="panel space-y-2 text-sm" aria-labelledby="st-h">
        <h2 id="st-h" className="text-sm font-semibold">État du projet</h2>
        <p data-testid="project-status" data-status={view?.status ?? ''}>{view ? STATUS_FR[view.status] : 'Chargement…'}</p>
        {view?.origin === 'partner_link' && <p className="text-xs text-stone-600">Origine : lien partenaire{view.originRef ? ` (${view.originRef})` : ''}.</p>}
      </section>

      <section className="panel space-y-3" aria-labelledby="pp-h">
        <h2 id="pp-h" className="text-sm font-semibold">Passport (révision figée)</h2>
        {dirty && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900" data-testid="dossier-dirty">Votre brouillon contient des modifications non synchronisées : le Passport portera sur la révision serveur {link.revision}.</p>}
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void generate()} data-testid="generate-passport">
          Générer le Passport de la révision {link.revision}
        </button>
        <p role="status" aria-live="polite" className="min-h-[1rem] text-xs text-stone-700" data-testid="dossier-message">{msg}</p>
        {passports.length === 0 ? <p className="text-sm text-stone-600">Aucun Passport généré.</p> : (
          <ul className="divide-y divide-stone-100 text-sm" data-testid="passport-list">
            {[...passports].reverse().map((p) => (
              <li key={p.passportId} className="flex flex-wrap items-center gap-2 py-1.5" data-status={p.status}>
                <span className="mr-auto">Révision {p.revision} · {p.status === 'ready' ? 'prêt' : p.status === 'queued' ? 'en cours' : 'échec'} · {p.createdAt.slice(0, 16).replace('T', ' ')}</span>
                {p.status === 'ready' && (['pdf', 'json', 'csv'] as const).map((f) => (
                  <button key={f} type="button" className="btn px-2 text-xs" onClick={async () => save(await api.exportPassport(link.ownerToken, p.passportId, f), setMsg)}>{f.toUpperCase()}</button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      {latest && <SharePreview link={link} passport={latest} />}
      {latest && !active && <ShareForm link={link} passport={latest} onDone={async (m, url) => { setCreated(url); setMsg(m); await refresh(); }} />}
      {created && (
        <div className="panel space-y-1 border-emerald-300 bg-emerald-50 text-xs" data-testid="share-created">
          <p>Lien de consultation (à transmettre vous-même ; affiché une seule fois) :</p>
          <input readOnly className="field font-mono" value={created} aria-label="Lien de partage" data-testid="share-link" onFocus={(e) => e.target.select()} />
          <p><Link href="/sandbox/outbox/" className="underline">Voir l’e-mail dans la boîte d’envoi bac à sable</Link> (non envoyé).</p>
        </div>
      )}
      <Grants link={link} grants={grants} onChange={async (m) => { setMsg(m); await refresh(); }} />
    </div>
  );
}

function SharePreview({ link, passport }: { link: { ownerToken: string; projectId: string }; passport: PassportView }) {
  const [content, setContent] = useState<ProjectContent | null>(null);
  useEffect(() => {
    void api.getRevision(link.ownerToken, link.projectId, passport.revision).then((r) => setContent(r.ok ? r.body.content : null));
  }, [link, passport.revision]);
  if (!content) return null;
  const pub = publishableContent(content);
  const hiddenFiles = content.sources.files.filter((f) => !f.shareWithRecipient);
  const hiddenInsp = content.sources.inspirations.filter((i) => !i.shareWithRecipient);
  return (
    <section className="panel space-y-2 text-sm" aria-labelledby="prev-h" data-testid="share-preview">
      <h2 id="prev-h" className="text-sm font-semibold">Aperçu du partage — révision {passport.revision}</h2>
      <p>Le destinataire verra : projet, découverte, préférences et arbitrages, relevé déclaré, éléments à vérifier, budget déclaré, et :</p>
      <ul className="list-disc pl-5">
        <li data-testid="preview-files">{pub.content.sources.files.length} fichier(s) : {pub.content.sources.files.map((f) => `${f.label} (${FILE_KIND_FR[f.kind]})`).join(', ') || 'aucun'}</li>
        <li>{pub.content.sources.inspirations.length} lien(s) d’inspiration</li>
      </ul>
      <p className="text-stone-700" data-testid="preview-private">Reste privé : {hiddenFiles.length} fichier(s){hiddenFiles.length ? ` (${hiddenFiles.map((f) => f.label).join(', ')})` : ''}, {hiddenInsp.length} lien(s).
        Pour changer, modifiez les permissions dans « Sources », synchronisez et générez un nouveau Passport.</p>
    </section>
  );
}

function ShareForm({ link, passport, onDone }: { link: { ownerToken: string; projectId: string }; passport: PassportView; onDone: (m: string, url: string) => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [days, setDays] = useState(String(SHARE_POLICY.defaultExpiryDays));
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const share = async () => {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > SHARE_POLICY.maxExpiryDays) return setErr(`Durée : entier de 1 à ${SHARE_POLICY.maxExpiryDays} jours.`);
    const r = await api.createShare(link.ownerToken, link.projectId, {
      passportId: passport.passportId, recipientEmail: email.trim(), expiresInDays: n,
      consent: { accepted: true, version: SHARE_POLICY.consentVersion, statement: SHARE_POLICY.consentStatement },
    }, newIdempotencyKey());
    if (!r.ok) return setErr(`Partage refusé : ${errorText(r)}`);
    setErr(null);
    await onDone(`Partage créé (révision ${r.body.grant.revision}, expire le ${r.body.grant.expiresAt.slice(0, 10)}). E-mail déposé dans la boîte d’envoi bac à sable — non envoyé.`, `${window.location.origin}${r.body.sharePath}`);
  };
  return (
    <section className="panel space-y-3 text-sm" aria-labelledby="share-h">
      <h2 id="share-h" className="text-sm font-semibold">Partager la révision {passport.revision}</h2>
      <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
        <label className="text-xs">E-mail du destinataire (professionnel choisi par vous)
          <input type="email" className="field mt-1" value={email} maxLength={254} autoComplete="off" onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="text-xs">Validité (jours, 1 à {SHARE_POLICY.maxExpiryDays})
          <input className="field mt-1" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></label>
      </div>
      <label className="flex items-start gap-2 rounded bg-stone-50 p-2 text-xs">
        <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent" />
        <span>{SHARE_POLICY.consentStatement} <span className="text-stone-500">(texte {SHARE_POLICY.consentVersion})</span></span>
      </label>
      <button type="button" className="btn btn-primary" disabled={!consent || !email.trim()} onClick={() => void share()}>Partager avec ce destinataire</button>
      {err && <p role="alert" className="text-xs text-red-700">{err}</p>}
    </section>
  );
}

function Grants({ link, grants, onChange }: { link: { ownerToken: string }; grants: GrantView[]; onChange: (m: string) => Promise<void> }) {
  if (grants.length === 0) return null;
  return (
    <section className="panel space-y-2 text-sm" aria-labelledby="gr-h">
      <h2 id="gr-h" className="text-sm font-semibold">Partages</h2>
      <ul className="divide-y divide-stone-100" data-testid="grant-list">
        {[...grants].reverse().map((g) => (
          <li key={g.grantId} className="space-y-1 py-2" data-status={g.status}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto">{g.recipientEmail} · révision {g.revision} · {GRANT_FR[g.status]} · expire le {g.expiresAt.slice(0, 10)}</span>
              {g.status === 'active' && (
                <button type="button" className="btn" onClick={async () => {
                  if (!window.confirm('Révoquer ce partage ? Le lien cessera immédiatement de fonctionner.')) return;
                  const r = await api.revokeShare(link.ownerToken, g.grantId, newIdempotencyKey());
                  await onChange(r.ok ? 'Partage révoqué : le lien ne fonctionne plus.' : `Révocation refusée : ${errorText(r)}`);
                }}>Révoquer</button>
              )}
            </div>
            <p className="text-xs text-stone-600">Consentement {g.consentVersion} du {g.consentAt.slice(0, 16).replace('T', ' ')}.
              Accès : {g.accessLog && g.accessLog.length ? g.accessLog.map((l) => `${l.at.slice(0, 16).replace('T', ' ')} ${ACTION_FR[l.action] ?? l.action} (${l.outcome})`).join(' ; ') : 'aucun'}.</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
