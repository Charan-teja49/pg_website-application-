# Invention Disclosure Package

## 1. Title of Invention
**Context-Aware Dynamic Accommodation Optimization System and Method for PG/Hostel Room Allocation**

---

## 2. Technical Field
The present disclosure relates generally to computerized accommodation management systems, constrained resource allocation, dynamic facility-state-aware optimization algorithms, and human-in-the-loop decision automation. More specifically, it pertains to a computer-implemented system and method for evaluating candidate residential accommodation units based on multi-dimensional dynamic state variables—including room infrastructure health, occupant compatibility, and floor capacity consolidation—to generate deterministic, explainable allocation recommendations for administrative review and execution.

---

## 3. Background of the Invention
Conventional Paying Guest (PG) and hostel accommodation systems manage core database entities such as buildings, rooms, beds, students, fee collections, complaints, and maintenance tickets. However, in conventional software implementations, room allocation is treated as a static administrative assignment task. When a student requests room placement, administrators or simple software routines typically assign the student to the first available empty bed matching basic criteria (such as gender or building) without evaluating:
1. The real-time physical condition or active maintenance burden of the specific room unit.
2. The lifestyle and socio-academic compatibility between the incoming student and existing co-occupants.
3. The spatial distribution of floor capacity and room utilization efficiency across the facility.

As a result, traditional allocation strategies often yield sub-optimal placements—leading to high rates of roommate conflict, premature room-change requests, unequal wear on degraded infrastructure, and fragmented floor utilization.

---

## 4. Problem Statement
The technical challenge addressed by this invention is the multi-criteria optimization of accommodation allocation in dynamic residential environments. The system must select an optimal candidate bed $b^*$ from a set of available candidate beds $\mathcal{B}$ for a student $s$ while simultaneously evaluating heterogeneous, time-varying state vectors:
- **Binary Eligibility:** Available state, building boundaries, gender/capacity rules.
- **Physical Room Condition:** Active infrastructure complaints, ticket severity, and time-decay weighting.
- **Co-Occupant Compatibility:** Branch, diet, age variance, sleep schedule, and study habit similarity.
- **Capacity Utilization:** Spatial consolidation of partially filled rooms versus opening unassigned empty units.

A major technical difficulty is transforming these non-linear, multi-domain state variables into a unified, deterministic, and explainable score without creating race conditions or exposing private occupant information.

---

## 5. Summary of the Proposed Invention
The disclosed invention provides a computer-implemented system and method that introduces a context-aware, multi-stage optimization pipeline:

```
[ Incoming Student Placement Request ]
                 │
                 ▼
 ┌───────────────────────────────┐
 │ 1. Candidate Bed Retrieval    │
 └───────────────┬───────────────┘
                 │
                 ▼
 ┌───────────────────────────────┐
 │ 2. Hard Constraint Mask M(s,b)│ ──[ M(s,b) = 0 ]──► Excluded
 └───────────────┬───────────────┘
                 │ [ M(s,b) = 1 ]
                 ▼
 ┌───────────────────────────────┐
 │ 3. Enriched Room State        │ (Aggregates complaints, occupants, capacity)
 └───────────────┬───────────────┘
                 │
                 ▼
 ┌───────────────────────────────┐
 │ 4. Parallel Metric Scoring    │
 │    • Room Health Index (H_r)  │
 │    • Occupant Affinity (A_sr) │
 │    • Capacity Factor (F_r)    │
 └───────────────┬───────────────┘
                 │
                 ▼
 ┌───────────────────────────────┐
 │ 5. Multi-Objective Utility    │ U(s,b) = M(s,b) * (αH_r + βA_sr + γF_r) * 100
 └───────────────┬───────────────┘
                 │
                 ▼
 ┌───────────────────────────────┐
 │ 6. Deterministic Ranking &    │
 │    Natural-Language Trace     │
 └───────────────┬───────────────┘
                 │
                 ▼
 ┌───────────────────────────────┐
 │ 7. Admin Advisory Review &    │
 │    Real-Time Revalidation     │
 └───────────────┬───────────────┘
                 │ [ Approved ]
                 ▼
 ┌───────────────────────────────┐
 │ 8. Core Assignment Execution  │ (Invokes assignBedToStudent & Audit Log)
 └───────────────────────────────┘
```

