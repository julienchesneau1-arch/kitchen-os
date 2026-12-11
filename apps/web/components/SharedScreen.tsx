'use client';
/**
 * Vue destinataire d'un partage (PRD S08, API-16, TR-03). Le jeton est lu dans le FRAGMENT (#t=…) : jamais
 * transmis dans l'URL d'une requête, ni dans les journaux du serveur. Lien révoqué / expiré : message explicite.
 * Seul le contenu PUBLIÉ (permissions du client) est servi par le serveur.
 */
import { useEffect, useState } from 'react';
import type { PassportSnapshot } from '@kitchenos/passport';
import { dossierOverview } from '@kitchenos/passport/dossier';
import { FILE_KIND_FR } from '@kitchenos/passport/labels';
import type { ApiErr, SharedView } from '../lib/api-client';
import { api, errorText } from '../lib/api-client';
import { downloadBytes } from '../lib/download';
import { parseShareFragment } from '../lib/session';

type State = { kind: 'loading' } | { kind: 'no_token' } | { kind: 'error'; error: ApiErr } | { kind: 'ok'; view: SharedView; token: string };

export function SharedScreen() {
  const [st, setSt] = useState<State>({ kind: 'loading' });
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const token = parseShareFragment(window.location.hash);
    if (!token) return setSt({ kind: 'no_token' });
    void api.viewShared(token).then((r) => setSt(r.ok ? { kind: 'ok', view: r.body, token } : { kind: 'error', error: r }));
  }, []);

  const body = (() => {
    if (st.kind === 'loading') return <p aria-busy="true">Chargement du dossier…</p>;
    if (st.kind === 'no_token') return <p role="alert" data-testid="shared-error">Lien incomplet : demandez au client de vous renvoyer le lien de partage.</p>;
    if (st.kind === 'error') return <p role="alert" data-testid="shared-error" data-error={st.error.error}>{errorText(st.error)}</p>;
    const { view, token } = st;
    const content = view.passport.content;
    const sections = dossierOverview(view.passport.snapshot as PassportSnapshot, content);
    const dl = async (f: 'pdf' | 'json' | 'csv') => {
      const r = await api.exportShared(token, f);
      if (!r.ok) return setMsg(errorText(r));
      downloadBytes(new Uint8Array(await r.body.blob.arrayBuffer()), r.body.filename, r.body.blob.type);
    };
    return (
      <div className="space-y-4">
        <p className="rounded bg-ko-sand-soft px-3 py-2 text-xs" data-testid="shared-grant">
          Dossier partagé par son auteur — révision {view.grant.revision}, accord du {view.grant.consentAt.slice(0, 10)} ({view.grant.consentVersion}).
          Lien valable jusqu’au {view.grant.expiresAt.slice(0, 10)}, révocable à tout moment.
          Ce dossier n’est ni un devis, ni un métré certifié, ni une validation de faisabilité.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={() => void dl('pdf')}>Télécharger le PDF</button>
          <button type="button" className="btn" onClick={() => void dl('csv')}>Fiche de ressaisie (CSV)</button>
          <button type="button" className="btn" onClick={() => void dl('json')}>Export JSON</button>
        </div>
        <p role="status" aria-live="polite" className="text-xs">{msg}</p>
        {sections.map((s) => (
          <section key={s.title} className="panel space-y-1" aria-label={s.title}>
            <h2 className="text-sm font-semibold">{s.title}</h2>
            <ul className="space-y-0.5 text-sm">{s.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </section>
        ))}
        {content.sources.files.length > 0 && (
          <section className="panel space-y-1" aria-labelledby="sf-h">
            <h2 id="sf-h" className="text-sm font-semibold">Fichiers partagés</h2>
            <ul className="text-sm" data-testid="shared-files">{content.sources.files.map((f) => (
              <li key={f.id}>{f.label} ({FILE_KIND_FR[f.kind]}) <button type="button" className="underline" onClick={async () => {
                const r = await api.sharedFile(token, f.fileId);
                if (r.ok) downloadBytes(new Uint8Array(await r.body.blob.arrayBuffer()), f.label, f.mime); else setMsg(errorText(r));
              }}>télécharger</button></li>
            ))}</ul>
          </section>
        )}
        {content.sources.inspirations.length > 0 && (
          <section className="panel space-y-1" aria-labelledby="si-h">
            <h2 id="si-h" className="text-sm font-semibold">Inspirations</h2>
            <ul className="text-sm">{content.sources.inspirations.map((i) => (
              <li key={i.id} className="break-all">{i.label || 'Lien'}{i.note ? ` — ${i.note}` : ''} : <span className="font-mono text-xs">{i.url}</span></li>
            ))}</ul>
            <p className="text-xs text-ko-muted">Adresse affichée en texte : ouvrez-la vous-même si vous le souhaitez.</p>
          </section>
        )}
      </div>
    );
  })();

  return (
    <main id="main" className="mx-auto max-w-3xl space-y-4 p-3 sm:p-6">
      <h1 className="text-[36px] leading-tight sm:text-[44px]">Dossier de préparation de cuisine</h1>
      {body}
    </main>
  );
}
