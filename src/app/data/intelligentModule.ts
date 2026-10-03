// Data Access & Orchestration Service for the Intelligent Accommodation Module

import { supabase, pgError } from '../lib/supabase';
import type {
  AlgorithmConfiguration,
  AllocationCandidate,
  CandidateBed,
  ComplaintItem,
  EnrichedRoomState,
  OccupantProfile,
  RecommendationOutput,
  StudentProfile,
} from './intelligence/types';
import {
  evaluateCandidate,
  evaluateFAEBBaseline,
  rankCandidates,
} from './intelligence/scoring';

const DEFAULT_CONFIG: AlgorithmConfiguration = {
  id: 1,
  version_label: 'v1.0-default',
  is_active: true,
  health_weight: 0.350,
  affinity_weight: 0.450,
  capacity_weight: 0.200,
  decay_lambda: 0.0500,
  category_weights: {
    Electricity: 0.25,
    Plumbing: 0.30,
    AC: 0.20,
    WiFi: 0.10,
    Cleaning: 0.15,
    Others: 0.10,
  },
  min_health_threshold: 0.200,
};

/**
 * Retrieves the currently active algorithm configuration from database,
 * or falls back to the v1.0-default baseline configuration safely.
 */
export async function getActiveAlgorithmConfiguration(): Promise<AlgorithmConfiguration> {
  try {
    const { data, error } = await supabase
      .from('algorithm_configurations')
      .select('*')
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) return DEFAULT_CONFIG;

    return {
      id: Number(data.id),
      version_label: String(data.version_label ?? 'v1.0-default'),
      is_active: Boolean(data.is_active),
      health_weight: Number(data.health_weight ?? 0.35),
      affinity_weight: Number(data.affinity_weight ?? 0.45),
      capacity_weight: Number(data.capacity_weight ?? 0.20),
      decay_lambda: Number(data.decay_lambda ?? 0.05),
      category_weights: (data.category_weights as Record<string, number>) ?? DEFAULT_CONFIG.category_weights,
      min_health_threshold: Number(data.min_health_threshold ?? 0.20),
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Retrieves target student profile with preference attributes.
 * Includes defensive fallback if preference columns are missing from remote schema.
 */
export async function getStudentProfile(studentId: number): Promise<StudentProfile | null> {
  const { data, error } = await supabase
    .from('students')
    .select('id, auth_user_id, name, mobile, building_id, bed_id, branch, course, dob, is_veg, sleep_schedule, study_habit, notes')
    .eq('id', studentId)
    .maybeSingle();

  if (error) {
    if (error.code === '42703' || error.message?.includes('sleep_schedule') || error.code === 'PGRST204' || error.code === 'PGRST200') {
      // Fallback query for standard columns when preference columns are not yet in remote schema
      const { data: fbData, error: fbErr } = await supabase
        .from('students')
        .select('id, auth_user_id, name, mobile, building_id, bed_id, branch, course, dob, is_veg, notes')
        .eq('id', studentId)
        .maybeSingle();

      if (fbErr) throw pgError(fbErr, 'getStudentProfile.fallback');
      if (!fbData) return null;

      return {
        ...fbData,
        sleep_schedule: 'Flexible',
        study_habit: 'Flexible',
      } as StudentProfile;
    }
    throw pgError(error, 'getStudentProfile');
  }

  if (!data) return null;

  return {
    ...data,
    sleep_schedule: data.sleep_schedule ?? 'Flexible',
    study_habit: data.study_habit ?? 'Flexible',
  } as StudentProfile;
}

/**
 * Batched data retriever for building candidate beds, enriched units, occupants & complaints.
 * Uses 2-step retrieval to eliminate PostgREST ambiguous join PGRST201 errors.
 */
export async function fetchBuildingState(buildingId: number): Promise<{
  candidateBeds: CandidateBed[];
  activeComplaints: ComplaintItem[];
}> {
  // 1. Fetch beds & leaf units in building
  const { data: bedRows, error: bedErr } = await supabase
    .from('beds')
    .select('id, label, is_occupied, unit_id, units!inner(id, building_id, label, type, capacity, occupied_count, vacancy_status)')
    .eq('units.building_id', buildingId);

  if (bedErr) throw pgError(bedErr, 'fetchBuildingState.beds');

  // Map bedId -> unitId
  const bedIdToUnitId: Record<number, number> = {};
  const bedIds: number[] = [];
  for (const b of bedRows ?? []) {
    const bId = Number(b.id);
    const uId = Number(b.unit_id);
    if (bId && uId) {
      bedIdToUnitId[bId] = uId;
      bedIds.push(bId);
    }
  }

  // 2. Fetch occupants whose bed_id is in bedIds (Direct ID filtering, zero embedding joins, zero PGRST201 errors)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let occupantRows: any[] = [];
  if (bedIds.length > 0) {
    const { data: occData, error: occErr } = await supabase
      .from('students')
      .select('id, name, branch, course, dob, is_veg, sleep_schedule, study_habit, bed_id')
      .in('bed_id', bedIds);

    if (occErr) {
      if (occErr.code === '42703' || occErr.message?.includes('sleep_schedule') || occErr.code === 'PGRST204' || occErr.code === 'PGRST200') {
        const { data: fbOcc, error: fbOccErr } = await supabase
          .from('students')
          .select('id, name, branch, course, dob, is_veg, bed_id')
          .in('bed_id', bedIds);

        if (fbOccErr) throw pgError(fbOccErr, 'fetchBuildingState.occupants.fallback');
        occupantRows = fbOcc ?? [];
      } else {
        throw pgError(occErr, 'fetchBuildingState.occupants');
      }
    } else {
      occupantRows = occData ?? [];
    }
  }

  // Group occupants by unit_id using bedIdToUnitId map
  const occupantsByUnit: Record<number, OccupantProfile[]> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const s of occupantRows) {
    const bedId = Number(s.bed_id);
    const unitId = bedIdToUnitId[bedId];
    if (!unitId) continue;
    if (!occupantsByUnit[unitId]) occupantsByUnit[unitId] = [];
    occupantsByUnit[unitId].push({
      id: Number(s.id),
      name: String(s.name ?? 'Occupant'),
      branch: s.branch ?? null,
      course: s.course ?? null,
      dob: s.dob ?? null,
      is_veg: s.is_veg ?? null,
      sleep_schedule: s.sleep_schedule ?? 'Flexible',
      study_habit: s.study_habit ?? 'Flexible',
    });
  }

  // 3. Fetch active complaints in building
  let activeComplaints: ComplaintItem[] = [];
  try {
    const { data: compRows, error: compErr } = await supabase
      .from('complaints')
      .select('id, unit_id, category, status, created_at')
      .eq('building_id', buildingId)
      .in('status', ['Unsolved', 'In Progress']);

    if (!compErr) {
      activeComplaints = (compRows ?? []) as ComplaintItem[];
    }
  } catch {
    // Non-blocking complaint lookup fallback
  }

  // 4. Construct CandidateBed structures
  const candidateBeds: CandidateBed[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const b of (bedRows ?? []) as any[]) {
    const u = b.units;
    const unitId = Number(u.id);
    const existingOccupants = occupantsByUnit[unitId] ?? [];
    const capacity = Number(u.capacity ?? 0);
    const occupiedCount = Number(u.occupied_count ?? existingOccupants.length);

    const roomState: EnrichedRoomState = {
      unitId,
      unitLabel: String(u.label ?? `Unit ${unitId}`),
      unitType: String(u.type ?? 'room'),
      buildingId: Number(u.building_id),
      capacity,
      occupiedCount,
      vacancyStatus: u.vacancy_status ?? 'Available',
      activeComplaintCount: 0,
      weightedPenaltySum: 0.0,
      healthIndex: 1.0,
      healthClassification: 'Excellent',
      existingOccupants,
      fillRatio: capacity > 0 ? occupiedCount / capacity : 0.0,
    };

    candidateBeds.push({
      bedId: Number(b.id),
      bedLabel: String(b.label),
      isOccupied: Boolean(b.is_occupied),
      unit: roomState,
    });
  }

  return { candidateBeds, activeComplaints };
}

/**
 * Main Advisory API: Generates context-aware accommodation recommendations for a student.
 * Persists an audit record to `smart_allocation_recommendations` table without changing bed assignments.
 */
export async function getAccommodationRecommendations(
  studentId: number,
  buildingIdOverride?: number | null,
): Promise<RecommendationOutput> {
  const student = await getStudentProfile(studentId);
  if (!student) {
    throw new Error(`Student with ID #${studentId} not found.`);
  }

  const buildingId = buildingIdOverride ?? student.building_id;
  if (!buildingId) {
    throw new Error(`Student #${studentId} (${student.name}) is not assigned to any building.`);
  }

  const config = await getActiveAlgorithmConfiguration();
  const { candidateBeds, activeComplaints } = await fetchBuildingState(buildingId);

  if (candidateBeds.length === 0) {
    return {
      studentId,
      studentName: student.name,
      buildingId,
      configVersion: config.version_label,
      generatedAt: new Date().toISOString(),
      topCandidate: null,
      rankedCandidates: [],
      baselineCandidate: null,
    };
  }

  // Evaluate every candidate bed
  const evaluated = candidateBeds.map((bed) =>
    evaluateCandidate(bed, student, config, activeComplaints),
  );

  // Deterministically rank candidates
  const rankedCandidates = rankCandidates(evaluated);
  const topCandidate = rankedCandidates.find((c) => c.isEligible) ?? null;
  const baselineCandidate = evaluateFAEBBaseline(rankedCandidates);

  // Persist recommendation audit record (status: 'Suggested')
  try {
    await supabase.from('smart_allocation_recommendations').insert({
      student_id: studentId,
      building_id: buildingId,
      config_id: config.id,
      top_score: topCandidate ? topCandidate.scores.utilityScore : 0.0,
      selected_bed_id: topCandidate ? topCandidate.bedId : null,
      candidates_json: rankedCandidates.map((c) => ({
        bedId: c.bedId,
        bedLabel: c.bedLabel,
        unitLabel: c.unitLabel,
        score: c.scores.utilityScore,
        isEligible: c.isEligible,
        summary: c.explanation.summary,
      })),
      explanation_json: topCandidate ? topCandidate.explanation : null,
      status: 'Suggested',
    });
  } catch {
    // Non-blocking audit persistence fallback
  }

  return {
    studentId,
    studentName: student.name,
    buildingId,
    configVersion: config.version_label,
    generatedAt: new Date().toISOString(),
    topCandidate,
    rankedCandidates,
    baselineCandidate,
  };
}

/**
 * Returns experimental comparison data (FAEB Baseline vs Proposed Engine).
 */
export async function getExperimentalComparison(studentId: number) {
  const result = await getAccommodationRecommendations(studentId);
  return {
    studentId: result.studentId,
    studentName: result.studentName,
    configVersion: result.configVersion,
    baseline: result.baselineCandidate
      ? {
        bedId: result.baselineCandidate.bedId,
        unitLabel: result.baselineCandidate.unitLabel,
        utilityScore: result.baselineCandidate.scores.utilityScore,
        healthScore: result.baselineCandidate.scores.healthScore,
        affinityScore: result.baselineCandidate.scores.affinityScore,
        capacityScore: result.baselineCandidate.scores.capacityScore,
      }
      : null,
    proposed: result.topCandidate
      ? {
        bedId: result.topCandidate.bedId,
        unitLabel: result.topCandidate.unitLabel,
        utilityScore: result.topCandidate.scores.utilityScore,
        healthScore: result.topCandidate.scores.healthScore,
        affinityScore: result.topCandidate.scores.affinityScore,
        capacityScore: result.topCandidate.scores.capacityScore,
      }
      : null,
  };
}
