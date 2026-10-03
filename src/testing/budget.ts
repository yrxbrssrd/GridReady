/**
 * Timing budgets for tests. Shared CI runners are several times slower and noisier than a laptop, so
 * budgets scale up under CI (GitLab sets CI=true). A failing speed test there must not block a release:
 * real performance is measured in the browser (see memory/lessons.md).
 */
export const CI_SLOWDOWN = 10;
/** Local machines also vary (thermal state, other processes): fail only well past the target. */
export const LOCAL_SLACK = 3;
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
export const budget = (ms: number): number => ms * (env.CI ? CI_SLOWDOWN : LOCAL_SLACK);
