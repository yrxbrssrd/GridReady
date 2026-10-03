// Deploys rewrite this file in place; the running server (node --watch) restarts when it changes.
// Shared by the browser and the dependency-free Node handler. No environment or network access here.
const KINDS = new Set(['verdict', 'constraint', 'action', 'alternative', 'caveat']);
const VERDICTS = new Set(['feasible', 'feasible_with_upgrades', 'infeasible']);
const textValue = (value, max) => typeof value === 'string' && value.trim().length > 0
  && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);

export function isAdviceList(value) {
  return Array.isArray(value) && value.length >= 3 && value.length <= 4 && value.every(bullet =>
    bullet && KINDS.has(bullet.kind) && textValue(bullet.text, 110) && !bullet.text.includes('—')
    && (bullet.refIds === undefined || (Array.isArray(bullet.refIds) && bullet.refIds.length <= 512
      && bullet.refIds.every(id => textValue(id, 160)))));
}

export function isAssistRequest(value) {
  return !!value && isAdviceList(value.bullets) && !!value.context
    && textValue(value.context.dcName, 200) && Number.isFinite(value.context.capacityMw)
    && value.context.capacityMw >= 0 && VERDICTS.has(value.context.verdict);
}

const facts = text => text.match(/(?:HK\$)?[+-]?\d+(?:,\d{3})*(?:\.\d+)?(?::\d{2})?(?:%|bn|M\b|\s*(?:MWh?\b|kV\b|km\b|months?\b))?/gu) ?? [];
const capitals = text => text.match(/\p{Lu}[\p{L}\p{N}'’()-]*/gu) ?? [];
const names = text => text.match(/\p{Lu}[\p{L}\p{N}'’()-]*(?:\s+\p{Lu}[\p{L}\p{N}'’()-]*)+|[\p{Script=Han}]+/gu) ?? [];
const qualifiers = text => text.toLowerCase().match(/\b(?:not|no|still|up to|after|before|estimated|estimates|model|proposed|study)\b/gu) ?? [];
function sameBag(a, b) {
  const sorted = [...b].sort();
  return a.length === b.length && [...a].sort().every((value, i) => value === sorted[i]);
}

/** Reject changes in quantities/units, proper names and key qualifications, including extra quantities. */
export function validateRewrite(original, candidate, context) {
  if (!isAdviceList(original) || !isAdviceList(candidate) || candidate.length !== original.length) return null;
  for (let i = 0; i < original.length; i++) {
    const before = original[i], after = candidate[i];
    if (after.kind !== before.kind || !sameBag(facts(before.text), facts(after.text))
      || !sameBag(capitals(before.text), capitals(after.text))
      || !sameBag(qualifiers(before.text), qualifiers(after.text))
      || !sameBag(names(before.text), names(after.text))
      || (context?.dcName && before.text.includes(context.dcName) && !after.text.includes(context.dcName))) return null;
  }
  // A rewrite owns wording only; model-supplied ids and extra fields never reach the UI.
  return original.map((bullet, i) => ({ ...bullet, text: candidate[i].text }));
}
