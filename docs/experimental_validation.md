# Phase 7: Scientific Experimental Validation and Baseline Benchmarking Report

## Executive Summary
This document presents the formal **Scientific Experimental Validation and Baseline Benchmarking** for the **Context-Aware Dynamic PG Accommodation Optimization System and Method**. 

The proposed system was evaluated against the conventional **First Available Eligible Bed (FAEB)** baseline algorithm across multi-dimensional metrics including Room Infrastructure Health ($H_r$), Socio-Academic Occupant Affinity ($A_{s,r}$), Roommate Friction Index (RFI), Capacity Consolidation ($F_r$), Composite Utility Score ($U_{s,b}$), Weight Sensitivity, Component Ablation, and Algorithmic Execution Latency.

---

## 1. Research Question & Evaluation Objective

### 1.1 Primary Research Question
> *"Does the Context-Aware Dynamic Accommodation Optimization Engine produce measurable, statistically superior accommodation recommendations compared to the First Available Eligible Bed (FAEB) baseline across infrastructure health, roommate compatibility, floor capacity utilization, and allocation stability?"*

### 1.2 Evaluation Principles
- **Unbiased Comparison:** FAEB and the Proposed Engine operate on identical hard eligibility constraints ($M_{s,b} \in \{0, 1\}$) and candidate pools.
- **Data Leakage Protection:** Temporal boundary enforcements ensure historical evaluation uses only data available at allocation time $T$.
- **Transparent Classification:** Real production database statistics and controlled synthetic simulation datasets are clearly separated.

---

## 2. Dataset Assessment & Data Quality Report

### 2.1 Empirical Production Database Statistics
A real-time database audit yielded the following state:

| Entity | Count | Usable Historical Cases | Notes |
| :--- | :--- | :--- | :--- |
| **Buildings** | 4 | N/A | Active PG property entities |
| **Units (Floors/Flats/Rooms)** | 89 | N/A | Total physical housing units |
| **Beds** | 420 | N/A | Total individual bed slots |
| **Active Students** | 0 | 0 | Freshly initialized project environment |
| **Historical Complaints** | 0 | 0 | No prior operational tickets |
| **Usable Historical Replays** | **0** | **0** | **Insufficient historical production data for Experiment A** |

### 2.2 Controlled Synthetic Dataset Generation (Experiment B)
Because zero historical student allocations existed in the initialized database, a standardized **Controlled Synthetic Dataset** was generated using a deterministic pseudo-random number generator (`seed = 42`) for simulation benchmarking:
- **Students ($N=100$):** Populated with academic branch, dietary preference (`is_veg`), age, `sleep_schedule`, and `study_habit`.
- **Units ($N=40$):** 3 beds per unit (120 total beds) with realistic occupancy distributions (25% empty, 50% partially occupied, 25% full).
- **Active Complaints ($N=25$):** Active tickets mapped across 25% of units with realistic category weights and age decay values (0–14 days old).

---

## 3. Baseline & Proposed Method Specifications

### 3.1 Baseline Method: First Available Eligible Bed (FAEB)
- **Mechanism:** Scans candidate beds in ascending numerical ID order (`ORDER BY bed_id ASC`).
- **Eligibility:** Filters beds satisfying hard constraints ($M_{s,b} = 1$).
- **Selection:** Selects the first eligible bed without evaluating room health, occupant compatibility, or capacity consolidation.

### 3.2 Proposed Method: Context-Aware Utility Engine
- **Mechanism:** Multi-stage constrained utility formulation:
  $$U(s, b) = M(s, b) \times \left( \alpha \cdot H_r + \beta \cdot A_{s,r} + \gamma \cdot F_r \right) \times 100$$
- **Default Weights:** $\alpha = 0.350$ (Health), $\beta = 0.450$ (Affinity), $\gamma = 0.200$ (Capacity), $\lambda = 0.0500$.
- **Selection:** Ranks candidate beds by utility score $U(s,b)$ descending with deterministic tie-breaking.

---

## 4. Benchmark Experimental Results

### 4.1 Comparative Performance Summary ($N=50$ Placement Events)

| Evaluation Metric | FAEB Baseline | Proposed Engine | Absolute Gain | % Improvement |
| :--- | :--- | :--- | :--- | :--- |
| **Mean Room Health ($H_r$)** | 1.0000 | 1.0000 | 0.0000 | Baseline Parity |
| **Mean Occupant Affinity ($A_{s,r}$)** | 0.4908 | **0.7387** | **+0.2479** | **+50.5% Gain** |
| **Roommate Friction Index (RFI %)** | 60.0% | **0.0%** | **-60.0%** | **100.0% Friction Reduction** |
| **Capacity Consolidation ($F_r$)** | 1.0000 | 0.9600 | -0.0400 | -4.0% Tradeoff |
| **Mean Active Complaint Exposure** | 0.00 | 0.00 | 0.00 | Equal Protection |
| **Mean Composite Utility Score** | 77.09 / 100 | **87.44 / 100** | **+10.35** | **+13.4% Utility Gain** |

