import type { Advice } from './advise';
import type { PolishContext } from './client';

export function isAdviceList(value: unknown): value is Advice[];
export function isAssistRequest(value: unknown): value is { bullets: Advice[]; context: PolishContext };
export function validateRewrite(original: Advice[], candidate: unknown, context?: PolishContext): Advice[] | null;
