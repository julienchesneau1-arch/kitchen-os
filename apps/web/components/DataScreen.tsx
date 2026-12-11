'use client';
/**
 * Mes données (PRD SEC-10, P-01) : lien de reprise, export complet, suppression serveur, effacement local.
 * Chaque action destructrice demande une confirmation explicite ; rien n'est supprimé implicitement.
 */
import { useState } from 'react';
import { api, errorText } from '../lib/api-client';
import { downloadBytes } from '../lib/download';
import { newIdempotencyKey } from '../lib/ids';
import { clearSession, loadSession, SESSION_KEY } from '../lib/session';
import { useProject } from '../lib/use-project';
import { STORAGE_KEY } from '../lib/workspace';
import { Page, PhaseGuard } from './Shell';

export function DataScreen() {
  const project = useProject();
  const link = project.sync.session?.server ?? null;
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  const resume = link ? `${typeof window === 'undefined' ? '' : window.location.origin}/reprendre/#k=${link.projectId}.${link.ownerToken}` : null;
  const refreshSession = () => project.sync.setSession(loadSession(window.localStorage));

  return (
    <Page title="Mes données" current="/donnees/" intro={<>Sans compte : votre projet est rattaché à ce navigateur et à votre lien de reprise. Vous pouvez tout exporter ou tout supprimer.</>}>
      <PhaseGuard phase={project.phase}>
        <p role="status" aria-live="polite" className="min-h-[1rem] text-sm" data-testid="data-message">{msg}</p>
        <section className="panel space-y-2 text-sm" aria-labelledby="srv-h">
          <h2 id="srv-h" className="text-sm font-semibold">Projet sur le serveur bac à sable</h2>
          {!link ? <p data-testid="no-server">Aucun projet serveur lié à ce navigateur.</p> : (
            <>
              <p>Lien de reprise — <strong>gardez-le pour vous</strong> : il donne accès au projet depuis un autre appareil. Il n’est jamais envoyé au serveur dans une adresse.</p>
              <input readOnly className="field font-mono text-xs" value={resume ?? ''} aria-label="Lien de reprise" data-testid="resume-link" onFocus={(e) => e.target.select()} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn" onClick={async () => {
                  const r = await api.dataExport(link.ownerToken, link.projectId);
                  if (!r.ok) return setMsg(errorText(r));
                  downloadBytes(new Uint8Array(await r.body.blob.arrayBuffer()), r.body.filename, 'application/json');
                  setMsg('Export complet téléchargé (projet, révisions, fichiers, Passports, partages, e-mails bac à sable).');
                }}>Exporter toutes mes données (JSON)</button>
                <button type="button" className="btn" onClick={() => {
                  if (!window.confirm('Oublier le lien dans ce navigateur ? Sans le lien de reprise, le projet serveur ne sera plus accessible.')) return;
                  clearSession(window.localStorage);
                  refreshSession();
                  setMsg('Lien oublié dans ce navigateur. Le projet serveur existe toujours.');
                }}>Oublier le lien dans ce navigateur</button>
              </div>
              <div className="space-y-1 rounded border border-ko-danger bg-ko-danger-soft p-2">
                <label className="block text-xs">Suppression définitive du projet serveur (révisions, fichiers, Passports, partages — les liens partagés cessent de fonctionner). Tapez SUPPRIMER :
                  <input className="field mt-1 w-40" value={confirm} onChange={(e) => setConfirm(e.target.value)} data-testid="delete-confirm" /></label>
                <button type="button" className="btn" disabled={confirm !== 'SUPPRIMER'} onClick={async () => {
                  const r = await api.deleteProject(link.ownerToken, link.projectId, newIdempotencyKey());
                  if (!r.ok) return setMsg(`Suppression refusée : ${errorText(r)}`);
                  clearSession(window.localStorage);
                  refreshSession();
                  setConfirm('');
                  setMsg('Projet supprimé du serveur. Le brouillon de ce navigateur est conservé (effaçable ci-dessous).');
                }}>Supprimer définitivement</button>
              </div>
            </>
          )}
        </section>
        <section className="panel space-y-2 text-sm" aria-labelledby="loc-h">
          <h2 id="loc-h" className="text-sm font-semibold">Données de ce navigateur</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => downloadBytes(window.localStorage.getItem(STORAGE_KEY) ?? '', 'kitchenos-projet-local.json', 'application/json')}>Télécharger le brouillon local</button>
            <button type="button" className="btn" onClick={() => {
              if (!window.confirm('Effacer le brouillon et le lien de ce navigateur ? (Le projet serveur, s’il existe, n’est pas supprimé.)')) return;
              window.localStorage.removeItem(STORAGE_KEY);
              window.localStorage.removeItem(SESSION_KEY);
              window.location.assign('/');
            }}>Effacer les données de ce navigateur</button>
          </div>
        </section>
      </PhaseGuard>
    </Page>
  );
}
