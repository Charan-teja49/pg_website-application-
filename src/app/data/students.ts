import { supabase, pgError } from '../lib/supabase';

export type StudentStatus = 'active' | 'inactive';

export interface StudentRow {
  id: number;
  auth_user_id: string | null;
  mobile: string;
  name: string;
  building_id: number | null;
  bed_id: number | null;
  course: string | null;
  college_id: string | null;
  parent_mobile: string | null;
  branch: string | null;
  aadhaar_number: string | null;
  aadhaar_image_url: string | null;
  notes: string | null;
  is_veg?: boolean | null;
  sleep_schedule?: 'Early' | 'Late' | 'Flexible' | null;
  study_habit?: 'Quiet' | 'Group' | 'Flexible' | null;
  status: StudentStatus;
  created_at: string;
  updated_at: string;
}

export interface StudentRowWithBuilding extends StudentRow {
  building_short_name: string | null;
  bed_label: string | null;
  unit_label: string | null;
  unit_type: string | null;
  fee_payment_status: 'Pending' | 'Partially Paid' | 'Fully Paid' | null;
  fee_total_paid: number | null;
  fee_total_payable: number | null;
  fee_balance: number | null;
}

export type StudentInput = Omit<
  StudentRow,
  'id' | 'auth_user_id' | 'created_at' | 'updated_at' | 'aadhaar_image_url' | 'bed_id'
>;

/** Pass `null` or omit argument for PG-wide student list. Pass numeric ID for building filter. */
export async function fetchStudents(
  buildingId?: number | null,
): Promise<StudentRowWithBuilding[]> {
  // beds<->students have two FKs (students.bed_id->beds.id and
  // beds.student_id->students.id). Disambiguate the embed by FK name —
  // we want the forward path students.bed_id (= 'this student's bed').
  let q = supabase
    .from('students')
    .select(
      '*, buildings(short_name), beds!students_bed_id_fkey(label, units(label, type)), fee_structures(payment_status, total_paid, total_payable, balance_amount)',
    )
    .order('id', { ascending: false });
  if (typeof buildingId === 'number') q = q.eq('building_id', buildingId);
  const { data, error } = await q;
  if (error) throw pgError(error, 'fetchStudents');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[]).map((s) => {
    // fee_structures is returned as an array even with a unique FK; take [0]
    const fee = Array.isArray(s.fee_structures)
      ? s.fee_structures[0]
      : s.fee_structures;
    return {
      ...s,
      building_short_name: s.buildings?.short_name ?? null,
      bed_label: s.beds?.label ?? null,
      unit_label: s.beds?.units?.label ?? null,
      unit_type: s.beds?.units?.type ?? null,
      fee_payment_status: fee?.payment_status ?? null,
      fee_total_paid: fee ? Number(fee.total_paid) : null,
      fee_total_payable: fee ? Number(fee.total_payable) : null,
      fee_balance: fee ? Number(fee.balance_amount) : null,
    };
  });
}

export async function getStudent(id: number): Promise<StudentRow | null> {
  const { data, error } = await supabase
    .from('students')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw pgError(error, 'getStudent');
  return (data as StudentRow) ?? null;
}

export async function createStudent(input: StudentInput, bed: number | null): Promise<StudentRow> {
  const { data, error } = await supabase
    .rpc('admit_resident', { p_profile: input, p_bed: bed })
    .single();
  if (error) throw pgError(error, 'createStudent');
  return data as StudentRow;
}

export async function updateStudent(id: number, patch: Partial<StudentRow>) {
  const { error } = await supabase.from('students').update(patch).eq('id', id);
  if (error) throw pgError(error, 'updateStudent');
}

export async function residentDocument(id: number, action: 'upload' | 'remove' | 'view', file?: File) {
  const { data, error } = await supabase.functions.invoke('resident-document?student=' + id + '&action=' + action, {
    body: file ?? {}, headers: file ? { 'Content-Type': file.type } : {},
  });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error || 'Document request failed. Refresh the profile and try again.');
  }
  return (data.url ?? null) as string | null;
}
