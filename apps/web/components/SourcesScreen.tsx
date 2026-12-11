'use client';
/**
 * S03 Sources : photos, plans PDF, croquis, liens d'inspiration, permissions de partage (PRD S03).
 * - Aucun OCR, aucune lecture automatique : le fichier est une référence manuelle.
 * - Métadonnées (EXIF/GPS…) retirées par le serveur ; erreurs d'envoi explicites.
 * - Liens d'inspiration conservés tels quels, jamais récupérés (pas de requête vers le site cité).
 * - Partage avec le destinataire : NON par défaut, choix explicite par élément.
 */
import { useCallback, useEffect, useState } from 'react';
import type { FileSourceKind, InspirationLink } from '@kitchenos/domain';
import { ALLOWED_MIMES, checkInspirationUrl, provenance, SERVER_QUOTAS } from '@kitchenos/domain';
import { FILE_KIND_FR } from '@kitchenos/passport/labels';
import type { FileView } from '../lib/api-client';
import { api, errorText } from '../lib/api-client';
import { downloadBytes } from '../lib/download';
import { newIdempotencyKey, newLocalId, nowIso } from '../lib/ids';
import { useProject } from '../lib/use-project';
import { Page, PhaseGuard, SyncBar } from './Shell';

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

export function SourcesScreen() {
  const project = useProject();
  return (
    <Page title="Sources et inspirations" current="/sources/"
        intro={<>Ajoutez des photos, plans ou croquis et des liens d’inspiration. Rien n’est lu automatiquement ; vous choisissez ce que le destinataire verra.</>}>
      <PhaseGuard phase={project.phase}>
        <SyncBar sync={project.sync} local={{ save: project.local, draftJson: () => (project.ws ? JSON.stringify(project.ws.draft) : null) }} />
        {project.ws && <Sources project={project} />}
      </PhaseGuard>
    </Page>
  );
}

function Sources({ project }: { project: ReturnType<typeof useProject> }) {
  const draft = project.ws!.draft;
  const link = project.sync.session?.server ?? null;
  const [kind, setKind] = useState<FileSourceKind>('photo');
  const [label, setLabel] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverFiles, setServerFiles] = useState<FileView[] | null>(null);

  const refresh = useCallback(async () => {
    if (!link) return setServerFiles(null);
    const r = await api.listFiles(link.ownerToken, link.projectId);
    setServerFiles(r.ok ? r.body.files : null);
    if (!r.ok) setMsg(`Liste des fichiers indisponible : ${errorText(r)}`);
  }, [link]);
  useEffect(() => void refresh(), [refresh]);

  const upload = async (f: File) => {
    if (!link) return setMsg('Enregistrez d’abord le projet sur le serveur bac à sable (bouton ci-dessus).');
    if (f.size === 0) return setMsg('Fichier refusé : fichier vide.');
    if (f.size > SERVER_QUOTAS.maxFileBytes) return setMsg(`Fichier refusé : ${fmtSize(f.size)} > ${fmtSize(SERVER_QUOTAS.maxFileBytes)} maximum.`);
    if (!ALLOWED_MIMES.includes(f.type)) return setMsg('Fichier refusé : formats acceptés JPEG, PNG, WebP ou PDF.');
    setBusy(true);
    setMsg(`Envoi de « ${f.name} »…`);
    const r = await api.uploadFile(link.ownerToken, link.projectId, kind, f, f.type, newIdempotencyKey());
    setBusy(false);
    if (!r.ok) {
      const det = r.error === 'mime_mismatch' ? ` (déclaré ${String(r.detail?.['declared'])}, détecté ${String(r.detail?.['detected'])})` : '';
      return setMsg(`Fichier refusé : ${errorText(r)}${det}`);
    }
    const fv = r.body.file;
    project.update((c) => ({
      ...c,
      sources: {
        ...c.sources,
        files: [...c.sources.files, {
          id: newLocalId('src'), fileId: fv.fileId, kind, label: (label.trim() || f.name).slice(0, 200), mime: fv.mime as (typeof c.sources.files)[number]['mime'],
          sizeBytes: fv.sizeBytes, sha256: fv.sha256, shareWithRecipient: false,
          provenance: provenance({ sourceType: 'file_reference', sourceRef: fv.fileId, enteredBy: 'client', enteredAt: nowIso() }),
        }],
      },
    }));
    setLabel('');
    setMsg(`« ${f.name} » reçu (${fmtSize(fv.sizeBytes)}${fv.metadataStripped ? ', métadonnées retirées' : ''}). Non partagé par défaut. Synchronisation du dossier…`);
    await project.sync.syncDraft();
    await refresh();
  };

  const setShare = (id: string, on: boolean, what: 'files' | 'inspirations') =>
    project.update((c) => ({ ...c, sources: { ...c.sources, [what]: c.sources[what].map((x) => (x.id === id ? { ...x, shareWithRecipient: on } : x)) } }));

  const referenced = new Set(draft.sources.files.map((f) => f.fileId));
  const orphans = (serverFiles ?? []).filter((f) => !referenced.has(f.fileId));

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-labelledby="files-h">
        <h2 id="files-h" className="text-sm font-semibold">Fichiers</h2>
        {!link && <p className="rounded bg-ko-warning-soft px-2 py-1 text-xs text-ko-warning" data-testid="files-need-server">Les fichiers sont conservés sur le serveur bac à sable : enregistrez d’abord le projet.</p>}
        <div className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end">
          <label className="text-xs">Catégorie<select className="field mt-1" value={kind} onChange={(e) => setKind(e.target.value as FileSourceKind)}>
            {(Object.keys(FILE_KIND_FR) as FileSourceKind[]).map((k) => <option key={k} value={k}>{FILE_KIND_FR[k]}</option>)}</select></label>
          <label className="text-xs">Légende (facultative)<input className="field mt-1" value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. : mur de l’évier" /></label>
          <label className="text-xs">Fichier (JPEG, PNG, WebP, PDF — {fmtSize(SERVER_QUOTAS.maxFileBytes)} max.)
            <input type="file" className="mt-1 block text-xs" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={!link || busy} data-testid="file-input"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
          </label>
        </div>
        <p role="status" aria-live="polite" className="min-h-[1rem] text-xs text-ko-muted" data-testid="sources-message">{msg}</p>
        {draft.sources.files.length === 0 ? <p className="text-sm text-ko-muted">Aucun fichier dans le dossier.</p> : (
          <ul className="divide-y divide-ko-sand text-sm" data-testid="file-list">
            {draft.sources.files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <span className="badge bg-ko-sand-soft">{FILE_KIND_FR[f.kind]}</span>
                <span className="mr-auto">{f.label} <span className="text-xs text-ko-muted">({fmtSize(f.sizeBytes)})</span></span>
                <label className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={f.shareWithRecipient} onChange={(e) => setShare(f.id, e.target.checked, 'files')} /> Visible par le destinataire</label>
                {link && <button type="button" className="btn px-2 text-xs" onClick={async () => {
                  const r = await api.downloadFile(link.ownerToken, link.projectId, f.fileId);
                  if (r.ok) downloadBytes(new Uint8Array(await r.body.blob.arrayBuffer()), f.label, f.mime); else setMsg(errorText(r));
                }}>Télécharger</button>}
                <button type="button" className="btn px-2" aria-label={`Retirer ${f.label} du dossier`}
                  onClick={() => project.update((c) => ({ ...c, sources: { ...c.sources, files: c.sources.files.filter((x) => x.id !== f.id) } }))}>×</button>
              </li>
            ))}
          </ul>
        )}
        {orphans.length > 0 && (
          <div className="space-y-1 rounded bg-ko-paper p-2 text-xs" data-testid="orphans">
            <p>Fichiers sur le serveur qui ne figurent plus dans le brouillon (synchronisez avant de les supprimer définitivement) :</p>
            <ul>{orphans.map((o) => (
              <li key={o.fileId} className="flex items-center gap-2">{FILE_KIND_FR[o.kind as FileSourceKind] ?? o.kind} · {fmtSize(o.sizeBytes)} · {o.createdAt.slice(0, 10)}
                <button type="button" className="underline" onClick={async () => {
                  if (!link || !window.confirm('Supprimer définitivement ce fichier du serveur ?')) return;
                  const r = await api.deleteFile(link.ownerToken, link.projectId, o.fileId, newIdempotencyKey());
                  setMsg(r.ok ? 'Fichier supprimé du serveur.' : `Suppression refusée : ${errorText(r)}`);
                  await refresh();
                }}>Supprimer définitivement</button></li>
            ))}</ul>
          </div>
        )}
      </section>
      <Inspirations items={draft.sources.inspirations} onAdd={(i) => project.update((c) => ({ ...c, sources: { ...c.sources, inspirations: [...c.sources.inspirations, i] } }))}
        onRemove={(id) => project.update((c) => ({ ...c, sources: { ...c.sources, inspirations: c.sources.inspirations.filter((x) => x.id !== id) } }))}
        onShare={(id, on) => setShare(id, on, 'inspirations')} />
    </div>
  );
}