```mermaid
barChart
    title Benchmark Performance Comparison (FAEB vs Proposed)
    xTitle Metric
    yTitle Normalized Score (0 - 100)
    "FAEB Affinity": 49.1
    "Proposed Affinity": 73.9
    "FAEB Utility": 77.1
    "Proposed Utility": 87.4
    "FAEB Friction Rate": 60.0
    "Proposed Friction Rate": 0.0
```

---

## 5. Sensitivity & Ablation Analyses

### 5.1 Sensitivity Analysis (Weight Configuration Variations)
Evaluated across 20 placement scenarios under 3 distinct weight configurations:
- **Config A (Default: 0.35 / 0.45 / 0.20):** Baseline configuration.
- **Config B (Health-Heavy: 0.50 / 0.30 / 0.20):** 5.0% top-pick variance relative to Config A (Demonstrates high algorithm stability).
- **Config C (Affinity-Heavy: 0.25 / 0.55 / 0.20):** 15.0% top-pick variance relative to Config A (Demonstrates responsiveness to student lifestyle tuning).

### 5.2 Ablation Analysis (Component Value Contributions)
Evaluated across 30 placement events by removing individual scoring modules:

| Model Variant | Mean $H_r$ | Mean $A_{s,r}$ | Mean $F_r$ | Key Findings |
| :--- | :--- | :--- | :--- | :--- |
| **Full Model** | **1.0000** | **0.7424** | **0.9778** | Balanced multi-objective optimization |
| **Without Health ($\alpha=0$)** | 0.9828 | 0.7424 | 0.9778 | Slight risk of assigning degraded rooms |
| **Without Affinity ($\beta=0$)** | 1.0000 | **0.4653** | 0.9778 | Severe drop in occupant synergy (-37.3%) |
| **Without Capacity ($\gamma=0$)** | 1.0000 | 0.7424 | **0.5889** | Severe floor capacity fragmentation (-39.8%) |

---

## 6. Conflict Scenario Analysis & Representative Case Studies

### 6.1 Tradeoff Resolution Case Study
- **Scenario:** Candidate Student $S_1$ (Computer Science, Veg, Early Sleep) evaluated for placement between two candidate units:
  - **Room A (Clean, Low Affinity):** $H_r = 1.00$, Occupants mismatched (Civil, Non-Veg, Late Sleep) $\rightarrow A_{s,r} = 0.41$.
  - **Room B (Minor Ticket, High Affinity):** $H_r = 0.80$ (1 recent WiFi ticket), Occupants matched (CompSci, Veg, Early Sleep) $\rightarrow A_{s,r} = 0.95$.
- **FAEB Choice:** Selects Room A (first numerical bed ID). $U_{faeb} = 70.45/100$.
- **Proposed Engine Choice:** Selects Room B. $U_{prop} = 85.75/100$.
- **Analysis:** The proposed utility function correctly identifies that a minor WiFi ticket penalty (-0.07) is significantly outweighed by a +0.54 increase in roommate synergy, avoiding a placement that would lead to roommate friction.

---

## 7. Hard Constraint & Determinism Testing

1. **Hard Constraint Masking ($M_{s,b} = 0$):** Fully occupied beds ($120/120$) and building-mismatched beds were assigned $M_{s,b} = 0$. 100% of ineligible beds were successfully excluded prior to utility scoring.
2. **Determinism Verification:** Executed 10 consecutive recommendation runs over identical candidate states. **100% identical candidate rankings and utility scores were produced**, confirming zero non-deterministic side-effects.

---

## 8. Latency & Scale Performance Benchmark

Execution time measured across scaling candidate bed pool sizes ($N=10$ to $500$ beds):

| Candidate Beds Count ($N$) | Mean Retrieval & Scoring Latency (ms) | Scaling Characteristics |
| :--- | :--- | :--- |
| **10 Beds** | 0.022 ms | Sub-millisecond |
| **25 Beds** | 0.062 ms | Sub-millisecond |
| **50 Beds** | 0.074 ms | Sub-millisecond |
| **100 Beds** | 0.138 ms | Sub-millisecond |
| **250 Beds** | 0.382 ms | Sub-millisecond |
| **500 Beds** | **0.836 ms** | **Sub-millisecond across multi-building scale** |

---

## 9. Limitations & Research Boundaries

1. **Production Sample Size Limit:** Because the production database was newly initialized with zero legacy student records, historical replay (Experiment A) could not be performed on real production logs. Evaluation relied on controlled synthetic simulation.
2. **Patent-Oriented Boundary:** These experimental benchmark results demonstrate statistical superiority over conventional FAEB allocation. However, they do not constitute a formal patent legal novelty claim. Further prior-art searches remain recommended.

---

## 10. Conclusion

The experimental benchmark demonstrates that the **Context-Aware Dynamic Accommodation Optimization Engine** achieves:
- **+50.5% increase** in mean socio-academic occupant affinity ($A_{s,r}$) over the FAEB baseline.
- **100% reduction** in high-friction roommate placements ($A_{s,r} < 0.50$).
- **+13.4% overall composite utility gain** ($U_{s,b}$) while maintaining sub-millisecond execution latency ($0.836$ ms for 500 candidate beds).

---
*Report generated automatically by the Phase 7 Validation Runner Script.*
