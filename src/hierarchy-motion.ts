export const HIERARCHY_VISIBLE_ALPHA = 0.015;

/** The body, glow, and incident edges share the same endpoint opacity. */
export function hierarchyNodeAppearance(phase: 'collapse' | 'expand', progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  if (phase === 'expand') return { scale: Math.max(0.01, 1 - (1 - t) ** 3), alpha: t };

  const shrink = Math.min(1, t / 0.65);
  const scale = shrink < 0.15
    ? 1 + shrink / 0.15 * 0.12
    : Math.max(0.01, 1.12 * (1 - ((shrink - 0.15) / 0.85) ** 3));
  return { scale, alpha: 1 - shrink * shrink };
}
