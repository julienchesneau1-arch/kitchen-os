'use client';
/**
 * Vue 3D WebGL (three.js, MIT — ADR-003). Chargée à la demande, construite UNIQUEMENT depuis la scène (meshSpecs) :
 * mêmes coordonnées que le plan 2D et le dossier. Sans WebGL : repli textuel équivalent, même empreinte de scène.
 * Accessibilité : la liste textuelle des éléments reste toujours disponible (alternative à la vue 3D).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Scene } from '@kitchenos/layout';
import type { MeshSpec } from '../lib/three-scene';
import { meshSpecs } from '../lib/three-scene';

const COLORS: Record<string, number> = {
  wall: 0xd6d3d1, floor_line: 0x44403c, opening: 0x93c5fd, obstacle: 0xfcd34d,
  base: 0xc8a27a, wall_cab: 0xe7d3b8, tall: 0xa8743f, island: 0x8c5f31, filler: 0x78716c,
};
const colorOf = (s: MeshSpec, flagged: ReadonlyMap<string, 'FAIL' | 'UNKNOWN'>) =>
  flagged.get(s.id) === 'FAIL' ? 0xdc2626 : s.kind === 'module' ? (COLORS[s.family === 'wall' ? 'wall_cab' : (s.family ?? 'base')] ?? 0xc8a27a) : (COLORS[s.kind] ?? 0x999999);

type Mode = 'loading' | 'webgl' | 'fallback';

/** Capture PNG de la vue 3D telle que rendue (scène dont l'empreinte est `digest`) ; null si WebGL indisponible. */
export type Capture3D = () => { readonly png: Uint8Array; readonly digest: string } | null;

function dataUrlBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function Studio3D({ scene, digest, flagged, selected, captureRef }: {
  scene: Scene; digest: string; flagged: ReadonlyMap<string, 'FAIL' | 'UNKNOWN'>; selected: string | null;
  captureRef?: React.MutableRefObject<Capture3D | null>;
}) {
  const specs = useMemo(() => meshSpecs(scene), [scene]);
  const host = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [reason, setReason] = useState('');
  // Objets three conservés entre rendus (renderer, scène, groupe des boîtes).
  const ctx = useRef<{ three: typeof import('three'); renderer: import('three').WebGLRenderer; group: import('three').Group; render: () => void; dispose: () => void } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      if (!gl) {
        setReason('WebGL indisponible dans ce navigateur : représentation textuelle équivalente ci-dessous.');
        setMode('fallback');
        return;
      }
      const three = await import('three');
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
      if (cancelled || !host.current) return;
      let renderer: import('three').WebGLRenderer;
      try {
        renderer = new three.WebGLRenderer({ canvas, context: gl as WebGLRenderingContext, antialias: true, preserveDrawingBuffer: true });
      } catch (e) {
        setReason(`Initialisation WebGL refusée (${e instanceof Error ? e.message : 'erreur'}) : représentation textuelle ci-dessous.`);
        setMode('fallback');
        return;
      }
      const el = host.current;
      const w = el.clientWidth || 600;
      const h = Math.round(w * 0.6);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      canvas.setAttribute('aria-hidden', 'true');
      canvas.dataset['testid'] = 'studio3d-canvas';
      el.appendChild(canvas);
      const s3 = new three.Scene();
      s3.background = new three.Color(0xf5f5f4);
      s3.add(new three.HemisphereLight(0xffffff, 0x8c7b6b, 2.2));
      const sun = new three.DirectionalLight(0xffffff, 1.4);
      sun.position.set(4, 8, 6);
      s3.add(sun);
      const group = new three.Group();
      s3.add(group);
      const camera = new three.PerspectiveCamera(45, w / h, 0.05, 200);
      const controls = new OrbitControls(camera, canvas);
      const render = () => renderer.render(s3, camera);
      controls.addEventListener('change', render);
      ctx.current = {
        three, renderer, group, render,
        dispose: () => { controls.dispose(); renderer.dispose(); canvas.remove(); },
      };
      // Cadrage initial sur l'étendue des murs (une seule fois : la caméra de l'utilisateur est ensuite conservée).
      const xs = specs.map((s) => s.position[0]);
      const zs = specs.map((s) => s.position[2]);
      const cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 2;
      const cz = zs.length ? (Math.min(...zs) + Math.max(...zs)) / 2 : -1.5;
      const span = Math.max(xs.length ? Math.max(...xs) - Math.min(...xs) : 4, zs.length ? Math.max(...zs) - Math.min(...zs) : 3, 2);
      camera.position.set(cx + span * 0.9, span * 1.1, cz + span * 1.3);
      controls.target.set(cx, 0.5, cz);
      controls.update();
      setMode('webgl');
    })().catch((e: unknown) => {
      if (!cancelled) {
        setReason(`Vue 3D indisponible (${e instanceof Error ? e.message : 'erreur'}) : représentation textuelle ci-dessous.`);
        setMode('fallback');
      }
    });
    return () => {
      cancelled = true;
      ctx.current?.dispose();
      ctx.current = null;
    };
    // Initialisation unique ; les mises à jour de scène passent par l'effet suivant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const c = ctx.current;
    if (mode !== 'webgl' || !c) return;
    const { three, group } = c;
    for (const o of [...group.children]) {
      group.remove(o);
      const mesh = o as import('three').Mesh;
      mesh.geometry?.dispose();
      (mesh.material as import('three').Material | undefined)?.dispose();
    }
    for (const s of specs) {
      const geo = new three.BoxGeometry(Math.max(s.size[0], 0.001), Math.max(s.size[1], 0.001), Math.max(s.size[2], 0.001));
      const mat = new three.MeshStandardMaterial({
        color: colorOf(s, flagged), transparent: s.kind === 'wall' || s.kind === 'opening', opacity: s.kind === 'wall' ? 0.35 : s.kind === 'opening' ? 0.6 : 1,
        emissive: s.id === selected ? 0x1d4ed8 : 0x000000, emissiveIntensity: s.id === selected ? 0.35 : 0,
      });
      const mesh = new three.Mesh(geo, mat);
      mesh.position.set(s.position[0], s.position[1], s.position[2]);
      mesh.rotation.y = s.rotationY;
      mesh.name = s.id;
      group.add(mesh);
    }
    c.render();
    if (captureRef) {
      const canvas = c.renderer.domElement;
      captureRef.current = () => {
        c.render();
        const url = canvas.toDataURL('image/png');
        return url.startsWith('data:image/png') ? { png: dataUrlBytes(url), digest } : null;
      };
    }
  }, [specs, mode, flagged, selected, captureRef, digest]);

  // Sans WebGL (ou démonté) : aucune capture possible, jamais d'image de remplacement.
  useEffect(() => {
    if (!captureRef) return;
    if (mode !== 'webgl') captureRef.current = null;
    return () => { captureRef.current = null; };
  }, [mode, captureRef]);

  const modules = specs.filter((s) => s.kind === 'module');
  return (
    <section className="panel space-y-2" aria-labelledby="v3d-h" data-testid="studio3d" data-render={mode} data-scene-digest={digest}
      data-meshes={JSON.stringify(modules.map((s) => ({ id: s.id, x: s.position[0], y: s.position[1], z: s.position[2], ry: s.rotationY })))}>
      <h2 id="v3d-h" className="text-sm font-semibold">Vue 3D (même scène que le plan)</h2>
      <p className="text-[11px] text-ko-muted">Volumes génériques, couleurs indicatives : ni rendu photoréaliste, ni matière, ni validation. Rotation : glisser ; zoom : molette.
        {scene.unplaced.length > 0 && <> {scene.unplaced.length} élément(s) non représenté(s) faute de position ou de dimension connue (jamais supposées).</>}</p>
      {mode === 'loading' && <p className="text-xs" aria-busy="true">Chargement de la vue 3D…</p>}
      {mode === 'fallback' && <p role="status" className="text-xs text-ko-warning" data-testid="studio3d-fallback">{reason}</p>}
      <div ref={host} className="w-full overflow-hidden rounded" />
      <details className="text-xs" open={mode === 'fallback'}>
        <summary className="min-h-[44px] cursor-pointer py-2.5 leading-6">Description textuelle de la vue 3D ({modules.length} module(s))</summary>
        <ul className="mt-1 space-y-0.5" data-testid="studio3d-list">
          {modules.map((s) => (
            <li key={s.id}>
              {s.id} : {Math.round(s.size[0] * 1000)} × {Math.round(s.size[2] * 1000)} × {Math.round(s.size[1] * 1000)} mm, centre ({Math.round(s.position[0] * 1000)} ; {Math.round(-s.position[2] * 1000)}) mm, haut à {Math.round((s.position[1] + s.size[1] / 2) * 1000)} mm
              {flagged.get(s.id) === 'FAIL' ? ' — en conflit' : ''}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