---

## 6. Detailed System Architecture

### 6.1 Architectural Modules
1. **Student State Module:** Maintains student profiles including preference attributes (`sleep_schedule`, `study_habit`, `is_veg`, `branch`, `dob`).
2. **Candidate Bed Retrieval Module:** Fetches building beds and leaf unit nodes from the PostgreSQL relational database.
3. **Hard Constraint Filtering Module ($M(s,b)$):** Filters out occupied beds, mismatched buildings, over-capacity units, and critically degraded rooms ($H_r < 0.20$).
4. **Room State Construction Module:** Aggregates live room occupants, active complaints, and vacancy metrics into `EnrichedRoomState`.
5. **Room Health Computation Module ($H_r$):** Calculates infrastructure condition using category-weighted exponential time decay over active complaints (`unit_id`).
6. **Co-Occupant Affinity Module ($A_{s,r}$):** Computes normalized pairwise similarity across socio-academic preferences.
7. **Capacity Consolidation Module ($F_r$):** Evaluates room fill ratio to optimize physical space utilization.
8. **Multi-Objective Utility Engine ($U(s,b)$):** Applies weighted linear scalarization using configurable parameters ($\alpha, \beta, \gamma$).
9. **Deterministic Ranking Engine:** Sorts candidate beds using strict multi-key sorting (Utility $\rightarrow$ Health $\rightarrow$ Capacity $\rightarrow$ Bed ID).
10. **Explainability Engine:** Extracts positive factors ($\checkmark$) and trade-off variances ($\bullet$) into natural language strings.
11. **Recommendation Audit Module:** Logs recommendation snapshots into `smart_allocation_recommendations`.
12. **Administrative Approval Module:** Provides interactive review, candidate comparison, and override capabilities.
13. **Revalidation & Execution Module:** Rechecks live bed state (`is_occupied === false`) before invoking `assignBedToStudent()`.

---

## 7. Mathematical Model Specifications

### 7.1 Composite Utility Score Formulation
The composite utility $U(s,b)$ of allocating candidate bed $b$ to student $s$ is defined as:
$$U(s,b) = M(s,b) \times \left( \alpha \cdot H_r + \beta \cdot A_{s,r} + \gamma \cdot F_r \right) \times 100$$

Where:
- $M(s,b) \in \{0, 1\}$ is the Hard Constraint Mask.
- $H_r \in [0, 1]$ is the Room Infrastructure Health Index of room $r$.
- $A_{s,r} \in [0, 1]$ is the Co-Occupant Affinity score between student $s$ and current occupants of room $r$.
- $F_r \in [0, 1]$ is the Capacity Consolidation Factor of room $r$.
- $\alpha, \beta, \gamma \ge 0$ are weighting parameters satisfying $\alpha + \beta + \gamma = 1.0$. Default active weights: $\alpha = 0.350, \beta = 0.450, \gamma = 0.200$.

---

## 8. Sub-Metric Computational Mechanisms

### 8.1 Room Health Index ($H_r$)
Calculated over active complaints $C_r$ associated with room unit $r$ (`unit_id = r`):
$$H_r = 1.0 - \min\left(1.0, \sum_{c \in C_r} W_{cat}(c) \cdot e^{-\lambda \cdot \text{age\_days}(c)}\right)$$

