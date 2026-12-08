/**
 * FAUX ASSISTANT — TESTS UNIQUEMENT (PRD §12 : « fake uniquement en test, étiquette visible »).
 * Aucun modèle n'est appelé. Ce module n'est importé que par les tests (vérifié par test d'architecture).
 */
import type { AssistantAdapter, AssistantInput } from './input';

export const FAKE_ASSISTANT_LABEL = 'FAUX ASSISTANT — TEST UNIQUEMENT (aucun modèle de langage appelé)';

export function fakeAssistant(script: (input: AssistantInput) => unknown): AssistantAdapter {
  return { label: FAKE_ASSISTANT_LABEL, isFake: true, propose: async (input) => script(input) };
}
