# Prior-Art Search Plan & Evaluation Framework

## 1. Objective & Scope
The objective of this prior-art search plan is to establish a rigorous, repeatable methodology for searching global patent databases (USPTO, EPO, WIPO, Google Patents, Espacenet) and non-patent literature (IEEE Xplore, ACM Digital Library, Springer, ScienceDirect) to evaluate the prior art surrounding computerized accommodation allocation and resource optimization systems.

---

## 2. Patent Classification Codes

### 2.1 International Patent Classification (IPC) & Cooperative Patent Classification (CPC)
- **G06Q 10/06:** Resources management; Resource allocation or scheduling.
- **G06Q 50/12:** Computer systems or methods specially adapted for housing or hospitality services.
- **G06Q 10/02:** Reservations, bookings, or ticket issuing systems.
- **G06F 17/18:** Complex mathematical processing; Statistical calculations.

---

## 3. Search Categories & Boolean Query Framework

### Category 1: Automated Hostel / Room Allocation
- **Keywords:** `("hostel allocation" OR "dormitory room assignment" OR "PG accommodation") AND ("automated" OR "algorithm" OR "optimization")`
- **Focus:** Systems assigning students to rooms based on basic rules or availability.

### Category 2: Facility Condition & Maintenance-Aware Allocation
- **Keywords:** `("facility health" OR "maintenance complaint" OR "infrastructure decay" OR "ticket history") AND ("resource allocation" OR "room selection")`
- **Focus:** Systems linking real-time or historical maintenance tickets to resource selection decisions.

### Category 3: Multi-Attribute Occupant Compatibility & Roommate Matching
- **Keywords:** `("roommate compatibility" OR "co-occupant affinity" OR "lifestyle matching") AND ("sleep schedule" OR "study habit" OR "dietary preference") AND ("utility score" OR "similarity index")`
- **Focus:** Systems computing roommate similarity using preference attribute vectors.

### Category 4: Capacity Consolidation & Utilization Optimization
- **Keywords:** `("capacity consolidation" OR "room occupancy optimization" OR "space fragmentation") AND ("constrained optimization")`
- **Focus:** Systems optimizing spatial density or room fill ratios in residential facilities.

### Category 5: Multi-Objective Utility Scalarization in Accommodation
- **Keywords:** `("multi-objective utility" OR "composite utility score") AND ("room health" AND "occupant compatibility" AND "capacity factor")`
- **Focus:** Combined scalarized scoring of physical, social, and operational resource factors.

---

## 4. Prior-Art Technical Comparison Matrix Framework

When prior-art documents or patent applications are identified during search execution, they must be systematically evaluated against the proposed invention using the following 9-feature matrix:

| Feature Identifier | Technical Feature | Prior Art Ref 1 (e.g. US2018/XXX) | Prior Art Ref 2 (e.g. EP3500XXX) | Proposed Invention |
| :--- | :--- | :--- | :--- | :--- |
| **Feature A** | Hard Eligibility Filtering ($M_{s,b} \in \{0, 1\}$) | [TBD] | [TBD] | **Yes** |
| **Feature B** | Room Infrastructure Health ($H_r$) | [TBD] | [TBD] | **Yes** |
| **Feature C** | Exponential Complaint Time Decay ($e^{-\lambda t}$) | [TBD] | [TBD] | **Yes** |
| **Feature D** | Socio-Academic Co-Occupant Affinity ($A_{s,r}$) | [TBD] | [TBD] | **Yes** |
| **Feature E** | Capacity Consolidation Factor ($F_r$) | [TBD] | [TBD] | **Yes** |
| **Feature F** | Multi-Objective Scalarized Utility ($U_{s,b}$) | [TBD] | [TBD] | **Yes** |
| **Feature G** | Feature-Extracted Natural Language Trace | [TBD] | [TBD] | **Yes** |
| **Feature H** | Recommendation Audit Logging (`status`) | [TBD] | [TBD] | **Yes** |
| **Feature I** | Atomic Pre-Allocation Race Revalidation | [TBD] | [TBD] | **Yes** |

---

## 5. Novelty & Non-Obviousness Evaluation Questions

1. Does any single prior-art document disclose a system that evaluates **both** room infrastructure complaint history **and** co-occupant lifestyle compatibility in a single composite allocation score?
2. Does any prior-art document utilize an **exponential time-decay weighting function** over room-associated complaints to adjust room allocation health in real-time?
3. Is it obvious to a person skilled in the art (POSITA) of hostel management software to combine room capacity consolidation metrics ($F_r$) with pairwise occupant affinity ($A_{s,r}$) under a hard-masked constrained framework ($M_{s,b}$)?

---

## 6. Execution Guidelines
- All search results must be recorded with publication date, patent/application number, abstract, and specific independent claims.
- Assumed values or unverified claims must not be entered into the evaluation matrix.
