// Pure functions for Co-Occupant Affinity calculation (A_{s,r})

import type {
  CompatibilityResult,
  OccupantProfile,
  PairwiseAffinityDetail,
  StudentProfile,
} from './types';

function calculateAge(dobStr: string | null): number | null {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (isNaN(dob.getTime())) return null;
  const ageDifMs = Date.now() - dob.getTime();
  const ageDate = new Date(ageDifMs);
  return Math.abs(ageDate.getUTCFullYear() - 1970);
}

/**
 * Calculates pairwise affinity between target student and a single occupant.
 */
export function calculatePairwiseAffinity(
  student: StudentProfile,
  occupant: OccupantProfile,
): PairwiseAffinityDetail {
  let score = 0.0;
  const matchingAttributes: string[] = [];
  const differingAttributes: string[] = [];

  // 1. Academic Branch (weight 0.35)
  if (student.branch && occupant.branch) {
    if (student.branch.trim().toLowerCase() === occupant.branch.trim().toLowerCase()) {
      score += 0.35;
      matchingAttributes.push(`Same branch (${student.branch})`);
    } else {
      differingAttributes.push(`Different branch (${student.branch} vs ${occupant.branch})`);
    }
  } else {
    score += 0.175; // neutral fallback
  }

  // 2. Dietary Preference (weight 0.35)
  if (student.is_veg !== null && occupant.is_veg !== null) {
    if (student.is_veg === occupant.is_veg) {
      score += 0.35;
      matchingAttributes.push(student.is_veg ? 'Matching vegetarian diet' : 'Matching non-veg diet');
    } else {
      differingAttributes.push('Mixed dietary preference (veg vs non-veg)');
    }
  } else {
    score += 0.175; // neutral fallback
  }

  // 3. Age Group (weight 0.15)
  const studentAge = calculateAge(student.dob);
  const occupantAge = calculateAge(occupant.dob);
  if (studentAge !== null && occupantAge !== null) {
    const diff = Math.abs(studentAge - occupantAge);
    if (diff <= 2) {
      score += 0.15;
      matchingAttributes.push(`Close age alignment (${studentAge} & ${occupantAge})`);
    } else if (diff <= 5) {
      score += 0.08;
      matchingAttributes.push(`Moderate age alignment (${studentAge} & ${occupantAge})`);
    } else {
      differingAttributes.push(`Age variance (${studentAge} vs ${occupantAge})`);
    }
  } else {
    score += 0.08; // neutral fallback
  }

  // 4. Sleep Schedule (weight 0.075)
  const sSleep = student.sleep_schedule ?? 'Flexible';
  const oSleep = occupant.sleep_schedule ?? 'Flexible';
  if (sSleep === 'Flexible' || oSleep === 'Flexible' || sSleep === oSleep) {
    score += 0.075;
    if (sSleep === oSleep && sSleep !== 'Flexible') {
      matchingAttributes.push(`Matching ${sSleep} sleep schedule`);
    }
  } else {
    differingAttributes.push(`Opposing sleep schedules (${sSleep} vs ${oSleep})`);
  }

  // 5. Study Habit (weight 0.075)
  const sStudy = student.study_habit ?? 'Flexible';
  const oStudy = occupant.study_habit ?? 'Flexible';
  if (sStudy === 'Flexible' || oStudy === 'Flexible' || sStudy === oStudy) {
    score += 0.075;
    if (sStudy === oStudy && sStudy !== 'Flexible') {
      matchingAttributes.push(`Matching ${sStudy} study habits`);
    }
  } else {
    differingAttributes.push(`Opposing study habits (${sStudy} vs ${oStudy})`);
  }

  const finalScore = Math.max(0.0, Math.min(1.0, score));

  return {
    occupantId: occupant.id,
    occupantName: occupant.name,
    score: Number(finalScore.toFixed(4)),
    matchingAttributes,
    differingAttributes,
  };
}

/**
 * Calculates aggregate Co-Occupant Affinity (A_{s,r} \in [0, 1]) for a room.
 */
export function calculateRoomAffinity(
  student: StudentProfile,
  occupants: OccupantProfile[],
): CompatibilityResult {
  // Empty room handling: Baseline neutral affinity 0.75
  if (!occupants || occupants.length === 0) {
    return {
      affinityScore: 0.75,
      occupantCount: 0,
      pairwiseDetails: [],
      explanationTags: ['Empty room (default baseline affinity 0.75)'],
    };
  }

  const details: PairwiseAffinityDetail[] = [];
  let totalScore = 0.0;

  for (const occ of occupants) {
    const detail = calculatePairwiseAffinity(student, occ);
    details.push(detail);
    totalScore += detail.score;
  }

  const meanScore = totalScore / occupants.length;
  const clampedScore = Math.max(0.0, Math.min(1.0, meanScore));

  const explanationTags: string[] = [];
  for (const d of details) {
    for (const m of d.matchingAttributes) {
      if (!explanationTags.includes(m)) explanationTags.push(m);
    }
  }

  return {
    affinityScore: Number(clampedScore.toFixed(4)),
    occupantCount: occupants.length,
    pairwiseDetails: details,
    explanationTags,
  };
}
