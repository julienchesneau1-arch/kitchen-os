/**
 * Corpus SYNTHÉTIQUE de 20 cuisines « simples » (PRD V3 §7, CAT-02) : pièces fictives, besoins fonctionnels fictifs.
 * Sert à MESURER la part des cas couverts par le générateur déterministe — la cible de 80 % est une HYPOTHÈSE (H-36),
 * le résultat mesuré est publié tel quel (evidence/corpus/cat-02-coverage.json). Ce n'est pas un corpus client.
 */
import type { Obstacle, Opening, Room } from '@kitchenos/domain';
import { fixtureBuilders as B } from './index';

export interface CorpusNeeds {
  readonly sink: boolean;
  readonly dishwasher: boolean;
  readonly hob: boolean;
  readonly fridge: boolean;
  readonly oven: boolean;
}

export interface CorpusCase {
  readonly id: string;
  readonly description: string;
  readonly room: Room;
  readonly needs: CorpusNeeds;
}

const BASE_NEEDS: CorpusNeeds = { sink: true, dishwasher: true, hob: true, fridge: true, oven: false };

/** Corpus figé (ne pas modifier sans changer CORPUS_VERSION : la mesure en dépend). */
export const CORPUS_VERSION = 'kitchenos.layout-corpus/1';

export function layoutCorpus(): CorpusCase[] {
  const rect = (id: string, w: number, h: number) => B.walls(id, [w, h, w, h], [90, 90, 90, 90]);
  const door = (id: string, oid: string, wallId: string, off: number, type: Opening['type'] = 'door'): Opening =>
    B.opening(id, { id: oid, type, wallId, offsetMm: B.known(id, off), widthMm: B.known(id, 830) });
  const win = (id: string, oid: string, wallId: string, off: number, width = 1000, sill = 1050): Opening =>
    B.opening(id, {
      id: oid, type: 'window', wallId, offsetMm: B.known(id, off), widthMm: B.known(id, width),
      heightMm: B.known(id, 1150), sillHeightMm: B.known(id, sill), swing: B.known(id, { side: 'into_room' as const, hinge: 'wall_end' as const }),
    });
  const ob = (id: string, oid: string, kind: Obstacle['kind'], wallId: string, off: number, w: number, d: number, h: number, elev: number): Obstacle => ({
    id: oid, kind, label: kind === 'radiator' ? 'Radiateur' : kind === 'boiler' ? 'Chaudière' : 'Élément fixe',
    placement: { mode: 'wall', wallId, offsetMm: B.known(id, off) },
    widthMm: B.known(id, w), depthMm: B.known(id, d), heightMm: B.known(id, h), elevationMm: B.known(id, elev),
    mobility: 'fixed', state: 'existing',
  });
  const c = (id: string, description: string, room: Room, needs: Partial<CorpusNeeds> = {}): CorpusCase => ({
    id, description, room, needs: { ...BASE_NEEDS, ...needs },
  });
  return [
    c('C01', 'Rectangle 3000×2500, porte mur 3, fenêtre mur 1', B.room('C01', rect('C01', 3000, 2500), { openings: [door('C01', 'd1', 'w3', 300), win('C01', 'f1', 'w1', 1000)] })),
    c('C02', 'Rectangle 3600×3000, porte mur 4', B.room('C02', rect('C02', 3600, 3000), { openings: [door('C02', 'd1', 'w4', 1500)] })),
    c('C03', 'Rectangle 4000×3000, porte mur 3, fenêtre mur 1', B.room('C03', rect('C03', 4000, 3000), { openings: [door('C03', 'd1', 'w3', 300), win('C03', 'f1', 'w1', 1500, 1200)] })),
    c('C04', 'Rectangle 2400×3200, porte mur 3', B.room('C04', rect('C04', 2400, 3200), { openings: [door('C04', 'd1', 'w3', 200)] })),
    c('C05', 'Couloir 4500×2000, porte sur petit mur', B.room('C05', rect('C05', 4500, 2000), { openings: [door('C05', 'd1', 'w2', 500)] })),
    c('C06', 'Grande pièce 5000×4000, porte mur 4, fenêtre mur 2', B.room('C06', rect('C06', 5000, 4000), { openings: [door('C06', 'd1', 'w4', 2000), win('C06', 'f1', 'w2', 1200, 1200)] })),
    c('C07', 'Carré 3000×3000, porte mur 1 près de l’angle, fenêtre mur 2', B.room('C07', rect('C07', 3000, 3000), { openings: [door('C07', 'd1', 'w1', 100), win('C07', 'f1', 'w2', 1000)] })),
    c('C08', 'Rectangle 3500×2800, radiateur fixe mur 1, porte mur 3', B.room('C08', rect('C08', 3500, 2800), { openings: [door('C08', 'd1', 'w3', 400)], obstacles: [ob('C08', 'r1', 'radiator', 'w1', 500, 800, 100, 600, 150)] })),
    c('C09', 'Pièce en L (4000/1500/2000/1500/2000/3000), porte mur 6', B.room('C09', B.walls('C09', [4000, 1500, 2000, 1500, 2000, 3000], [90, 90, 270, 90, 90, 90]), { openings: [door('C09', 'd1', 'w6', 1000)] })),
    c('C10', 'Petite pièce 2800×2200 sans fenêtre, porte au milieu du mur 3', B.room('C10', rect('C10', 2800, 2200), { openings: [door('C10', 'd1', 'w3', 1000)] })),
    c('C11', 'Rectangle 3200×2600, porte mur 2, fenêtre basse mur 4', B.room('C11', rect('C11', 3200, 2600), { openings: [door('C11', 'd1', 'w2', 300), win('C11', 'f1', 'w4', 800, 1200, 900)] })),
    c('C12', 'Rectangle 4000×2400, porte au milieu du mur 3, fenêtre mur 1', B.room('C12', rect('C12', 4000, 2400), { openings: [door('C12', 'd1', 'w3', 1600), win('C12', 'f1', 'w1', 400)] })),
    c('C13', 'Rectangle 3800×3400, deux portes (murs 2 et 4)', B.room('C13', rect('C13', 3800, 3400), { openings: [door('C13', 'd1', 'w2', 1200), door('C13', 'd2', 'w4', 1200)] })),
    c('C14', 'Rectangle 3000×2000, four demandé en plus', B.room('C14', rect('C14', 3000, 2000), { openings: [door('C14', 'd1', 'w3', 300)] }), { oven: true }),
    c('C15', 'Rectangle 4200×3000, porte-fenêtre mur 1', B.room('C15', rect('C15', 4200, 3000), { openings: [door('C15', 'pf1', 'w1', 1600, 'french_window'), door('C15', 'd1', 'w3', 300)] })),
    c('C16', 'Carré 2600×2600, porte mur 4, fenêtre mur 2', B.room('C16', rect('C16', 2600, 2600), { openings: [door('C16', 'd1', 'w4', 900), win('C16', 'f1', 'w2', 700)] })),
    c('C17', 'Rectangle 4600×3200, chaudière murale mur 2', B.room('C17', rect('C17', 4600, 3200), { openings: [door('C17', 'd1', 'w4', 1000)], obstacles: [ob('C17', 'b1', 'boiler', 'w2', 1200, 450, 350, 750, 1400)] })),
    c('C18', 'Rectangle 3000×2400 sans lave-vaisselle', B.room('C18', rect('C18', 3000, 2400), { openings: [door('C18', 'd1', 'w3', 300)] }), { dishwasher: false }),
    c('C19', 'Cuisine étroite 1800×3000, porte sur petit mur', B.room('C19', rect('C19', 1800, 3000), { openings: [door('C19', 'd1', 'w1', 500)] })),
    c('C20', 'Carré 3400×3400, radiateur sous fenêtre mur 1, porte mur 3', B.room('C20', rect('C20', 3400, 3400), { openings: [door('C20', 'd1', 'w3', 100), win('C20', 'f1', 'w1', 1100, 1200)], obstacles: [ob('C20', 'r1', 'radiator', 'w1', 1200, 1000, 100, 600, 150)] })),
  ];
}
