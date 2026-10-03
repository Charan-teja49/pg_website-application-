import { supabase, pgError } from '../lib/supabase';
import type { BuildingRow } from '../lib/BuildingContext';

export type { BuildingRow };

/**
 * Re-export single PG property configuration accessor from pgConfig.ts.
 * Source of truth for single-PG property metadata (id = 1).
 */
export { fetchPgConfig, updatePgConfig } from './pgConfig';
export type { PGConfigRow } from './pgConfig';

/**
 * LEGACY COMPATIBILITY FUNCTION:
 * Fetches the multi-building catalogue rows from the legacy `buildings` database table.
 * Preserved to maintain compatibility with BuildingContext, PublicRoomView, RentDetails,
 * and Settings while the multi-building frontend architecture remains active.
 */
export async function fetchBuildings(): Promise<BuildingRow[]> {
  const { data, error } = await supabase
    .from('buildings')
    .select(
      'id, code, name, short_name, yearly_fee, electricity_fee, non_refundable_fee, planned_capacity',
    )
    .order('id');
  if (error) throw pgError(error, 'fetchBuildings');
  return (data ?? []) as BuildingRow[];
}

/**
 * LEGACY FEE FUNCTION:
 * Updates fee fields (`yearly_fee`, `electricity_fee`, `non_refundable_fee`) on a building
 * row in the legacy `buildings` table.
 *
 * NOTE: Cannot be migrated to `pg_config` yet because the `pg_config` table schema
 * (created in Phase 2) does not contain fee columns. Migration of fee structures will be
 * handled in a future schema migration phase.
 */
export async function updateBuildingFees(
  id: number,
  fees: { yearly_fee: number; electricity_fee: number; non_refundable_fee: number },
) {
  const { error } = await supabase.from('buildings').update(fees).eq('id', id);
  if (error) throw pgError(error, 'updateBuildingFees');
}
