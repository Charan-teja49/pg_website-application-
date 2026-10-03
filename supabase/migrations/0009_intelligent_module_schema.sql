-- PG — Hostel Management
-- Migration 0009: Add-On Schema for Context-Aware Dynamic PG Accommodation Optimization System
--
-- Safe, additive, non-destructive migration.
-- Preserves existing tables, triggers, functions, and RLS policies.

-- ============================================================
-- 1. STUDENT PREFERENCE ATTRIBUTES
-- ============================================================
ALTER TABLE students
  ADD COLUMN IF NOT EXISTS sleep_schedule text DEFAULT 'Flexible',
  ADD COLUMN IF NOT EXISTS study_habit text DEFAULT 'Flexible';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_students_sleep_schedule'
  ) THEN
    ALTER TABLE students ADD CONSTRAINT chk_students_sleep_schedule
      CHECK (sleep_schedule IN ('Early', 'Late', 'Flexible'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_students_study_habit'
  ) THEN
    ALTER TABLE students ADD CONSTRAINT chk_students_study_habit
      CHECK (study_habit IN ('Quiet', 'Group', 'Flexible'));
  END IF;
END $$;

-- ============================================================
-- 2. COMPLAINT ROOM ASSOCIATION
-- ============================================================
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS unit_id bigint REFERENCES units(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_complaints_unit ON complaints(unit_id);
CREATE INDEX IF NOT EXISTS idx_complaints_unit_status ON complaints(unit_id, status);

-- ============================================================
-- 3. ALGORITHM CONFIGURATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS algorithm_configurations (
  id                  bigserial PRIMARY KEY,
  version_label       text UNIQUE NOT NULL,
  is_active           boolean NOT NULL DEFAULT false,
  health_weight       numeric(4,3) NOT NULL DEFAULT 0.350,
  affinity_weight     numeric(4,3) NOT NULL DEFAULT 0.450,
  capacity_weight     numeric(4,3) NOT NULL DEFAULT 0.200,
  decay_lambda        numeric(5,4) NOT NULL DEFAULT 0.0500,
  category_weights    jsonb NOT NULL DEFAULT '{"Electricity": 0.25, "Plumbing": 0.30, "AC": 0.20, "WiFi": 0.10, "Cleaning": 0.15, "Others": 0.10}'::jsonb,
  min_health_threshold numeric(4,3) NOT NULL DEFAULT 0.200,
  created_at          timestamptz NOT NULL DEFAULT now(),
  created_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_algo_weights_non_negative CHECK (
    health_weight >= 0 AND affinity_weight >= 0 AND capacity_weight >= 0
  ),
  CONSTRAINT chk_algo_weights_sum CHECK (
    ABS((health_weight + affinity_weight + capacity_weight) - 1.0) < 0.001
  )
);

CREATE INDEX IF NOT EXISTS idx_algo_config_active ON algorithm_configurations(is_active) WHERE is_active = true;

-- Seed initial configuration (rerun-safe)
INSERT INTO algorithm_configurations (
  version_label,
  is_active,
  health_weight,
  affinity_weight,
  capacity_weight,
  decay_lambda,
  category_weights,
  min_health_threshold
)
VALUES (
  'v1.0-default',
  true,
  0.350,
  0.450,
  0.200,
  0.0500,
  '{"Electricity": 0.25, "Plumbing": 0.30, "AC": 0.20, "WiFi": 0.10, "Cleaning": 0.15, "Others": 0.10}'::jsonb,
  0.200
)
ON CONFLICT (version_label) DO NOTHING;

-- ============================================================
-- 4. SMART ALLOCATION RECOMMENDATIONS (AUDIT LOG)
-- ============================================================
CREATE TABLE IF NOT EXISTS smart_allocation_recommendations (
  id                bigserial PRIMARY KEY,
  student_id        bigint NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  building_id       bigint NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  config_id         bigint NOT NULL REFERENCES algorithm_configurations(id) ON DELETE RESTRICT,
  top_score         numeric(5,2) NOT NULL,
  selected_bed_id   bigint REFERENCES beds(id) ON DELETE SET NULL,
  candidates_json   jsonb NOT NULL,
  explanation_json  jsonb,
  status            text NOT NULL DEFAULT 'Suggested' CHECK (status IN ('Suggested', 'Approved', 'Rejected', 'Overridden')),
  decision_note     text,
  decided_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  decided_at        timestamptz
);

CREATE INDEX IF NOT EXISTS idx_smart_rec_student ON smart_allocation_recommendations(student_id);
CREATE INDEX IF NOT EXISTS idx_smart_rec_building ON smart_allocation_recommendations(building_id);

-- ============================================================
-- 5. STUDENT ALLOCATION HISTORY
-- ============================================================
CREATE TABLE IF NOT EXISTS student_allocation_history (
  id              bigserial PRIMARY KEY,
  student_id      bigint NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  bed_id          bigint REFERENCES beds(id) ON DELETE SET NULL,
  unit_id         bigint REFERENCES units(id) ON DELETE SET NULL,
  building_id     bigint REFERENCES buildings(id) ON DELETE SET NULL,
  allocated_at    timestamptz NOT NULL DEFAULT now(),
  released_at     timestamptz,
  allocation_type text NOT NULL DEFAULT 'Manual' CHECK (allocation_type IN ('Manual', 'Smart_Recommended')),
  recommendation_id bigint REFERENCES smart_allocation_recommendations(id) ON DELETE SET NULL,
  release_reason  text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alloc_hist_student ON student_allocation_history(student_id);
CREATE INDEX IF NOT EXISTS idx_alloc_hist_unit ON student_allocation_history(unit_id);
CREATE INDEX IF NOT EXISTS idx_alloc_hist_dates ON student_allocation_history(allocated_at, released_at);

-- ============================================================
-- 6. HISTORICAL BACKFILL (SAFE & CONSERVATIVE)
-- ============================================================

-- Backfill complaints.unit_id for active students currently occupying a bed
UPDATE complaints c
SET unit_id = b.unit_id
FROM students s
JOIN beds b ON s.bed_id = b.id
WHERE c.student_id = s.id
  AND c.unit_id IS NULL
  AND s.bed_id IS NOT NULL;

-- Backfill initial allocation history entries for current bed occupants
INSERT INTO student_allocation_history (student_id, bed_id, unit_id, building_id, allocated_at, allocation_type)
SELECT
  s.id,
  s.bed_id,
  b.unit_id,
  s.building_id,
  s.created_at,
  'Manual'
FROM students s
JOIN beds b ON s.bed_id = b.id
WHERE s.bed_id IS NOT NULL
  AND s.building_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM student_allocation_history sah WHERE sah.student_id = s.id AND sah.released_at IS NULL
  );

-- ============================================================
-- 7. ENRICHED ROOM STATE VIEW (READ-ONLY SNAPSHOT)
-- ============================================================
CREATE OR REPLACE VIEW vw_enriched_room_state AS
SELECT
  u.id AS unit_id,
  u.building_id,
  u.label AS unit_label,
  u.type AS unit_type,
  u.capacity,
  u.occupied_count,
  u.vacancy_status,
  b.short_name AS building_short_name,
  COALESCE(comp.active_complaint_count, 0) AS active_complaint_count,
  COALESCE(comp.weighted_penalty_sum, 0.0) AS weighted_penalty_sum
FROM units u
JOIN buildings b ON b.id = u.building_id
LEFT JOIN (
  SELECT
    unit_id,
    COUNT(*) AS active_complaint_count,
    SUM(
      CASE category
        WHEN 'Electricity' THEN 0.25
        WHEN 'Plumbing' THEN 0.30
        WHEN 'AC' THEN 0.20
        WHEN 'WiFi' THEN 0.10
        WHEN 'Cleaning' THEN 0.15
        ELSE 0.10
      END * EXP(-0.05 * (EXTRACT(EPOCH FROM (NOW() - created_at))/86400))
    ) AS weighted_penalty_sum
  FROM complaints
  WHERE status IN ('Unsolved', 'In Progress') AND unit_id IS NOT NULL
  GROUP BY unit_id
) comp ON comp.unit_id = u.id;

-- ============================================================
-- 8. ROW-LEVEL SECURITY (RLS) & HELPER FUNCTIONS
-- ============================================================

CREATE OR REPLACE FUNCTION check_is_admin(p_user_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM admins
    WHERE auth_user_id = p_user_id AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION check_is_super_admin(p_user_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM admins
    WHERE auth_user_id = p_user_id AND role = 'super' AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION check_admin_building_access(p_user_id uuid, p_building_id bigint)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM admins
    WHERE auth_user_id = p_user_id
      AND is_active = true
      AND (role = 'super' OR assigned_building_id = p_building_id)
  );
$$;

ALTER TABLE student_allocation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE algorithm_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE smart_allocation_recommendations ENABLE ROW LEVEL SECURITY;

-- student_allocation_history RLS
CREATE POLICY "alloc_hist_admin_all"
  ON student_allocation_history FOR ALL TO authenticated
  USING (check_admin_building_access(auth.uid(), building_id))
  WITH CHECK (check_admin_building_access(auth.uid(), building_id));

CREATE POLICY "alloc_hist_student_read_own"
  ON student_allocation_history FOR SELECT TO authenticated
  USING (
    student_id IN (
      SELECT id FROM students WHERE auth_user_id = auth.uid()
    )
  );

-- algorithm_configurations RLS
CREATE POLICY "algo_config_admin_read"
  ON algorithm_configurations FOR SELECT TO authenticated
  USING (check_is_admin(auth.uid()));

CREATE POLICY "algo_config_super_write"
  ON algorithm_configurations FOR ALL TO authenticated
  USING (check_is_super_admin(auth.uid()))
  WITH CHECK (check_is_super_admin(auth.uid()));

-- smart_allocation_recommendations RLS
CREATE POLICY "smart_rec_admin_all"
  ON smart_allocation_recommendations FOR ALL TO authenticated
  USING (check_admin_building_access(auth.uid(), building_id))
  WITH CHECK (check_admin_building_access(auth.uid(), building_id));
