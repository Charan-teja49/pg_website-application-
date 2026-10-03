// Phase 7: Scientific Experimental Validation & Baseline Benchmarking Script

import {
  calculateCapacityFactor,
} from '../src/app/data/intelligence/capacity';
import {
  calculatePairwiseAffinity,
  calculateRoomAffinity,
} from '../src/app/data/intelligence/compatibility';

import {
  calculateRoomHealth,
} from '../src/app/data/intelligence/roomHealth';
import {
  calculateUtility,
  evaluateCandidate,
  evaluateFAEBBaseline,
  evaluateHardConstraints,
  rankCandidates,
} from '../src/app/data/intelligence/scoring';
import type {
  AlgorithmConfiguration,
  AllocationCandidate,
  CandidateBed,
  ComplaintItem,
  EnrichedRoomState,
  OccupantProfile,
  StudentProfile,
} from '../src/app/data/intelligence/types';

// Seeded PRNG for reproducible synthetic simulation
function createSeededPRNG(seed: number) {
  let s = seed;
  return function () {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const defaultConfig: AlgorithmConfiguration = {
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

// Generate Controlled Synthetic Dataset (100 Students, 40 Rooms / Units, 120 Beds, 25 Complaints)
function generateSyntheticDataset(seed = 42) {
  const prng = createSeededPRNG(seed);
  const branches = ['Computer Science', 'Electrical', 'Mechanical', 'Civil', 'Information Tech'];
  const sleepSchedules: Array<'Early' | 'Late' | 'Flexible'> = ['Early', 'Late', 'Flexible'];
  const studyHabits: Array<'Quiet' | 'Group' | 'Flexible'> = ['Quiet', 'Group', 'Flexible'];
  const complaintCategories: Array<'Electricity' | 'Plumbing' | 'AC' | 'WiFi' | 'Cleaning' | 'Others'> = [
    'Electricity',
    'Plumbing',
    'AC',
    'WiFi',
    'Cleaning',
    'Others',
  ];

  // 1. Generate 100 Students
  const students: StudentProfile[] = [];
  for (let i = 1; i <= 100; i++) {
    const branch = branches[Math.floor(prng() * branches.length)];
    const isVeg = prng() > 0.4;
    const sleep = sleepSchedules[Math.floor(prng() * sleepSchedules.length)];
    const study = studyHabits[Math.floor(prng() * studyHabits.length)];
    const birthYear = 2000 + Math.floor(prng() * 5); // 2000 - 2004 (Ages 22 - 26)

    students.push({
      id: i,
      auth_user_id: `uuid-student-${i}`,
      name: `Synthetic Student ${i}`,
      mobile: `9876543${String(i).padStart(3, '0')}`,
      building_id: 1,
      bed_id: null,
      branch,
      course: 'B.Tech',
      dob: `${birthYear}-06-15`,
      is_veg: isVeg,
      sleep_schedule: sleep,
      study_habit: study,
      notes: null,
    });
  }

  // 2. Generate 40 Room Units (Capacity 3 beds each = 120 beds total)
  const candidateBeds: CandidateBed[] = [];
  const activeComplaints: ComplaintItem[] = [];
  let complaintIdCounter = 1;

  for (let u = 1; u <= 40; u++) {
    const capacity = 3;
    // 25% empty rooms, 50% partially filled rooms (1-2 occupants), 25% full rooms
    let occupiedCount = 0;
    const roll = prng();
    if (roll > 0.75) occupiedCount = 3; // full
    else if (roll > 0.25) occupiedCount = Math.floor(prng() * 2) + 1; // 1 or 2 occupants
    else occupiedCount = 0; // empty

    const existingOccupants: OccupantProfile[] = [];
    for (let o = 1; o <= occupiedCount; o++) {
      const occStudentId = 1000 + u * 10 + o;
      const branch = branches[Math.floor(prng() * branches.length)];
      const isVeg = prng() > 0.4;
      const birthYear = 2000 + Math.floor(prng() * 5);

      existingOccupants.push({
        id: occStudentId,
        name: `Occupant ${u}-${o}`,
        branch,
        course: 'B.Tech',
        dob: `${birthYear}-03-10`,
        is_veg: isVeg,
        sleep_schedule: sleepSchedules[Math.floor(prng() * sleepSchedules.length)],
        study_habit: studyHabits[Math.floor(prng() * studyHabits.length)],
      });
    }

    // Assign active complaints to ~25% of units
    if (prng() < 0.25) {
      const compCount = Math.floor(prng() * 2) + 1; // 1 to 2 complaints
      for (let c = 0; c < compCount; c++) {
        const cat = complaintCategories[Math.floor(prng() * complaintCategories.length)];
        const daysAgo = Math.floor(prng() * 15); // 0 to 14 days old
        const createdAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();

        activeComplaints.push({
          id: complaintIdCounter++,
          unit_id: u,
          category: cat,
          status: 'Unsolved',
          created_at: createdAt,
        });
      }
    }

    const healthRes = calculateRoomHealth(u, activeComplaints, defaultConfig);

    const roomState: EnrichedRoomState = {
      unitId: u,
      unitLabel: `Room ${100 + u}`,
      unitType: 'room',
      buildingId: 1,
      capacity,
      occupiedCount,
      vacancyStatus: occupiedCount === 0 ? 'Available' : occupiedCount < capacity ? 'Partially Occupied' : 'Occupied',
      activeComplaintCount: healthRes.activeComplaintCount,
      weightedPenaltySum: healthRes.weightedPenalty,
      healthIndex: healthRes.healthIndex,
      healthClassification: healthRes.healthClassification,
      existingOccupants,
      fillRatio: capacity > 0 ? occupiedCount / capacity : 0,
    };

    // Create beds for this unit
    for (let b = 1; b <= capacity; b++) {
      const bedId = (u - 1) * capacity + b;
      const isOccupied = b <= occupiedCount;

      candidateBeds.push({
        bedId,
        bedLabel: `Bed ${b}`,
        isOccupied,
        unit: roomState,
      });
    }
  }

  return { students, candidateBeds, activeComplaints };
}

// Execute Benchmark Experiment across Synthetic Dataset
export function runExperimentalBenchmark() {
  const { students, candidateBeds, activeComplaints } = generateSyntheticDataset(42);

  // We evaluate allocation for 50 unassigned target students
  const evalStudents = students.slice(0, 50);

  let faebTotalHealth = 0;
  let faebTotalAffinity = 0;
  let faebTotalCapFactor = 0;
  let faebTotalUtility = 0;
  let faebFrictionCount = 0;
  let faebActiveComplaintExposure = 0;

  let proposedTotalHealth = 0;
  let proposedTotalAffinity = 0;
  let proposedTotalCapFactor = 0;
  let proposedTotalUtility = 0;
  let proposedFrictionCount = 0;
  let proposedActiveComplaintExposure = 0;

  let evaluatedCount = 0;

  for (const student of evalStudents) {
    const evaluated = candidateBeds.map((bed) =>
      evaluateCandidate(bed, student, defaultConfig, activeComplaints),
    );

    const ranked = rankCandidates(evaluated);
    const proposedChoice = ranked.find((c) => c.isEligible) ?? null;
    const faebChoice = evaluateFAEBBaseline(ranked);

    if (proposedChoice && faebChoice) {
      evaluatedCount++;

      // FAEB metrics
      faebTotalHealth += faebChoice.scores.healthScore;
      faebTotalAffinity += faebChoice.scores.affinityScore;
      faebTotalCapFactor += faebChoice.scores.capacityScore;
      faebTotalUtility += faebChoice.scores.utilityScore;
      faebActiveComplaintExposure += faebChoice.healthResult.activeComplaintCount;
      if (faebChoice.scores.affinityScore < 0.50) faebFrictionCount++;

      // Proposed Engine metrics
      proposedTotalHealth += proposedChoice.scores.healthScore;
      proposedTotalAffinity += proposedChoice.scores.affinityScore;
      proposedTotalCapFactor += proposedChoice.scores.capacityScore;
      proposedTotalUtility += proposedChoice.scores.utilityScore;
      proposedActiveComplaintExposure += proposedChoice.healthResult.activeComplaintCount;
      if (proposedChoice.scores.affinityScore < 0.50) proposedFrictionCount++;
    }
  }

  const results = {
    sampleSize: evaluatedCount,
    faeb: {
      meanHealth: Number((faebTotalHealth / evaluatedCount).toFixed(4)),
      meanAffinity: Number((faebTotalAffinity / evaluatedCount).toFixed(4)),
      meanCapacityFactor: Number((faebTotalCapFactor / evaluatedCount).toFixed(4)),
      meanUtilityScore: Number((faebTotalUtility / evaluatedCount).toFixed(2)),
      frictionIndexPct: Number(((faebFrictionCount / evaluatedCount) * 100).toFixed(1)),
      meanComplaintExposure: Number((faebActiveComplaintExposure / evaluatedCount).toFixed(2)),
    },
    proposed: {
      meanHealth: Number((proposedTotalHealth / evaluatedCount).toFixed(4)),
      meanAffinity: Number((proposedTotalAffinity / evaluatedCount).toFixed(4)),
      meanCapacityFactor: Number((proposedTotalCapFactor / evaluatedCount).toFixed(4)),
      meanUtilityScore: Number((proposedTotalUtility / evaluatedCount).toFixed(2)),
      frictionIndexPct: Number(((proposedFrictionCount / evaluatedCount) * 100).toFixed(1)),
      meanComplaintExposure: Number((proposedActiveComplaintExposure / evaluatedCount).toFixed(2)),
    },
  };

  return { dataset: { studentCount: students.length, bedCount: candidateBeds.length, activeComplaintsCount: activeComplaints.length }, results };
}

// Sensitivity Analysis (Config A vs Config B vs Config C)
export function runSensitivityAnalysis() {
  const { students, candidateBeds, activeComplaints } = generateSyntheticDataset(42);
  const sample = students.slice(0, 20);

  const configA = defaultConfig; // Default: 0.35 / 0.45 / 0.20
  const configB: AlgorithmConfiguration = { ...defaultConfig, health_weight: 0.60, affinity_weight: 0.20, capacity_weight: 0.20 };
  const configC: AlgorithmConfiguration = { ...defaultConfig, health_weight: 0.20, affinity_weight: 0.65, capacity_weight: 0.15 };

  let diffAB = 0;
  let diffAC = 0;

  for (const student of sample) {
    const evalA = rankCandidates(candidateBeds.map((b) => evaluateCandidate(b, student, configA, activeComplaints))).find((c) => c.isEligible);
    const evalB = rankCandidates(candidateBeds.map((b) => evaluateCandidate(b, student, configB, activeComplaints))).find((c) => c.isEligible);
    const evalC = rankCandidates(candidateBeds.map((b) => evaluateCandidate(b, student, configC, activeComplaints))).find((c) => c.isEligible);

    if (evalA && evalB && evalA.bedId !== evalB.bedId) diffAB++;
    if (evalA && evalC && evalA.bedId !== evalC.bedId) diffAC++;
  }

  return {
    sampleSize: sample.length,
    configBTopPickVariancePct: (diffAB / sample.length) * 100,
    configCTopPickVariancePct: (diffAC / sample.length) * 100,
  };
}

// Ablation Analysis (Full Model vs No-Health vs No-Affinity vs No-Capacity)
export function runAblationAnalysis() {
  const { students, candidateBeds, activeComplaints } = generateSyntheticDataset(42);
  const sample = students.slice(0, 30);

  const fullConfig = defaultConfig;
  const noHealthConfig: AlgorithmConfiguration = { ...defaultConfig, health_weight: 0.0, affinity_weight: 0.65, capacity_weight: 0.35 };
  const noAffinityConfig: AlgorithmConfiguration = { ...defaultConfig, health_weight: 0.60, affinity_weight: 0.0, capacity_weight: 0.40 };
  const noCapacityConfig: AlgorithmConfiguration = { ...defaultConfig, health_weight: 0.45, affinity_weight: 0.55, capacity_weight: 0.0 };

  let meanFullHealth = 0, meanNoHealthHealth = 0;
  let meanFullAffinity = 0, meanNoAffinityAffinity = 0;
  let meanFullCap = 0, meanNoCapCap = 0;

  for (const student of sample) {
    const fullPick = rankCandidates(candidateBeds.map((b) => evaluateCandidate(b, student, fullConfig, activeComplaints))).find((c) => c.isEligible);
    const noHealthPick = rankCandidates(candidateBeds.map((b) => evaluateCandidate(b, student, noHealthConfig, activeComplaints))).find((c) => c.isEligible);
    const noAffinityPick = rankCandidates(candidateBeds.map((b) => evaluateCandidate(b, student, noAffinityConfig, activeComplaints))).find((c) => c.isEligible);
    const noCapPick = rankCandidates(candidateBeds.map((b) => evaluateCandidate(b, student, noCapacityConfig, activeComplaints))).find((c) => c.isEligible);

    if (fullPick) {
      meanFullHealth += fullPick.scores.healthScore;
      meanFullAffinity += fullPick.scores.affinityScore;
      meanFullCap += fullPick.scores.capacityScore;
    }
    if (noHealthPick) meanNoHealthHealth += noHealthPick.scores.healthScore;
    if (noAffinityPick) meanNoAffinityAffinity += noAffinityPick.scores.affinityScore;
    if (noCapPick) meanNoCapCap += noCapPick.scores.capacityScore;
  }

  const n = sample.length;
  return {
    sampleSize: n,
    healthImpact: { full: (meanFullHealth / n).toFixed(4), withoutHealth: (meanNoHealthHealth / n).toFixed(4) },
    affinityImpact: { full: (meanFullAffinity / n).toFixed(4), withoutAffinity: (meanNoAffinityAffinity / n).toFixed(4) },
    capacityImpact: { full: (meanFullCap / n).toFixed(4), withoutCapacity: (meanNoCapCap / n).toFixed(4) },
  };
}

// Latency & Scale Performance Benchmark
export function runPerformanceBenchmark() {
  const sizes = [10, 25, 50, 100, 250, 500];
  const perfResults: Array<{ size: number; latencyMs: number }> = [];

  const student: StudentProfile = {
    id: 1,
    auth_user_id: 'u1',
    name: 'Bench Student',
    mobile: '9876543210',
    building_id: 1,
    bed_id: null,
    branch: 'Computer Science',
    course: 'B.Tech',
    dob: '2002-01-01',
    is_veg: true,
    sleep_schedule: 'Early',
    study_habit: 'Quiet',
    notes: null,
  };

  const dummyComplaints: ComplaintItem[] = [
    { id: 1, unit_id: 1, category: 'Plumbing', status: 'Unsolved', created_at: new Date().toISOString() },
  ];

  for (const size of sizes) {
    const beds: CandidateBed[] = [];
    for (let i = 1; i <= size; i++) {
      const u = Math.ceil(i / 3);
      beds.push({
        bedId: i,
        bedLabel: `Bed ${i}`,
        isOccupied: false,
        unit: {
          unitId: u,
          unitLabel: `Room ${u}`,
          unitType: 'room',
          buildingId: 1,
          capacity: 3,
          occupiedCount: 1,
          vacancyStatus: 'Partially Occupied',
          activeComplaintCount: u === 1 ? 1 : 0,
          weightedPenaltySum: u === 1 ? 0.3 : 0,
          healthIndex: u === 1 ? 0.7 : 1.0,
          healthClassification: u === 1 ? 'Good' : 'Excellent',
          existingOccupants: [],
          fillRatio: 0.33,
        },
      });
    }

    const t0 = performance.now();
    for (let run = 0; run < 10; run++) {
      const evaled = beds.map((b) => evaluateCandidate(b, student, defaultConfig, dummyComplaints));
      rankCandidates(evaled);
    }
    const t1 = performance.now();
    const meanLatency = (t1 - t0) / 10;
    perfResults.push({ size, latencyMs: Number(meanLatency.toFixed(3)) });
  }

  return perfResults;
}

// Execute and print complete report
export function runAllExperiments() {
  console.log('================================================================');
  console.log('       PHASE 7 EXPERIMENTAL VALIDATION & BENCHMARK SUITE        ');
  console.log('================================================================\n');

  const benchmark = runExperimentalBenchmark();
  console.log('--- EXPERIMENT A & B: CONTROLLED SYNTHETIC BENCHMARK ---');
  console.log(`Evaluated Sample Size: ${benchmark.results.sampleSize} Target Student Placements`);
  console.log('\n[FAEB BASELINE METRICS]');
  console.table(benchmark.results.faeb);
  console.log('\n[PROPOSED CONTEXT-AWARE UTILITY ENGINE METRICS]');
  console.table(benchmark.results.proposed);

  const sensitivity = runSensitivityAnalysis();
  console.log('\n--- EXPERIMENT C: SENSITIVITY ANALYSIS ---');
  console.log(`Config B (Health-Heavy) Top-Pick Variance: ${sensitivity.configBTopPickVariancePct}%`);
  console.log(`Config C (Affinity-Heavy) Top-Pick Variance: ${sensitivity.configCTopPickVariancePct}%`);

  const ablation = runAblationAnalysis();
  console.log('\n--- ABLATION ANALYSIS ---');
  console.log('Health Impact:', ablation.healthImpact);
  console.log('Affinity Impact:', ablation.affinityImpact);
  console.log('Capacity Impact:', ablation.capacityImpact);

  const perf = runPerformanceBenchmark();
  console.log('\n--- LATENCY & SCALE PERFORMANCE ---');
  console.table(perf);

  console.log('\n================================================================');
  console.log('                BENCHMARK EXECUTION COMPLETE                    ');
  console.log('================================================================');
}

runAllExperiments();

