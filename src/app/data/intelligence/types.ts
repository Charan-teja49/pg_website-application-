// Intelligence Module — Type Definitions

export type SleepSchedule = 'Early' | 'Late' | 'Flexible';
export type StudyHabit = 'Quiet' | 'Group' | 'Flexible';

export interface StudentProfile {
  id: number;
  auth_user_id: string | null;
  name: string;
  mobile: string;
  building_id: number | null;
  bed_id: number | null;
  branch: string | null;
  course: string | null;
  dob: string | null;
  is_veg: boolean | null;
  sleep_schedule: SleepSchedule | null;
  study_habit: StudyHabit | null;
  notes: string | null;
}

export interface OccupantProfile {
  id: number;
  name: string;
  branch: string | null;
  course: string | null;
  dob: string | null;
  is_veg: boolean | null;
  sleep_schedule: SleepSchedule | null;
  study_habit: StudyHabit | null;
}

export interface ComplaintItem {
  id: number;
  unit_id: number | null;
  category: 'Electricity' | 'Plumbing' | 'AC' | 'WiFi' | 'Cleaning' | 'Others';
  status: 'Unsolved' | 'In Progress' | 'Solved';
  created_at: string;
}

export interface EnrichedRoomState {
  unitId: number;
  unitLabel: string;
  unitType: string;
  buildingId: number;
  capacity: number;
  occupiedCount: number;
  vacancyStatus: 'Available' | 'Partially Occupied' | 'Occupied';
  activeComplaintCount: number;
  weightedPenaltySum: number;
  healthIndex: number;
  healthClassification: 'Excellent' | 'Good' | 'Fair' | 'Degraded';
  existingOccupants: OccupantProfile[];
  fillRatio: number;
}

export interface CandidateBed {
  bedId: number;
  bedLabel: string;
  isOccupied: boolean;
  unit: EnrichedRoomState;
}

export interface RoomHealthResult {
  healthIndex: number; // 0.0 - 1.0
  healthClassification: 'Excellent' | 'Good' | 'Fair' | 'Degraded';
  activeComplaintCount: number;
  weightedPenalty: number;
  contributingCategories: string[];
  oldestComplaintDays: number | null;
}

export interface PairwiseAffinityDetail {
  occupantId: number;
  occupantName: string;
  score: number;
  matchingAttributes: string[];
  differingAttributes: string[];
}

export interface CompatibilityResult {
  affinityScore: number; // 0.0 - 1.0
  occupantCount: number;
  pairwiseDetails: PairwiseAffinityDetail[];
  explanationTags: string[];
}

export interface CapacityResult {
  capacityFactor: number; // 0.0 - 1.0
  fillRatio: number;
  explanationTag: string;
}

export interface HardConstraintResult {
  isEligible: boolean;
  hardMask: number; // 1 or 0
  reasons: string[];
}

export interface AllocationScoreBreakdown {
  healthScore: number;    // Hr (0-1)
  affinityScore: number;  // A_{s,r} (0-1)
  capacityScore: number;  // Fr (0-1)
  rawUtilityScore: number;// (alpha*Hr + beta*A + gamma*Fr)
  utilityScore: number;   // 0.0 - 100.0
}

export interface AllocationExplanation {
  summary: string;
  positiveFactors: string[];
  negativeFactors: string[];
  scoreBreakdown: AllocationScoreBreakdown;
}

export interface AllocationCandidate {
  bedId: number;
  bedLabel: string;
  unitId: number;
  unitLabel: string;
  buildingId: number;
  isEligible: boolean;
  scores: AllocationScoreBreakdown;
  explanation: AllocationExplanation;
  roomState: EnrichedRoomState;
  healthResult: RoomHealthResult;
  compatibilityResult: CompatibilityResult;
  capacityResult: CapacityResult;
}

export interface AlgorithmConfiguration {
  id: number;
  version_label: string;
  is_active: boolean;
  health_weight: number;    // alpha (e.g. 0.350)
  affinity_weight: number;  // beta (e.g. 0.450)
  capacity_weight: number;  // gamma (e.g. 0.200)
  decay_lambda: number;     // lambda (e.g. 0.0500)
  category_weights: Record<string, number>;
  min_health_threshold: number;
}

export interface RecommendationOutput {
  studentId: number;
  studentName: string;
  buildingId: number;
  configVersion: string;
  generatedAt: string;
  topCandidate: AllocationCandidate | null;
  rankedCandidates: AllocationCandidate[];
  baselineCandidate: AllocationCandidate | null; // FAEB baseline result
}

export interface RecommendationAuditRow {
  id: number;
  student_id: number;
  building_id: number;
  config_id: number;
  top_score: number;
  selected_bed_id: number | null;
  candidates_json: unknown;
  explanation_json: unknown;
  status: 'Suggested' | 'Approved' | 'Rejected' | 'Overridden';
  decision_note: string | null;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
}
