'use client';
import { useProject } from '../lib/use-project';
import { DiscoveryEditor } from './DiscoveryEditor';
import { Page, PhaseGuard, SyncBar } from './Shell';

export function DiscoveryScreen() {
  const project = useProject();
  return (
    <PhaseGuard phase={project.phase}>
      <Page title="Découverte du projet" current="/decouverte/"
        intro={<>Toutes les questions sont facultatives et modifiables. « Je ne sais pas » est une réponse valable : elle sera signalée au professionnel, jamais devinée.</>}>
        {project.notice && <p className="text-xs text-stone-600" data-testid="notice">{project.notice}</p>}
        <SyncBar sync={project.sync} />
        {project.ws && <DiscoveryEditor key={project.sync.session?.server?.revision ?? 0} project={project} />}
      </Page>
    </PhaseGuard>
  );
}
