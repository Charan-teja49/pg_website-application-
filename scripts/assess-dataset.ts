import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

function loadEnvLocal() {
  try {
    const envPath = path.resolve(process.cwd(), '.env.local');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const [key, ...vals] = trimmed.split('=');
          if (key && vals.length > 0) {
            process.env[key.trim()] = vals.join('=').trim();
          }
        }
      }
    }
  } catch (e) {
    // ignore
  }
}

loadEnvLocal();

const url = process.env.VITE_SUPABASE_URL || 'https://egedgyagfqdamzconjek.supabase.co';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_tZ2MJJd_K2hQahD3tmoGcw_j1beQJTl';

const supabase = createClient(url, anonKey);

async function assessDataset() {
  console.log('=== DATABASE DATASET ASSESSMENT ===');
  
  const { count: studentCount } = await supabase.from('students').select('*', { count: 'exact', head: true });
  const { count: unitCount } = await supabase.from('units').select('*', { count: 'exact', head: true });
  const { count: bedCount } = await supabase.from('beds').select('*', { count: 'exact', head: true });
  const { count: buildingCount } = await supabase.from('buildings').select('*', { count: 'exact', head: true });
  
  const { count: complaintTotal } = await supabase.from('complaints').select('*', { count: 'exact', head: true });
  const { count: complaintWithUnit } = await supabase.from('complaints').select('*', { count: 'exact', head: true }).not('unit_id', 'is', null);
  const { count: complaintNullUnit } = await supabase.from('complaints').select('*', { count: 'exact', head: true }).is('unit_id', null);
  
  const { count: rcrCount } = await supabase.from('room_change_requests').select('*', { count: 'exact', head: true });
  const { count: maintCount } = await supabase.from('maintenance').select('*', { count: 'exact', head: true });
  
  const { count: historyCount } = await supabase.from('student_allocation_history').select('*', { count: 'exact', head: true });
  const { count: recCount } = await supabase.from('smart_allocation_recommendations').select('*', { count: 'exact', head: true });

  const { data: studentsPref } = await supabase.from('students').select('sleep_schedule, study_habit, is_veg, branch, dob');
  
  let completePrefCount = 0;
  let populatedVegCount = 0;
  let populatedBranchCount = 0;

  for (const s of studentsPref ?? []) {
    if (s.is_veg !== null) populatedVegCount++;
    if (s.branch) populatedBranchCount++;
    if (s.is_veg !== null && s.branch && s.sleep_schedule && s.study_habit) {
      completePrefCount++;
    }
  }

  console.log(`Total Buildings: ${buildingCount ?? 0}`);
  console.log(`Total Units: ${unitCount ?? 0}`);
  console.log(`Total Beds: ${bedCount ?? 0}`);
  console.log(`Total Students: ${studentCount ?? 0}`);
  console.log(`Total Complaints: ${complaintTotal ?? 0}`);
  console.log(`  - Complaints with unit_id: ${complaintWithUnit ?? 0}`);
  console.log(`  - Complaints with NULL unit_id: ${complaintNullUnit ?? 0}`);
  console.log(`Total Maintenance Records: ${maintCount ?? 0}`);
  console.log(`Total Room Change Requests: ${rcrCount ?? 0}`);
  console.log(`Total Allocation History Records: ${historyCount ?? 0}`);
  console.log(`Total Smart Recommendation Audit Logs: ${recCount ?? 0}`);
  console.log(`Students with populated Veg preference: ${populatedVegCount}`);
  console.log(`Students with populated Branch: ${populatedBranchCount}`);
  console.log(`Students with 100% complete preference vectors: ${completePrefCount}`);
}

assessDataset().catch(console.error);
