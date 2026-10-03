// Pure functions for Utility Scoring, Hard Constraints, Ranking & FAEB Baseline

import type {
  AlgorithmConfiguration,
  AllocationCandidate,
  AllocationScoreBreakdown,
  CandidateBed,
  HardConstraintResult,
  StudentProfile,
} from './types';
import { calculateRoomHealth } from './roomHealth';
import { calculateRoomAffinity } from './compatibility';
import { calculateCapacityFactor } from './capacity';
import { generateExplanation } from './explainability';

/**
 * Stage 1: Hard Constraint Filter M(s,b) \in {0, 1}
 */
export function evaluateHardConstraints(
  candidate: CandidateBed,
  student: StudentProfile,
): HardConstraintResult {
  const reasons: string[] = [];

  if (candidate.isOccupied) {
    reasons.push('Bed is currently occupied');
  }

  if (student.building_id !== null && candidate.unit.buildingId !== student.building_id) {
    reasons.push(`Bed building (${candidate.unit.buildingId}) does not match student building (${student.building_id})`);
  }

  if (candidate.unit.occupiedCount >= candidate.unit.capacity) {
    reasons.push('Unit is at maximum capacity');
  }

  if (candidate.unit.healthClassification === 'Degraded' && candidate.unit.healthIndex < 0.20) {
    reasons.push('Unit is blocked due to severe infrastructure degradation (< 20% health)');
  }

  const isEligible = reasons.length === 0;

  return {
    isEligible,
    hardMask: isEligible ? 1 : 0,
    reasons,
  };
}

/**
 * Stage 5: Composite Utility Score Calculation
 *
 * U(s,b) = M(s,b) * ( \alpha * H_r + \beta * A_{s,r} + \gamma * F_r ) * 100
 */
export function calculateUtility(
  hardMask: number,
  healthIndex: number,
  affinityScore: number,
  capacityFactor: number,
  config: AlgorithmConfiguration,
): AllocationScoreBreakdown {
  const alpha = config.health_weight ?? 0.350;
  const beta = config.affinity_weight ?? 0.450;
  const gamma = config.capacity_weight ?? 0.200;

  // Validate weight sum approximately equals 1.0
  const weightSum = alpha + beta + gamma;
  const normAlpha = weightSum > 0 ? alpha / weightSum : 0.35;
  const normBeta = weightSum > 0 ? beta / weightSum : 0.45;
  const normGamma = weightSum > 0 ? gamma / weightSum : 0.20;

  const rawUtility = normAlpha * healthIndex + normBeta * affinityScore + normGamma * capacityFactor;
  const finalUtility = hardMask * rawUtility * 100.0;

  return {
    healthScore: Number(healthIndex.toFixed(4)),
    affinityScore: Number(affinityScore.toFixed(4)),
    capacityScore: Number(capacityFactor.toFixed(4)),
    rawUtilityScore: Number(rawUtility.toFixed(4)),
    utilityScore: Number(finalUtility.toFixed(2)),
  };
}

/**
 * Full candidate evaluation pipeline for a single candidate bed.
 */
export function evaluateCandidate(
  candidateBed: CandidateBed,
  student: StudentProfile,
  config: AlgorithmConfiguration,
  complaints: any[], // ComplaintItem[]
): AllocationCandidate {
  const hardResult = evaluateHardConstraints(candidateBed, student);
  const healthResult = calculateRoomHealth(candidateBed.unit.unitId, complaints, config);
  const compatibilityResult = calculateRoomAffinity(student, candidateBed.unit.existingOccupants);
  const capacityResult = calculateCapacityFactor(candidateBed.unit.occupiedCount, candidateBed.unit.capacity);

  const scores = calculateUtility(
    hardResult.hardMask,
    healthResult.healthIndex,
    compatibilityResult.affinityScore,
    capacityResult.capacityFactor,
    config,
  );

  const explanation = generateExplanation(
    candidateBed.unit.unitLabel,
    candidateBed.bedLabel,
    healthResult,
    compatibilityResult,
    capacityResult,
    scores,
  );

  return {
    bedId: candidateBed.bedId,
    bedLabel: candidateBed.bedLabel,
    unitId: candidateBed.unit.unitId,
    unitLabel: candidateBed.unit.unitLabel,
    buildingId: candidateBed.unit.buildingId,
    isEligible: hardResult.isEligible,
    scores,
    explanation,
    roomState: candidateBed.unit,
    healthResult,
    compatibilityResult,
    capacityResult,
  };
}

/**
 * Deterministic Candidate Ranking
 *
 * Primary: Utility Score (descending)
 * Secondary: Room Health (descending)
 * Tertiary: Capacity Factor (descending)
 * Quaternary: Bed ID (ascending - stable tie-break)
 */
export function rankCandidates(candidates: AllocationCandidate[]): AllocationCandidate[] {
  return [...candidates].sort((a, b) => {
    // 1. Eligibility first
    if (a.isEligible !== b.isEligible) {
      return a.isEligible ? -1 : 1;
    }
    // 2. Utility score descending
    if (Math.abs(a.scores.utilityScore - b.scores.utilityScore) > 0.001) {
      return b.scores.utilityScore - a.scores.utilityScore;
    }
    // 3. Room health descending
    if (Math.abs(a.scores.healthScore - b.scores.healthScore) > 0.001) {
      return b.scores.healthScore - a.scores.healthScore;
    }
    // 4. Capacity score descending
    if (Math.abs(a.scores.capacityScore - b.scores.capacityScore) > 0.001) {
      return b.scores.capacityScore - a.scores.capacityScore;
    }
    // 5. Stable tie-breaker: Bed ID ascending
    return a.bedId - b.bedId;
  });
}

/**
 * Baseline Algorithm: First Available Eligible Bed (FAEB)
 *
 * Scans candidate beds in ascending bedId order and selects the first eligible bed.
 * Used exclusively for experimental comparison.
 */
export function evaluateFAEBBaseline(
  candidates: AllocationCandidate[],
): AllocationCandidate | null {
  const eligible = candidates.filter((c) => c.isEligible);
  if (eligible.length === 0) return null;
  // Sort strictly by bedId ascending
  const sorted = [...eligible].sort((a, b) => a.bedId - b.bedId);
  return sorted[0];
}
