// Pure functions for Explanation Generation

import type {
  AllocationExplanation,
  AllocationScoreBreakdown,
  CapacityResult,
  CompatibilityResult,
  RoomHealthResult,
} from './types';

export function generateExplanation(
  unitLabel: string,
  bedLabel: string,
  healthResult: RoomHealthResult,
  compatibilityResult: CompatibilityResult,
  capacityResult: CapacityResult,
  scoreBreakdown: AllocationScoreBreakdown,
): AllocationExplanation {
  const positiveFactors: string[] = [];
  const negativeFactors: string[] = [];

  // Health Factors
  if (healthResult.healthIndex >= 0.85) {
    if (healthResult.activeComplaintCount === 0) {
      positiveFactors.push(`Zero active infrastructure complaints in ${unitLabel}`);
    } else {
      positiveFactors.push(
        `High room infrastructure health (${(healthResult.healthIndex * 100).toFixed(0)}%)`,
      );
    }
  } else if (healthResult.healthIndex < 0.60) {
    negativeFactors.push(
      `Active unresolved complaints in ${unitLabel} (${healthResult.contributingCategories.join(', ')})`,
    );
  }

  // Compatibility Factors
  if (compatibilityResult.occupantCount === 0) {
    positiveFactors.push('Unoccupied room (neutral baseline affinity)');
  } else {
    for (const tag of compatibilityResult.explanationTags) {
      positiveFactors.push(tag);
    }
    if (compatibilityResult.affinityScore < 0.50) {
      negativeFactors.push('Lower lifestyle or academic compatibility with current occupants');
    }
  }

  // Capacity Factors
  if (capacityResult.capacityFactor === 1.0) {
    positiveFactors.push(`Completes ${unitLabel} to 100% capacity`);
  } else if (capacityResult.capacityFactor >= 0.50) {
    positiveFactors.push(`Optimizes room utilization (${(capacityResult.capacityFactor * 100).toFixed(0)}% full)`);
  }

  // General summary
  let summary = `Allocation to ${unitLabel} (${bedLabel}) yields a utility score of ${scoreBreakdown.utilityScore.toFixed(1)}/100.`;
  if (scoreBreakdown.utilityScore >= 80) {
    summary = `Highly recommended bed in ${unitLabel} with ${healthResult.healthClassification.toLowerCase()} infrastructure health and strong occupant synergy.`;
  } else if (scoreBreakdown.utilityScore >= 60) {
    summary = `Acceptable bed placement in ${unitLabel} with moderate utility alignment.`;
  } else {
    summary = `Sub-optimal placement in ${unitLabel} due to health penalties or roommate variance.`;
  }

  return {
    summary,
    positiveFactors,
    negativeFactors,
    scoreBreakdown,
  };
}
