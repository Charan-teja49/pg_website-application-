import { supabase, pgError } from '../lib/supabase';
import type { FeePaymentStatus } from './fees';

export type PaymentMode = 'Online' | 'Cash';
export type PaymentMethod =
  | 'PhonePe'
  | 'Google Pay'
  | 'Paytm'
  | 'Bank Transfer'
  | 'Other';

export interface PaymentRow {
  reverses_id?: number | null;
  receipt_payable?: number | null;
  receipt_paid?: number | null;
  id: number;
  student_id: number;
  amount: number;
  payment_mode: PaymentMode;
  payment_method: PaymentMethod | null;
  payment_date: string;
  received_by: string;
  transaction_notes: string | null;
  created_at: string;
}

export interface PaymentRowEnriched extends PaymentRow {
  student_name: string;
  building_short_name: string | null;
  student_fee_status: FeePaymentStatus | null;
  student_balance: number | null;
}

export type PaymentInput = Omit<PaymentRow, 'id' | 'created_at' | 'received_by'>;

/** Pass `null` or omit argument for PG-wide payment list. Pass numeric ID for building filter. */
export async function fetchPaymentsForBuilding(
  buildingId?: number | null,
): Promise<PaymentRowEnriched[]> {
  let q = supabase
    .from('payments')
    .select(
      '*, students!inner(building_id, name, buildings(short_name), fee_structures(payment_status, balance_amount))',
    )
    .order('payment_date', { ascending: false });
  if (typeof buildingId === 'number') q = q.eq('students.building_id', buildingId);
  const { data, error } = await q;
  if (error) throw pgError(error, 'fetchPaymentsForBuilding');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[]).map((p) => {
    const fs = p.students?.fee_structures;
    const fee = Array.isArray(fs) ? fs[0] : fs;
    return {
      ...p,
      student_name: p.students?.name ?? '—',
      building_short_name: p.students?.buildings?.short_name ?? null,
      student_fee_status: (fee?.payment_status as FeePaymentStatus) ?? null,
      student_balance: fee ? Number(fee.balance_amount) : null,
    };
  });
}

export async function fetchStudentPayments(
  studentId: number,
): Promise<PaymentRow[]> {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('student_id', studentId)
    .order('payment_date', { ascending: false });
  if (error) throw pgError(error, 'fetchStudentPayments');
  return (data ?? []) as PaymentRow[];
}
export async function recordPayment(input: PaymentInput, reference: string, reverses?: number): Promise<PaymentRow> {
  const {data: {session}} = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again before recording rent.');
  // Keep only a digest and a random reference across a reload after a lost response.
  const payload = [input.student_id, input.amount, input.payment_mode, input.payment_method,
    input.payment_date, input.transaction_notes, reverses ?? null];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const key = 'pg.pending-payment.' + session.user.id + '.' + hash;
  const submission = sessionStorage.getItem(key) ?? reference;
  sessionStorage.setItem(key, submission);
  const { data, error } = await supabase.rpc('record_rent', {
    p_student: input.student_id, p_ref: submission, p_amount: input.amount, p_mode: input.payment_mode,
    p_method: input.payment_method, p_date: input.payment_date, p_note: input.transaction_notes, p_reverses: reverses ?? null,
  }).single();
  if (error) throw pgError(error, 'Rent receipt');
  sessionStorage.removeItem(key);
  return data as PaymentRow;
}
