/** Honest label for who wrote an AI-assisted draft (live mode). */
export function generatorLabel(t, generator) {
  if (generator && String(generator).startsWith('llm:')) return t('live.generatorLlm', { model: String(generator).slice(4) });
  return t('live.generatorRules');
}
