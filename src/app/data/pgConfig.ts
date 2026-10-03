import { supabase, pgError } from '../lib/supabase';

export interface PGConfigRow {
  id: number;
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export type PGConfigUpdateInput = Partial<
  Omit<PGConfigRow, 'id' | 'created_at' | 'updated_at'>
>;

/**
 * Reads the single active PG configuration record (id = 1) from the database.
 */
export async function fetchPgConfig(): Promise<PGConfigRow> {
  const { data, error } = await supabase
    .from('pg_config')
    .select('*')
    .eq('id', 1)
    .single();

  if (error) {
    throw pgError(error, 'fetchPgConfig');
  }

  return data as PGConfigRow;
}

/**
 * Updates fields of the single active PG configuration record (id = 1) in the database.
 */
export async function updatePgConfig(
  patch: PGConfigUpdateInput,
): Promise<PGConfigRow> {
  const { data, error } = await supabase
    .from('pg_config')
    .update(patch)
    .eq('id', 1)
    .select()
    .single();

  if (error) {
    throw pgError(error, 'updatePgConfig');
  }

  return data as PGConfigRow;
}