- **Category Weights ($W_{cat}$):** Plumbing (0.30), Electricity (0.25), AC (0.20), Cleaning (0.15), WiFi (0.10), Others (0.10).
- **Temporal Decay ($\lambda$):** Half-life decay factor set to $\lambda = 0.0500$ ($e^{-\lambda t} \approx 0.50$ at 14 days).
- **Scope Exclusion:** Historical complaints with `unit_id IS NULL` are explicitly excluded to prevent room misattribution.

### 8.2 Co-Occupant Affinity ($A_{s,r}$)
- **Empty Room Baseline:** If room $r$ has 0 occupants, $A_{s,r} = 0.7500$ (Neutral baseline score).
- **Multi-Occupant Pairwise Aggregation:** For a room with $K$ existing occupants $\{o_1, o_2, \dots, o_K\}$:
  $$A_{s,r} = \frac{1}{K} \sum_{k=1}^{K} S(s, o_k)$$
  Where pairwise similarity $S(s, o_k)$ is computed across 5 weighted sub-attributes:
  - Branch match ($0.25$ weight)
  - Dietary alignment (`is_veg`, $0.25$ weight)
  - Age similarity ($\le 2$ yrs $= 0.20$, $\le 5$ yrs $= 0.10$, $0.20$ weight)
  - Sleep schedule match ($0.15$ weight)
  - Study habit match ($0.15$ weight)

### 8.3 Capacity Consolidation Factor ($F_r$)
$$F_r = \frac{\text{occupied\_count} + 1}{\text{capacity}}$$
Rewards placing students in partially filled rooms over unassigned empty rooms to maximize spatial consolidation.

---

## 9. Administrative Control & Race Condition Protection

### 9.1 Human-in-the-Loop Architecture
The intelligent engine is **strictly advisory**. It does not modify bed pointers (`beds.student_id` or `students.bed_id`) or trigger room assignments automatically. The administrator must explicitly review recommendations and click **Approve Placement**.

### 9.2 Real-Time Revalidation Mechanism
To prevent stale allocations in multi-admin environments:
1. When the administrator clicks **Approve**, the system performs an atomic lookup of candidate bed $b^*$:
   $$\text{SELECT is\_occupied FROM beds WHERE id = } b^*$$
2. If `is_occupied === true` (bed was assigned by another warden between recommendation generation $T_1$ and approval $T_3$), the allocation is aborted.
3. The UI presents a notification: *"This recommendation is no longer valid. Accommodation availability has changed. Please regenerate recommendations."*
4. If valid, the system executes the single-source-of-truth function `assignBedToStudent(b*, s)` and updates the audit log status to `'Approved'` or `'Overridden'`.

---

## 10. Database Schema & RLS Architecture

```
┌──────────────────────────────┐        ┌──────────────────────────────┐
│           units              │        │            beds              │
├──────────────────────────────┤        ├──────────────────────────────┤
│ id (PK)                      │1      *│ id (PK)                      │
│ building_id (FK)             │◄───────┤ unit_id (FK)                 │
│ label, type, capacity        │        │ label, is_occupied           │
│ occupied_count               │        │ student_id (FK)              │
└──────────────┬───────────────┘        └──────────────▲───────────────┘
               │                                       │
               │1                                      │1
               │                                       │
               │*                                      │*
┌──────────────▼───────────────┐        ┌──────────────┴───────────────┐
│          complaints          │        │           students           │
├──────────────────────────────┤        ├──────────────────────────────┤
│ id (PK)                      │        │ id (PK)                      │
│ unit_id (FK, Nullable)       │        │ bed_id (FK, Nullable)        │
│ category, status, created_at │        │ sleep_schedule, study_habit  │
└──────────────────────────────┘        └──────────────────────────────┘
```

- **Row Level Security (RLS):** Isolation by building via `check_admin_building_access()`. Students can view only their own allocation records from `student_allocation_history`. Access to `smart_allocation_recommendations` and `algorithm_configurations` is restricted to authorized admins.

---

## 11. Experimental Validation Summary

