// Pure functions for Room Infrastructure Health calculation (H_r)

import type {
  AlgorithmConfiguration,
  ComplaintItem,
  RoomHealthResult,
} from './types';

const DEFAULT_CATEGORY_WEIGHTS: Record<string, number> = {
  Electricity: 0.25,
  Plumbing: 0.30,
  AC: 0.20,
  WiFi: 0.10,
  Cleaning: 0.15,
  Others: 0.10,
};

/**
 * Calculates Room Infrastructure Health Index (H_r \in [0, 1]).
 *
 * H_r = 1.0 - min(1.0, sum_{c \in activeComplaints} W_cat(c) * exp(-\lambda * age_days(c)))
 */
export function calculateRoomHealth(
  candidateUnitId: number,
  complaints: ComplaintItem[],
  config: AlgorithmConfiguration,
  nowDate: Date = new Date(),
): RoomHealthResult {
  const lambda = config.decay_lambda ?? 0.05;
  const categoryWeights = config.category_weights ?? DEFAULT_CATEGORY_WEIGHTS;

  // Filter complaints associated with this unit and currently active/unresolved
  const relevantComplaints = complaints.filter(
    (c) =>
      c.unit_id === candidateUnitId &&
      (c.status === 'Unsolved' || c.status === 'In Progress'),
  );

  if (relevantComplaints.length === 0) {
    return {
      healthIndex: 1.0,
      healthClassification: 'Excellent',
      activeComplaintCount: 0,
      weightedPenalty: 0.0,
      contributingCategories: [],
      oldestComplaintDays: null,
    };
  }

  let totalPenalty = 0.0;
  const categoriesSet = new Set<string>();
  let maxAgeDays = 0;

  for (const c of relevantComplaints) {
    const weight = categoryWeights[c.category] ?? 0.10;
    const createdAt = new Date(c.created_at);
    const diffTime = Math.max(0, nowDate.getTime() - createdAt.getTime());
    const ageDays = diffTime / (1000 * 60 * 60 * 24);

    if (ageDays > maxAgeDays) {
      maxAgeDays = ageDays;
    }

    const decayFactor = Math.exp(-lambda * ageDays);
    totalPenalty += weight * decayFactor;
    categoriesSet.add(c.category);
  }

  const clampedPenalty = Math.min(1.0, totalPenalty);
  const healthIndex = Math.max(0.0, Math.min(1.0, 1.0 - clampedPenalty));

  let healthClassification: 'Excellent' | 'Good' | 'Fair' | 'Degraded' = 'Excellent';
  if (healthIndex >= 0.85) healthClassification = 'Excellent';
  else if (healthIndex >= 0.70) healthClassification = 'Good';
  else if (healthIndex >= 0.50) healthClassification = 'Fair';
  else healthClassification = 'Degraded';

  return {
    healthIndex: Number(healthIndex.toFixed(4)),
    healthClassification,
    activeComplaintCount: relevantComplaints.length,
    weightedPenalty: Number(clampedPenalty.toFixed(4)),
    contributingCategories: Array.from(categoriesSet),
    oldestComplaintDays: Number(maxAgeDays.toFixed(1)),
  };
}
