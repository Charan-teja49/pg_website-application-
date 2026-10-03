import { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Users,
  Building,
  CheckCircle2,
  AlertTriangle,
  Info,
  ArrowRight,
  ShieldCheck,
  Zap,
  RotateCcw,
  Check,
  X,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import BuildingTag from '../../components/BuildingTag';
import { useBuilding } from '../../lib/BuildingContext';
import {
  fetchStudents,
  type StudentRowWithBuilding,
} from '../../data/students';
import { assignBedToStudent, fetchBedsForBuilding } from '../../data/beds';
import {
  getAccommodationRecommendations,
  getActiveAlgorithmConfiguration,
  getExperimentalComparison,
} from '../../data/intelligentModule';
import type {
  AlgorithmConfiguration,
  AllocationCandidate,
  RecommendationOutput,
} from '../../data/intelligence/types';
import { supabase } from '../../lib/supabase';

export default function IntelligentPGModule() {
  const { current, isAllBuildings, loading: buildingLoading } = useBuilding();
  const [students, setStudents] = useState<StudentRowWithBuilding[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  
  const [loading, setLoading] = useState(true);
  const [recommending, setRecommending] = useState(false);
  const [recommendationResult, setRecommendationResult] = useState<RecommendationOutput | null>(null);
  const [activeConfig, setActiveConfig] = useState<AlgorithmConfiguration | null>(null);
  
  const [inspectingCandidate, setInspectingCandidate] = useState<AllocationCandidate | null>(null);
  const [confirmingCandidate, setConfirmingCandidate] = useState<AllocationCandidate | null>(null);
  const [overrideNote, setOverrideNote] = useState('');
  const [showOverrideInput, setShowOverrideInput] = useState(false);
  
  const [showBaselineComparison, setShowBaselineComparison] = useState(false);
  const [baselineData, setBaselineData] = useState<any>(null);
  
  const [auditHistory, setAuditHistory] = useState<any[]>([]);

  const buildingId = isAllBuildings ? null : current?.id ?? null;

  // Load initial student data, active config & audit history
  useEffect(() => {
    if (buildingLoading) return;
    let active = true;
    setLoading(true);

    Promise.all([
      fetchStudents(buildingId),
      getActiveAlgorithmConfiguration(),
      fetchAuditHistory(buildingId),
    ])
      .then(([s, cfg, audit]) => {
        if (!active) return;
        setStudents(s.filter((st) => !st.bed_id)); // Only unassigned students
        setActiveConfig(cfg);
        setAuditHistory(audit);
      })
      .catch((err) => {
        if (active) toast.error(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [buildingLoading, buildingId]);

  const fetchAuditHistory = async (bId: number | null) => {
    try {
      let q = supabase
        .from('smart_allocation_recommendations')
        .select('*, students(name), beds(label, units(label))')
        .order('created_at', { ascending: false })
        .limit(10);
      if (bId !== null) q = q.eq('building_id', bId);
      const { data, error } = await q;
      if (error) return [];
      return data ?? [];
    } catch {
      return [];
    }
  };

  const reloadData = async () => {
    const s = await fetchStudents(buildingId);
    setStudents(s.filter((st) => !st.bed_id));
    const audit = await fetchAuditHistory(buildingId);
    setAuditHistory(audit);
  };

  const selectedStudent = useMemo(() => {
    return students.find((s) => s.id === selectedStudentId) ?? null;
  }, [students, selectedStudentId]);

  const filteredUnassignedStudents = useMemo(() => {
    const term = studentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (!term) return true;
      return (
        s.name.toLowerCase().includes(term) ||
        (s.college_id ?? '').toLowerCase().includes(term) ||
        (s.branch ?? '').toLowerCase().includes(term)
      );
    });
  }, [students, studentSearch]);

  const handleGenerateRecommendations = async () => {
    if (!selectedStudentId) {
      toast.error('Please select an unassigned student first.');
      return;
    }
    setRecommending(true);
    setRecommendationResult(null);
    setBaselineData(null);

    try {
      const result = await getAccommodationRecommendations(selectedStudentId, buildingId);
      setRecommendationResult(result);
      if (showBaselineComparison) {
        const comp = await getExperimentalComparison(selectedStudentId);
        setBaselineData(comp);
      }
      if (!result.topCandidate) {
        toast.warning('No eligible vacant beds found for this student.');
      } else {
        toast.success(`Generated ${result.rankedCandidates.length} candidate recommendations.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setRecommending(false);
    }
  };

  // Approval Workflow with Race Condition Revalidation
  const handleConfirmAllocation = async () => {
    if (!confirmingCandidate || !selectedStudent) return;
    const targetBedId = confirmingCandidate.bedId;

    try {
      // 1. Race condition revalidation: Ensure bed is still vacant in database
      const { data: currentBed, error: lookupErr } = await supabase
        .from('beds')
        .select('id, is_occupied, label')
        .eq('id', targetBedId)
        .single();

      if (lookupErr || !currentBed) {
        toast.error('Could not revalidate bed availability. Bed may have been deleted.');
        setConfirmingCandidate(null);
        return;
      }

      if (currentBed.is_occupied) {
        toast.error(
          'This recommendation is no longer valid. The selected bed was assigned by another warden. Please regenerate recommendations.',
        );
        setConfirmingCandidate(null);
        await handleGenerateRecommendations(); // Refresh state
        return;
      }

      // 2. Call existing assignBedToStudent function (Single Source of Truth)
      await assignBedToStudent(targetBedId, selectedStudent.id);

      // 3. Record decision in audit trail
      const isTopRank =
        recommendationResult?.topCandidate?.bedId === targetBedId;
      const decisionStatus = isTopRank
        ? 'Approved'
        : showOverrideInput
        ? 'Overridden'
        : 'Approved';

      await supabase
        .from('smart_allocation_recommendations')
        .update({
          status: decisionStatus,
          selected_bed_id: targetBedId,
          decision_note: overrideNote || (isTopRank ? 'Approved top recommendation' : 'Selected alternative candidate'),
          decided_at: new Date().toISOString(),
        })
        .eq('student_id', selectedStudent.id)
        .eq('status', 'Suggested');

      toast.success(
        `Successfully allocated ${selectedStudent.name} to ${confirmingCandidate.unitLabel} (${confirmingCandidate.bedLabel})!`,
      );

      // 4. Reset states & refresh list
      setConfirmingCandidate(null);
      setRecommendationResult(null);
      setSelectedStudentId(null);
      setOverrideNote('');
      setShowOverrideInput(false);
      await reloadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  if (buildingLoading || loading) {
    return <div className="text-gray-600">Loading Smart Allocation Engine…</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-xs uppercase tracking-[0.2em] text-[#B85138] font-semibold">
              {isAllBuildings ? 'All Buildings' : current?.short_name ?? '—'}
            </p>
            <span className="px-2 py-0.5 text-[10px] uppercase font-bold tracking-wider bg-amber-100 text-amber-800 rounded-full">
              Advisory Module
            </span>
          </div>
          <h1 className="text-3xl font-bold text-gray-800 flex items-center gap-2 mt-1">
            <Sparkles className="w-7 h-7 text-[#B85138]" />
            Smart Room Allocator
          </h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Context-aware dynamic accommodation optimization combining infrastructure health, occupant synergy, and capacity consolidation.
          </p>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Unassigned Students</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{students.length}</p>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Recent Recommendations</p>
          <p className="text-2xl font-bold text-[#B85138] mt-1">{auditHistory.length}</p>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Active Model Config</p>
          <p className="text-lg font-bold text-gray-800 mt-1 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-green-600" />
            {activeConfig?.version_label ?? 'v1.0-default'}
          </p>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Model Weights (alpha, beta, gamma)</p>
          <p className="text-xs font-semibold text-gray-700 mt-1">
            Health: {((activeConfig?.health_weight ?? 0.35) * 100).toFixed(0)}% · Affinity: {((activeConfig?.affinity_weight ?? 0.45) * 100).toFixed(0)}% · Cap: {((activeConfig?.capacity_weight ?? 0.20) * 100).toFixed(0)}%
          </p>
        </div>
      </div>

      {/* Student Selector Card */}
      <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <Users className="w-5 h-5 text-[#B85138]" />
          Step 1: Select Student for Accommodation Optimization
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-1 space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search unassigned students..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B85138]"
              />
            </div>

            <div className="max-h-56 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
              {filteredUnassignedStudents.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-4">No unassigned students match search.</p>
              ) : (
                filteredUnassignedStudents.map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setSelectedStudentId(st.id)}
                    className={`w-full text-left p-3 text-sm transition-colors flex items-center justify-between ${
                      selectedStudentId === st.id ? 'bg-[#FBE6DD] border-l-4 border-[#B85138]' : 'hover:bg-gray-50'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-gray-800">{st.name}</p>
                      <p className="text-xs text-gray-500">
                        {st.branch ?? 'General'} · {st.college_id ?? 'No Reg ID'}
                      </p>
                    </div>
                    {selectedStudentId === st.id && <Check className="w-4 h-4 text-[#B85138]" />}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="md:col-span-2 border border-gray-200 rounded-lg p-4 bg-gray-50 flex flex-col justify-between">
            {selectedStudent ? (
              <div className="space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="text-xl font-bold text-gray-800">{selectedStudent.name}</h3>
                    <p className="text-sm text-gray-600">
                      {selectedStudent.course ?? 'Course Unspecified'} ({selectedStudent.branch ?? 'Branch Unspecified'})
                    </p>
                  </div>
                  <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-100 text-emerald-800">
                    Unassigned
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white p-3 rounded-lg border border-gray-200">
                  <div>
                    <span className="text-gray-400 block font-medium">Dietary Pref</span>
                    <span className="font-semibold text-gray-700">
                      {selectedStudent.is_veg === true ? 'Vegetarian' : selectedStudent.is_veg === false ? 'Non-Veg' : 'Unspecified'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 block font-medium">Sleep Schedule</span>
                    <span className="font-semibold text-gray-700">{selectedStudent.sleep_schedule ?? 'Flexible'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block font-medium">Study Habit</span>
                    <span className="font-semibold text-gray-700">{selectedStudent.study_habit ?? 'Flexible'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block font-medium">College ID</span>
                    <span className="font-semibold text-gray-700">{selectedStudent.college_id ?? '—'}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showBaselineComparison}
                      onChange={(e) => setShowBaselineComparison(e.target.checked)}
                      className="rounded text-[#B85138] focus:ring-[#B85138]"
                    />
                    Enable Experimental Baseline Mode (FAEB Comparison)
                  </label>

                  <button
                    onClick={handleGenerateRecommendations}
                    disabled={recommending}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[#B85138] text-white rounded-lg font-semibold hover:bg-[#92402C] transition-colors disabled:opacity-50 text-sm shadow-sm"
                  >
                    {recommending ? (
                      <>
                        <Zap className="w-4 h-4 animate-spin" />
                        Calculating Utility Matrix…
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        Generate Recommendations
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-gray-400">
                <Users className="w-12 h-12 mb-2 stroke-1" />
                <p className="text-sm font-medium text-gray-600">Select a student from the list to start recommendations</p>
                <p className="text-xs text-gray-400 mt-1">The optimization engine will evaluate candidate beds in the selected building.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Experimental Baseline Comparison Banner (Developer Mode) */}
      {showBaselineComparison && baselineData && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <Info className="w-4 h-4 text-amber-700" />
            Experimental Baseline Benchmark (FAEB vs Proposed Context-Aware Engine)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-white p-3 rounded-lg border border-amber-200">
              <span className="font-semibold text-gray-500 uppercase tracking-wider block mb-1">Baseline: First Available Eligible Bed (FAEB)</span>
              {baselineData.baseline ? (
                <div>
                  <p className="text-sm font-bold text-gray-800">{baselineData.baseline.unitLabel} — Bed ID #{baselineData.baseline.bedId}</p>
                  <p className="text-gray-600 mt-1">Health: {(baselineData.baseline.healthScore * 100).toFixed(0)}% · Affinity: {(baselineData.baseline.affinityScore * 100).toFixed(0)}% · Utility Score: {baselineData.baseline.utilityScore.toFixed(1)}/100</p>
                </div>
              ) : (
                <p className="text-gray-400">No baseline match available.</p>
              )}
            </div>
            <div className="bg-white p-3 rounded-lg border border-amber-200">
              <span className="font-semibold text-amber-800 uppercase tracking-wider block mb-1">Proposed: Context-Aware Utility Engine</span>
              {baselineData.proposed ? (
                <div>
                  <p className="text-sm font-bold text-[#B85138]">{baselineData.proposed.unitLabel} — Bed ID #{baselineData.proposed.bedId}</p>
                  <p className="text-gray-600 mt-1">Health: {(baselineData.proposed.healthScore * 100).toFixed(0)}% · Affinity: {(baselineData.proposed.affinityScore * 100).toFixed(0)}% · Utility Score: {baselineData.proposed.utilityScore.toFixed(1)}/100</p>
                </div>
              ) : (
                <p className="text-gray-400">No proposed match available.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Recommendations Results List */}
      {recommendationResult && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#B85138]" />
              Optimization Recommendations ({recommendationResult.rankedCandidates.length} Candidates Evaluated)
            </h2>
            <span className="text-xs text-gray-500 font-mono">
              Config: {recommendationResult.configVersion}
            </span>
          </div>

          {recommendationResult.rankedCandidates.length === 0 ? (
            <div className="bg-white p-8 rounded-xl border border-gray-200 text-center text-gray-500 text-sm">
              No eligible vacant beds found for this student in the active building context.
            </div>
          ) : (
            <div className="space-y-4">
              {recommendationResult.rankedCandidates.map((candidate, idx) => {
                const isTop = idx === 0;
                return (
                  <div
                    key={candidate.bedId}
                    className={`bg-white rounded-xl border transition-all p-5 shadow-sm space-y-4 ${
                      isTop ? 'border-2 border-[#B85138] ring-4 ring-[#FBE6DD]/50' : 'border-gray-200'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-gray-100 pb-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-8 h-8 rounded-lg grid place-items-center font-bold text-sm ${
                            isTop ? 'bg-[#B85138] text-white' : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-bold text-gray-800">{candidate.unitLabel}</h3>
                            <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-medium">
                              {candidate.bedLabel}
                            </span>
                            {isTop && (
                              <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-emerald-100 text-emerald-800 rounded">
                                Top Optimization Pick
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">{candidate.explanation.summary}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <span className="text-xs text-gray-400 block font-medium uppercase tracking-wider">Composite Utility Score</span>
                          <span className="text-2xl font-black text-[#B85138]">
                            {candidate.scores.utilityScore.toFixed(1)} <span className="text-xs text-gray-400 font-normal">/ 100</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Component Sub-scores */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-gray-50 p-3 rounded-lg text-xs">
                      <div>
                        <div className="flex justify-between text-gray-600 mb-1 font-medium">
                          <span>Room Health (H_r)</span>
                          <span className="font-bold">{(candidate.scores.healthScore * 100).toFixed(0)}%</span>
                        </div>
                        <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-emerald-500 h-full rounded-full"
                            style={{ width: `${candidate.scores.healthScore * 100}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-gray-400 mt-1 block">
                          {candidate.healthResult.activeComplaintCount} active complaints
                        </span>
                      </div>

                      <div>
                        <div className="flex justify-between text-gray-600 mb-1 font-medium">
                          <span>Occupant Synergy (A_sr)</span>
                          <span className="font-bold">{(candidate.scores.affinityScore * 100).toFixed(0)}%</span>
                        </div>
                        <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-blue-500 h-full rounded-full"
                            style={{ width: `${candidate.scores.affinityScore * 100}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-gray-400 mt-1 block">
                          {candidate.compatibilityResult.occupantCount} current roommates
                        </span>
                      </div>

                      <div>
                        <div className="flex justify-between text-gray-600 mb-1 font-medium">
                          <span>Capacity Factor (F_r)</span>
                          <span className="font-bold">{(candidate.scores.capacityScore * 100).toFixed(0)}%</span>
                        </div>
                        <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-amber-500 h-full rounded-full"
                            style={{ width: `${candidate.scores.capacityScore * 100}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-gray-400 mt-1 block">
                          {candidate.capacityResult.explanationTag}
                        </span>
                      </div>
                    </div>

                    {/* Natural Language Factors */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                      <div className="space-y-1">
                        <span className="font-semibold text-emerald-700 block flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Positive Factors
                        </span>
                        <ul className="list-disc list-inside text-gray-600 space-y-0.5 pl-1">
                          {candidate.explanation.positiveFactors.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                      {candidate.explanation.negativeFactors.length > 0 && (
                        <div className="space-y-1">
                          <span className="font-semibold text-amber-700 block flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" /> Trade-offs / Variance
                          </span>
                          <ul className="list-disc list-inside text-gray-600 space-y-0.5 pl-1">
                            {candidate.explanation.negativeFactors.map((f, i) => (
                              <li key={i}>{f}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      <button
                        onClick={() => setInspectingCandidate(candidate)}
                        className="text-xs font-semibold text-[#B85138] hover:underline flex items-center gap-1"
                      >
                        <Info className="w-3.5 h-3.5" /> View Score Breakdown & Matrix
                      </button>

                      <button
                        onClick={() => {
                          setConfirmingCandidate(candidate);
                          setShowOverrideInput(!isTop);
                        }}
                        className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 ${
                          isTop
                            ? 'bg-[#B85138] text-white hover:bg-[#92402C]'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isTop ? 'Approve Optimal Placement' : 'Override & Select This Bed'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Confirmation & Revalidation Modal */}
      {confirmingCandidate && selectedStudent && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2 text-gray-800">
              <CheckCircle2 className="w-6 h-6 text-[#B85138]" />
              <h3 className="text-xl font-bold">Confirm Accommodation Placement</h3>
            </div>

            <div className="text-xs space-y-2 bg-gray-50 p-3 rounded-lg border border-gray-200">
              <p><span className="font-semibold text-gray-500">Student:</span> {selectedStudent.name} (#{selectedStudent.id})</p>
              <p><span className="font-semibold text-gray-500">Recommended Placement:</span> {confirmingCandidate.unitLabel} — {confirmingCandidate.bedLabel}</p>
              <p><span className="font-semibold text-gray-500">Utility Score:</span> {confirmingCandidate.scores.utilityScore.toFixed(1)} / 100</p>
              <p><span className="font-semibold text-gray-500">Model Version:</span> {activeConfig?.version_label ?? 'v1.0-default'}</p>
            </div>

            {showOverrideInput && (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 block">Override Justification Note (Required for non-top picks):</label>
                <textarea
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="e.g. Admin selected Room 210 due to specific student medical request..."
                  className="w-full text-xs p-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B85138]"
                  rows={2}
                />
              </div>
            )}

            <div className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">
              Note: This action revalidates bed availability in real-time and invokes the core `assignBedToStudent` function.
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmingCandidate(null)}
                className="px-4 py-2 text-xs font-medium bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmAllocation}
                className="px-4 py-2 text-xs font-bold bg-[#B85138] text-white rounded-lg hover:bg-[#92402C]"
              >
                Confirm Placement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Score Breakdown Modal */}
      {inspectingCandidate && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-lg font-bold text-gray-800">
                Score Breakdown — {inspectingCandidate.unitLabel} ({inspectingCandidate.bedLabel})
              </h3>
              <button onClick={() => setInspectingCandidate(null)} className="p-1 hover:bg-gray-100 rounded">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-[#FBE6DD] p-3 rounded-lg border border-[#F2C8B5]">
                <p className="font-bold text-[#B85138]">Formula: U(s,b) = M(s,b) × (alpha·H_r + beta·A_sr + gamma·F_r) × 100</p>
                <p className="text-gray-600 mt-1">
                  Active Weights: alpha={activeConfig?.health_weight ?? 0.35}, beta={activeConfig?.affinity_weight ?? 0.45}, gamma={activeConfig?.capacity_weight ?? 0.20}
                </p>
              </div>

              <div className="space-y-2 border border-gray-200 p-3 rounded-lg">
                <p className="font-bold text-gray-700">Sub-score Vector Matrix:</p>
                <p>• Hard Mask M(s,b): <span className="font-semibold text-emerald-600">PASS (1.0)</span></p>
                <p>• Room Health (H_r): <span className="font-semibold">{inspectingCandidate.scores.healthScore}</span> ({inspectingCandidate.healthResult.healthClassification})</p>
                <p>• Co-Occupant Affinity (A_sr): <span className="font-semibold">{inspectingCandidate.scores.affinityScore}</span> ({inspectingCandidate.compatibilityResult.occupantCount} roommates)</p>
                <p>• Capacity Consolidation (F_r): <span className="font-semibold">{inspectingCandidate.scores.capacityScore}</span></p>
                <p>• Final Utility Score: <span className="font-bold text-[#B85138]">{inspectingCandidate.scores.utilityScore} / 100</span></p>
              </div>

              {inspectingCandidate.compatibilityResult.pairwiseDetails.length > 0 && (
                <div className="space-y-2 border border-gray-200 p-3 rounded-lg">
                  <p className="font-bold text-gray-700">Pairwise Roommate Similarity Matrix:</p>
                  {inspectingCandidate.compatibilityResult.pairwiseDetails.map((pd, i) => (
                    <div key={i} className="bg-gray-50 p-2 rounded border border-gray-100">
                      <p className="font-semibold text-gray-800">{pd.occupantName} — Match Score: {(pd.score * 100).toFixed(0)}%</p>
                      <p className="text-emerald-700 text-[11px]">✓ {pd.matchingAttributes.join(', ') || 'No specific matches'}</p>
                      {pd.differingAttributes.length > 0 && (
                        <p className="text-amber-700 text-[11px]">• {pd.differingAttributes.join(', ')}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-gray-100">
              <button
                onClick={() => setInspectingCandidate(null)}
                className="px-4 py-2 text-xs font-semibold bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audit History Log */}
      <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h2 className="text-lg font-bold text-gray-800">Recent Smart Allocation Audit Trail</h2>
        {auditHistory.length === 0 ? (
          <p className="text-xs text-gray-500 py-4 text-center">No recent recommendation records in this building.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-gray-50 text-gray-500 uppercase tracking-wider font-semibold border-b border-gray-200">
                <tr>
                  <th className="p-3">Student</th>
                  <th className="p-3">Recommended Bed</th>
                  <th className="p-3">Top Score</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Decision Note</th>
                  <th className="p-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {auditHistory.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="p-3 font-semibold text-gray-800">{row.students?.name ?? `#${row.student_id}`}</td>
                    <td className="p-3">{row.beds?.units?.label ? `${row.beds.units.label} (${row.beds.label})` : '—'}</td>
                    <td className="p-3 font-bold text-[#B85138]">{row.top_score?.toFixed(1)}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                          row.status === 'Approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : row.status === 'Overridden'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="p-3 text-gray-500">{row.decision_note ?? '—'}</td>
                    <td className="p-3 text-gray-400">{new Date(row.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