### 11.1 Production Database Dataset Assessment
- Real production database audit: 4 Buildings, 89 Units, 420 Beds, 0 Active Students.
- **Usable Historical Production Replays:** **0** (Database newly initialized).

### 11.2 Controlled Synthetic Simulation Benchmark ($N=50$ Placement Events)
Evaluated on a standardized synthetic dataset of 100 students, 40 units (120 beds), and 25 active complaints (`seed = 42`):

| Metric | FAEB Baseline | Proposed Engine | Performance Gain |
| :--- | :--- | :--- | :--- |
| **Mean Occupant Affinity ($A_{s,r}$)** | 0.4908 | **0.7387** | **+50.5% Gain** |
| **Roommate Friction Rate (RFI %)** | 60.0% | **0.0%** | **100.0% Friction Reduction** |
| **Mean Composite Utility Score** | 77.09 / 100 | **87.44 / 100** | **+13.4% Gain** |
| **Algorithm Execution Latency (500 beds)** | N/A | **0.836 ms** | **Sub-millisecond Scale** |

---

## 12. Distinction Between Conventional Features & Proposed Innovation

| Module | Conventional PG Systems | Proposed Technical Invention |
| :--- | :--- | :--- |
| **Student Management** | Basic CRUD, contact info, rent status | Preference attribute vector storage (`sleep_schedule`, `study_habit`) |
| **Bed Assignment** | Manual pick or first vacant bed (FAEB) | Multi-objective utility optimization ($U(s,b)$) |
| **Room Complaints** | Unlinked support tickets | Historical room attribution (`complaints.unit_id`) with exponential time decay ($H_r$) |
| **Room Occupancy** | Simple capacity counting | Spatial capacity consolidation optimization ($F_r$) |
| **Recommendation Review** | None / Manual guesswork | Explainable natural-language factor trace & audit logging |

---

## 13. Limitations & Research Boundaries
1. **Production History Boundary:** Due to database initialization, historical replays could not be executed on real student logs. Benchmark evaluation relies on controlled synthetic simulation.
2. **Algorithmic Similarity Scope:** Preference attributes reflect algorithmic similarity rather than validated psychological compatibility.
3. **Parameter Scope:** Model weights ($\alpha, \beta, \gamma$) are experimentally selected and require domain tuning per facility type.

---

## 14. Potential Claim Concepts (Notional Drafts)

- **Concept 1 (System Claim):** A computer-implemented system for accommodation allocation comprising a relational database storing unit states, occupant attributes, and unit-linked complaints; a hard constraint filter; a multi-metric scoring pipeline computing room health, occupant affinity, and capacity consolidation; and an advisory ranking module.
- **Concept 2 (Method Claim):** A computer-implemented method comprising receiving a student allocation request, filtering candidate beds by binary eligibility, constructing an enriched room state, computing a temporal decay room health score, computing a multi-attribute occupant affinity score, generating a composite utility score, and displaying an explainable candidate ranking.
- **Concept 3 (Revalidation Claim):** The method of Concept 2, further comprising atomically revalidating candidate bed availability immediately prior to executing allocation to prevent stale multi-administrator assignments.

---

## 15. Required Patent Figures
- **Figure 1:** Overall System Architecture Block Diagram.
- **Figure 2:** Candidate Allocation Processing Flowchart.
- **Figure 3:** Hard Constraint Filtering Logic Diagram.
- **Figure 4:** Room Infrastructure Health Index ($H_r$) Time-Decay Curve.
- **Figure 5:** Pairwise Occupant Similarity Matrix Structure.
- **Figure 6:** Multi-Objective Utility Scalarization Pipeline.
- **Figure 7:** Explainable Natural-Language Factor Generation Flow.
- **Figure 8:** Administrative Approval and Race-Condition Revalidation Flow.
- **Figure 9:** Relational Database Entity-Relationship & RLS Isolation Diagram.
- **Figure 10:** Experimental Benchmark Comparison Charts (FAEB vs Proposed).
