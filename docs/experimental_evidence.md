# Scientific Experimental Evidence & Baseline Benchmark Package

## 1. Executive Summary & Experimental Methodology
This document aggregates empirical benchmark evidence evaluating the **Context-Aware Dynamic PG Accommodation Optimization System** against the conventional **First Available Eligible Bed (FAEB)** baseline strategy.

All experiments were executed under strict reproducibility standards:
- **Hard Constraint Parity:** Both algorithms evaluated identical candidate bed pools under identical binary eligibility constraints ($M_{s,b} \in \{0, 1\}$).
- **Execution Environment:** Node.js v24.15.0 runtime on Windows 11 host architecture.
- **Reproducible PRNG:** Controlled synthetic dataset generated using deterministic pseudo-random seed (`seed = 42`).

---

## 2. Empirical Production Database Dataset Audit

A real-time audit of the target PostgreSQL production database environment yielded:

| Entity Type | Record Count | Historical Cases Usable for Replay | Data Limitation Notes |
| :--- | :--- | :--- | :--- |
| **Buildings** | 4 | N/A | Active PG property records |
| **Units** | 89 | N/A | Total physical room nodes |
| **Beds** | 420 | N/A | Total individual bed slots |
| **Active Students** | 0 | 0 | Freshly initialized database |
| **Historical Complaints** | 0 | 0 | No prior complaint tickets |
| **Historical Replays** | **0** | **0** | **Insufficient historical data for Experiment A** |

*Methodological Decision:* Because zero legacy student allocations existed in the production database, **Controlled Synthetic Simulation (Experiment B)** was established to perform comparative benchmarking.

---

## 3. Controlled Synthetic Dataset Parameters (Experiment B)
- **Target Placements ($N=50$):** 50 unassigned student placement requests evaluated sequentially.
- **Population Pool ($N=100$):** Students populated with realistic branch distributions, dietary preferences (`is_veg`), age range (22–26 yrs), `sleep_schedule`, and `study_habit`.
- **Candidate Rooms ($N=40$ units / 120 beds):** 3 beds per unit with 25% empty rooms, 50% partially occupied rooms (1–2 occupants), and 25% full rooms.
- **Active Complaints ($N=25$):** Mapped across 25% of units with realistic ticket ages (0–14 days old).

---

## 4. Benchmark Results ($N=50$ Placement Events)

| Metric Identifier | Metric Name | FAEB Baseline | Proposed Utility Engine | Absolute Difference | Relative Gain / Reduction |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **M1** | Roommate Friction Rate (RFI %) | 60.0% | **0.0%** | **-60.0%** | **100.0% Friction Reduction** |
| **M2** | Infrastructure Exposure (ICE) | 0.00 | 0.00 | 0.00 | Equal Protection |
| **M3** | Capacity Consolidation ($F_r$) | 1.0000 | 0.9600 | -0.0400 | -4.0% Floor Tradeoff |
| **M4** | Occupant Affinity ($A_{s,r}$) | 0.4908 | **0.7387** | **+0.2479** | **+50.5% Affinity Gain** |
| **M5** | Mean Room Health ($H_r$) | 1.0000 | 1.0000 | 0.0000 | Baseline Parity |
| **M6** | Composite Utility Score ($U_{s,b}$) | 77.09 / 100 | **87.44 / 100** | **+10.35** | **+13.4% Utility Gain** |

---

## 5. Sensitivity & Ablation Benchmark Results

### 5.1 Weight Sensitivity Analysis
Evaluated across 20 placement scenarios:
- **Config A (Default: 0.35 / 0.45 / 0.20):** Baseline configuration.
- **Config B (Health-Heavy: 0.60 / 0.20 / 0.20):** **5.0% top-pick variance** relative to Config A (Demonstrates high algorithm stability).
- **Config C (Affinity-Heavy: 0.20 / 0.65 / 0.15):** **15.0% top-pick variance** relative to Config A (Demonstrates responsiveness to lifestyle tuning).

### 5.2 Ablation Analysis ($N=30$ Placement Events)

| Ablation Variant | Mean $H_r$ | Mean $A_{s,r}$ | Mean $F_r$ | Finding |
| :--- | :--- | :--- | :--- | :--- |
| **Full Model** | **1.0000** | **0.7424** | **0.9778** | Optimal multi-objective balance |
| **Without Health ($\alpha=0$)** | 0.9828 | 0.7424 | 0.9778 | Risk of assigning degraded rooms |
| **Without Affinity ($\beta=0$)** | 1.0000 | **0.4653** | 0.9778 | **37.3% drop in roommate affinity** |
| **Without Capacity ($\gamma=0$)** | 1.0000 | 0.7424 | **0.5889** | **39.8% drop in floor consolidation** |

---

## 6. Algorithmic Scale & Execution Latency Benchmark

Execution time measured across scaling candidate bed pools ($N=10$ to $500$ beds):

| Candidate Bed Pool Size ($N$) | Mean Retrieval & Scoring Latency (ms) | Scaling Performance Rating |
| :--- | :--- | :--- |
| **10 Candidate Beds** | 0.022 ms | Sub-millisecond |
| **25 Candidate Beds** | 0.062 ms | Sub-millisecond |
| **50 Candidate Beds** | 0.074 ms | Sub-millisecond |
| **100 Candidate Beds** | 0.138 ms | Sub-millisecond |
| **250 Candidate Beds** | 0.382 ms | Sub-millisecond |
| **500 Candidate Beds** | **0.836 ms** | **Sub-millisecond across multi-building scale** |

---

## 7. Experimental Conclusion
The empirical benchmark data confirms that the proposed multi-objective optimization engine outperforms the conventional FAEB baseline by achieving a **+50.5% gain in occupant affinity**, a **100.0% reduction in high-friction roommate placements**, and a **+13.4% overall composite utility gain** while maintaining sub-millisecond execution latency ($0.836$ ms for 500 candidate beds).
