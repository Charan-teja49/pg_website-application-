// Pure functions for Capacity Consolidation calculation (F_r)

import type { CapacityResult } from './types';

/**
 * Calculates Capacity Consolidation Factor (F_r \in [0, 1]).
 *
 * F_r = (occupied_count + 1) / capacity
 * Rewards placing students in partially filled rooms to prevent capacity fragmentation.
 */
export function calculateCapacityFactor(
  occupiedCount: number,
  capacity: number,
): CapacityResult {
  if (capacity <= 0) {
    return {
      capacityFactor: 0.0,
      fillRatio: 0.0,
      explanationTag: 'Invalid unit capacity (0)',
    };
  }

  const fillRatio = Math.max(0.0, Math.min(1.0, occupiedCount / capacity));
  const newOccupancy = occupiedCount + 1;
  const rawFactor = newOccupancy / capacity;
  const capacityFactor = Math.max(0.0, Math.min(1.0, rawFactor));

  const pct = Math.round(capacityFactor * 100);
  let tag = `Consolidates unit to ${pct}% capacity`;
  if (capacityFactor === 1.0) {
    tag = 'Completes partially filled unit to 100% full capacity';
  } else if (occupiedCount === 0) {
    tag = `Fills first bed in empty unit (${pct}% unit load)`;
  }

  return {
    capacityFactor: Number(capacityFactor.toFixed(4)),
    fillRatio: Number(fillRatio.toFixed(4)),
    explanationTag: tag,
  };
}
