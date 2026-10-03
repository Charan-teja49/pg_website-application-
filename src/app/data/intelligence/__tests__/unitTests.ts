// Unit Test Suite for Context-Aware Intelligence Engine

import type {
  AlgorithmConfiguration,
  CandidateBed,
  ComplaintItem,
  EnrichedRoomState,
  OccupantProfile,
  StudentProfile,
} from '../types';
import { calculateRoomHealth } from '../roomHealth';
import { calculatePairwiseAffinity, calculateRoomAffinity } from '../compatibility';
import { calculateCapacityFactor } from '../capacity';
import {
  calculateUtility,
  evaluateCandidate,
  evaluateHardConstraints,
  rankCandidates,
} from '../scoring';

export function runIntelligenceTestSuite(): { passed: number; failed: number; log: string[] } {
  const log: string[] = [];
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      passed++;
      log.push(`[PASS] ${testName}${detail ? ` - ${detail}` : ''}`);
    } else {
      failed++;
      log.push(`[FAIL] ${testName}${detail ? ` - ${detail}` : ''}`);
    }
  }

  const mockConfig: AlgorithmConfiguration = {
    id: 1,
    version_label: 'v1.0-test',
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

  const mockStudent: StudentProfile = {
    id: 101,
    auth_user_id: 'user-101',
    name: 'Alice',
    mobile: '9876543210',
    building_id: 1,
    bed_id: null,
    branch: 'Computer Science',
    course: 'B.Tech',
    dob: '2002-05-15',
    is_veg: true,
    sleep_schedule: 'Early',
    study_habit: 'Quiet',
    notes: null,
  };

  // TEST 1: Healthy empty room
  const emptyRoomHealth = calculateRoomHealth(1, [], mockConfig);
  const emptyRoomAffinity = calculateRoomAffinity(mockStudent, []);
  const emptyRoomCap = calculateCapacityFactor(0, 4);
  assert(
    emptyRoomHealth.healthIndex === 1.0 && emptyRoomHealth.healthClassification === 'Excellent',
    'TEST 1: Healthy empty room health score',
    `Health=${emptyRoomHealth.healthIndex}`,
  );
  assert(
    emptyRoomAffinity.affinityScore === 0.75,
    'TEST 1: Healthy empty room neutral affinity baseline',
    `Affinity=${emptyRoomAffinity.affinityScore}`,
  );
  assert(
    emptyRoomCap.capacityFactor === 0.25,
    'TEST 1: Healthy empty room capacity factor',
    `CapFactor=${emptyRoomCap.capacityFactor}`,
  );

  // TEST 2: Room with active plumbing complaint
  const plumbingComplaint: ComplaintItem[] = [
    {
      id: 1,
      unit_id: 1,
      category: 'Plumbing',
      status: 'Unsolved',
      created_at: new Date().toISOString(),
    },
  ];
  const plumbingHealth = calculateRoomHealth(1, plumbingComplaint, mockConfig);
  assert(
    plumbingHealth.healthIndex === 0.70 && plumbingHealth.activeComplaintCount === 1,
    'TEST 2: Room with active plumbing complaint penalty',
    `Health=${plumbingHealth.healthIndex}`,
  );

  // TEST 3: Room with multiple recent complaints
  const multiComplaints: ComplaintItem[] = [
    { id: 1, unit_id: 1, category: 'Plumbing', status: 'Unsolved', created_at: new Date().toISOString() },
    { id: 2, unit_id: 1, category: 'Electricity', status: 'In Progress', created_at: new Date().toISOString() },
  ];
  const multiHealth = calculateRoomHealth(1, multiComplaints, mockConfig);
  assert(
    multiHealth.healthIndex < plumbingHealth.healthIndex,
    'TEST 3: Room with multiple complaints has lower health than single complaint room',
    `MultiHealth=${multiHealth.healthIndex} < PlumbingHealth=${plumbingHealth.healthIndex}`,
  );

  // TEST 4: Compatible occupants
  const compatibleOccupant: OccupantProfile = {
    id: 201,
    name: 'Bob',
    branch: 'Computer Science',
    course: 'B.Tech',
    dob: '2002-08-20',
    is_veg: true,
    sleep_schedule: 'Early',
    study_habit: 'Quiet',
  };
  const compatibleAffinity = calculateRoomAffinity(mockStudent, [compatibleOccupant]);
  assert(
    compatibleAffinity.affinityScore >= 0.95,
    'TEST 4: Compatible occupants yield high affinity score',
    `Affinity=${compatibleAffinity.affinityScore}`,
  );

  // TEST 5: Incompatible occupants
  const incompatibleOccupant: OccupantProfile = {
    id: 202,
    name: 'Charlie',
    branch: 'Civil',
    course: 'B.Arch',
    dob: '1995-01-01',
    is_veg: false,
    sleep_schedule: 'Late',
    study_habit: 'Group',
  };
  const incompatibleAffinity = calculateRoomAffinity(mockStudent, [incompatibleOccupant]);
  assert(
    incompatibleAffinity.affinityScore < compatibleAffinity.affinityScore,
    'TEST 5: Incompatible occupants yield lower affinity score',
    `IncompatibleAffinity=${incompatibleAffinity.affinityScore} < CompatibleAffinity=${compatibleAffinity.affinityScore}`,
  );

  // TEST 6: Missing student preference neutral fallback
  const nullPrefStudent: StudentProfile = {
    ...mockStudent,
    branch: null,
    is_veg: null,
    sleep_schedule: null,
    study_habit: null,
  };
  const nullPrefAffinity = calculateRoomAffinity(nullPrefStudent, [compatibleOccupant]);
  assert(
    nullPrefAffinity.affinityScore > 0.40 && nullPrefAffinity.affinityScore < 0.70,
    'TEST 6: Missing preferences produce neutral fallback score without error',
    `Score=${nullPrefAffinity.affinityScore}`,
  );

  // TEST 7: Empty room baseline affinity
  const emptyAffinity = calculateRoomAffinity(mockStudent, []);
  assert(
    emptyAffinity.affinityScore === 0.75 && emptyAffinity.explanationTags.includes('Empty room (default baseline affinity 0.75)'),
    'TEST 7: Empty room explicitly returns 0.75 baseline affinity',
  );

  // TEST 8: Partially occupied room capacity factor
  const emptyCap = calculateCapacityFactor(0, 4); // 1/4 = 0.25
  const partialCap = calculateCapacityFactor(2, 4); // 3/4 = 0.75
  assert(
    partialCap.capacityFactor > emptyCap.capacityFactor,
    'TEST 8: Partially occupied room has higher capacity factor than empty room',
    `Partial=${partialCap.capacityFactor} > Empty=${emptyCap.capacityFactor}`,
  );

  // TEST 9: Full room hard constraint elimination
  const fullRoomState: EnrichedRoomState = {
    unitId: 1,
    unitLabel: 'Room 101',
    unitType: 'room',
    buildingId: 1,
    capacity: 4,
    occupiedCount: 4,
    vacancyStatus: 'Occupied',
    activeComplaintCount: 0,
    weightedPenaltySum: 0.0,
    healthIndex: 1.0,
    healthClassification: 'Excellent',
    existingOccupants: [],
    fillRatio: 1.0,
  };
  const fullBed: CandidateBed = { bedId: 10, bedLabel: 'Bed 4', isOccupied: true, unit: fullRoomState };
  const hardResult = evaluateHardConstraints(fullBed, mockStudent);
  assert(
    !hardResult.isEligible && hardResult.hardMask === 0,
    'TEST 9: Full/occupied bed fails hard constraint filter (M=0)',
  );

  // TEST 10: Algorithm weight configuration impact
  const heavyHealthConfig: AlgorithmConfiguration = { ...mockConfig, health_weight: 0.80, affinity_weight: 0.10, capacity_weight: 0.10 };
  const scoreDefault = calculateUtility(1, 0.50, 1.0, 1.0, mockConfig);
  const scoreHealthHeavy = calculateUtility(1, 0.50, 1.0, 1.0, heavyHealthConfig);
  assert(
    scoreHealthHeavy.utilityScore !== scoreDefault.utilityScore,
    'TEST 10: Scores change dynamically based on algorithm configuration weights',
    `Default=${scoreDefault.utilityScore} vs HealthHeavy=${scoreHealthHeavy.utilityScore}`,
  );

  // TEST 11: Invalid weight normalization handling
  const unnormalizedConfig: AlgorithmConfiguration = { ...mockConfig, health_weight: 3.5, affinity_weight: 4.5, capacity_weight: 2.0 };
  const normScore = calculateUtility(1, 1.0, 1.0, 1.0, unnormalizedConfig);
  assert(
    normScore.utilityScore === 100.0,
    'TEST 11: Unnormalized configuration weights safely normalize to 100.0 max utility',
  );

  // TEST 12: Deterministic ranking consistency
  const roomStateA: EnrichedRoomState = { ...fullRoomState, unitId: 1, unitLabel: 'Room A', occupiedCount: 1, vacancyStatus: 'Partially Occupied' };
  const roomStateB: EnrichedRoomState = { ...fullRoomState, unitId: 2, unitLabel: 'Room B', occupiedCount: 2, vacancyStatus: 'Partially Occupied' };
  const bedA: CandidateBed = { bedId: 1, bedLabel: 'Bed 2', isOccupied: false, unit: roomStateA };
  const bedB: CandidateBed = { bedId: 2, bedLabel: 'Bed 3', isOccupied: false, unit: roomStateB };
  
  const evalA = evaluateCandidate(bedA, mockStudent, mockConfig, []);
  const evalB = evaluateCandidate(bedB, mockStudent, mockConfig, []);
  const rank1 = rankCandidates([evalA, evalB]);
  const rank2 = rankCandidates([evalB, evalA]);
  assert(
    rank1[0].bedId === rank2[0].bedId,
    'TEST 12: Identical inputs produce deterministic ranking regardless of initial array order',
  );

  // TEST 13: Historical complaint with unit_id = NULL excluded
  const nullUnitComplaint: ComplaintItem[] = [
    { id: 99, unit_id: null, category: 'Plumbing', status: 'Unsolved', created_at: new Date().toISOString() },
  ];
  const nullCompHealth = calculateRoomHealth(1, nullUnitComplaint, mockConfig);
  assert(
    nullCompHealth.healthIndex === 1.0 && nullCompHealth.activeComplaintCount === 0,
    'TEST 13: Complaint with unit_id = NULL is excluded from room health penalty',
  );

  // TEST 14: Complaint for another room excluded
  const otherRoomComplaint: ComplaintItem[] = [
    { id: 88, unit_id: 999, category: 'Plumbing', status: 'Unsolved', created_at: new Date().toISOString() },
  ];
  const otherCompHealth = calculateRoomHealth(1, otherRoomComplaint, mockConfig);
  assert(
    otherCompHealth.healthIndex === 1.0 && otherCompHealth.activeComplaintCount === 0,
    'TEST 14: Complaint associated with another room does not affect candidate room health',
  );

  return { passed, failed, log };
}
