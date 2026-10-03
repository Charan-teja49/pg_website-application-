# System Architecture Specification

## 1. High-Level Architectural Overview
The **Context-Aware Dynamic PG Accommodation Optimization System** is structured as a multi-tier modular architecture designed to integrate seamlessly into existing PG and hostel management platforms:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          PRESENTATION TIER                              │
│  Admin Portal (React 18 + Vite + Tailwind CSS v4 + Lucide Icons)        │
│  • Smart Allocation Assistant (/admin/intelligent-allocator)            │
│  • Candidate Score Breakdown Modal & Comparison Matrix                   │
│  • Experimental Baseline Benchmark Toggle                               │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ HTTP / Supabase JS Client API
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        SERVICE & INTELLIGENCE TIER                      │
│  Data Access Service (intelligentModule.ts)                             │
│  ├── Hard Mask Filter (scoring.ts)                                      │
│  ├── Room Health Module (roomHealth.ts)                                 │
│  ├── Compatibility Engine (compatibility.ts)                            │
│  ├── Capacity Consolidation Engine (capacity.ts)                        │
│  ├── Multi-Objective Utility Engine (scoring.ts)                        │
│  └── Natural-Language Trace Generator (explainability.ts)               │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ SQL Queries / RLS Policies
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                            DATA & STORAGE TIER                          │
│  PostgreSQL + Supabase Relational Database                              │
│  ├── Core Entity Tables (buildings, units, beds, students, complaints)  │
│  ├── Intelligence Audit Tables (algorithm_configurations, audit_logs)   │
│  └── Enriched View (vw_enriched_room_state)                             │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Component Specifications

### 2.1 Service Layer Modules (`src/app/data/intelligence/`)
1. **`types.ts`:** Central TypeScript contract module defining `StudentProfile`, `CandidateBed`, `EnrichedRoomState`, `ComplaintItem`, `ScoreBreakdown`, `AllocationCandidate`, `AlgorithmConfiguration`, and `RecommendationOutput`.
2. **`roomHealth.ts`:** Implements `calculateRoomHealth(unitId, complaints, config)`. Computes weighted penalty sum over active complaints mapped to `unit_id` with exponential time decay ($e^{-\lambda t}$).
3. **`compatibility.ts`:** Implements `calculatePairwiseAffinity(s1, s2)` and `calculateRoomAffinity(student, occupants)`. Computes normalized similarity across branch, dietary alignment, age variance, sleep schedule, and study habit.
4. **`capacity.ts`:** Implements `calculateCapacityFactor(occupiedCount, capacity)`. Returns normalized consolidation factor $F_r = (\text{occupied\_count} + 1) / \text{capacity}$.
5. **`explainability.ts`:** Implements `generateExplanation(candidate, student, config)`. Transforms component sub-scores into positive factor bullet strings and trade-off variance warnings.
6. **`scoring.ts`:** Implements `evaluateHardConstraints()`, `calculateUtility()`, `evaluateCandidate()`, and `rankCandidates()`. Enforces hard mask $M(s,b)$, calculates composite utility score $U(s,b)$, and sorts candidates deterministically.
7. **`intelligentModule.ts`:** Data orchestration service. Queries database, constructs enriched room states, executes scoring pipeline, persists audit logs into `smart_allocation_recommendations`, and provides experimental baseline comparison wrappers.

---

## 3. Entity-Relationship & State Machine Specifications

### 3.1 Recommendation Audit Lifecycle
```mermaid
stateDiagram-v2
    [*] --> Suggested: Engine Generates Recommendations
    Suggested --> Approved: Warden Confirms Top Pick & Revalidation Passes
    Suggested --> Overridden: Warden Selects Alternative Candidate with Note
    Suggested --> Rejected: Warden Dismisses Recommendation
    Approved --> [*]
    Overridden --> [*]
    Rejected --> [*]
```

### 3.2 Relational Schema Definition
- **`units.parent_unit_id`:** Enables hierarchical tree units (Building $\rightarrow$ Floor $\rightarrow$ Flat $\rightarrow$ Room).
- **`beds.student_id` & `students.bed_id`:** Reciprocal foreign keys maintained by the single-source-of-truth allocation routine (`assignBedToStudent`).
- **`complaints.unit_id`:** Nullable foreign key added to attribute infrastructure tickets to specific physical room units.
- **`smart_allocation_recommendations`:** Audit log storing timestamped snapshots of target student, top score, candidate JSON, explanation JSON, active model config ID, selected bed ID, decision status, and warden justification notes.

---

## 4. Multi-Building Isolation & RLS Security Architecture
- All queries pass through PostgreSQL Row Level Security (RLS).
- Helper function `check_admin_building_access(user_id, building_id)` verifies whether a logged-in admin has authority over the target building.
- Super-admins can access all buildings (`building_id IS NULL` scope); building staff are locked to their specific assigned `building_id`.