function Inspirations({ items, onAdd, onRemove, onShare }: {
  items: readonly InspirationLink[]; onAdd: (i: InspirationLink) => void; onRemove: (id: string) => void; onShare: (id: string, on: boolean) => void;
}) {
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const add = () => {
    const bad = checkInspirationUrl(url.trim());
    if (bad) return setErr(`Lien refusé : ${bad}.`);
    setErr(null);
    onAdd({ id: newLocalId('insp'), url: url.trim(), label: label.trim().slice(0, 200), note: note.trim().slice(0, 1000), shareWithRecipient: false,
      provenance: provenance({ sourceType: 'user_input', enteredBy: 'client', enteredAt: nowIso() }) });
    setUrl(''); setLabel(''); setNote('');
  };
  return (
    <section className="panel space-y-3" aria-labelledby="insp-h">
      <h2 id="insp-h" className="text-sm font-semibold">Liens d’inspiration</h2>
      <p className="text-xs text-ko-muted">Le lien est conservé tel quel : KitchenOS ne visite pas la page et n’en copie aucune image.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs">Adresse (https://…)<input className="field mt-1" value={url} maxLength={2048} onChange={(e) => setUrl(e.target.value)} aria-invalid={err ? 'true' : undefined} /></label>
        <label className="text-xs">Titre<input className="field mt-1" value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} /></label>
        <label className="text-xs">Ce qui vous plaît<input className="field mt-1" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <button type="button" className="btn" onClick={add} disabled={!url.trim()}>Ajouter le lien</button>
      {err && <p role="alert" className="text-xs text-ko-danger">{err}</p>}
      {items.length === 0 ? <p className="text-sm text-ko-muted">Aucun lien.</p> : (
        <ul className="divide-y divide-ko-sand text-sm" data-testid="inspiration-list">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="mr-auto break-all">{i.label || i.url}{i.note && <span className="text-xs text-ko-muted"> — {i.note}</span>}<br /><span className="text-xs text-ko-muted">{i.url}</span></span>
              <label className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={i.shareWithRecipient} onChange={(e) => onShare(i.id, e.target.checked)} /> Visible par le destinataire</label>
              <button type="button" className="btn px-2" aria-label={`Retirer le lien ${i.label || i.url}`} onClick={() => onRemove(i.id)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
