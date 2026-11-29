import React, { useMemo, useState } from 'react';
import {
  Activity,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { CoachInsight, DiaryEntry, ExecutionSource } from '../data/types';
import { generatePrivacyCoachInsight } from '../firebase/hybridAi';
import { MacroGoals } from './DiaryScreen';
import { SourceBadge } from './SourceBadge';

interface PrivacyCoachScreenProps {
  diaryEntries: DiaryEntry[];
  goals: MacroGoals;
  simulateOffline: boolean;
  insights: CoachInsight[];
  onAddInsight: (insight: CoachInsight) => void;
  onRecordTelemetry: (params: {
    task: 'privacy_coach';
    sourceUsed: ExecutionSource;
    latencyMs: number;
    tokensSavedEstimate: number;
    detail: string;
  }) => void;
}

const QUICK_QUESTIONS = [
  'How should I balance my remaining protein tonight?',
  'Is my current carb-to-fat ratio optimal for steady energy?',
  'Suggest a light evening snack under 200 kcal'
];

export const PrivacyCoachScreen: React.FC<PrivacyCoachScreenProps> = ({
  diaryEntries,
  goals,
  simulateOffline,
  insights,
  onAddInsight,
  onRecordTelemetry
}) => {
  const [question, setQuestion] = useState('');
  const [allowCloudFallback, setAllowCloudFallback] = useState(false);
  const [loading, setLoading] = useState(false);

  const stats = useMemo(() => {
    const kcal = diaryEntries.reduce((s, e) => s + e.calories, 0);
    const protein = Math.round(diaryEntries.reduce((s, e) => s + e.protein, 0));
    const carbs = Math.round(diaryEntries.reduce((s, e) => s + e.carbs, 0));
    const fat = Math.round(diaryEntries.reduce((s, e) => s + e.fat, 0));
    const proteinPct = Math.min(100, Math.round((protein / Math.max(1, goals.protein)) * 100));
    return { kcal, protein, carbs, fat, proteinPct };
  }, [diaryEntries, goals]);

  const handleAnalyze = async (overrideQuestion?: string) => {
    const q = overrideQuestion ?? question;
    setLoading(true);
    const res = await generatePrivacyCoachInsight({
      diaryEntries,
      goalKcal: goals.calories,
      goalProtein: goals.protein,
      userQuestion: q,
      allowCloudFallbackIfNoNano: allowCloudFallback,
      simulateOffline
    });
    onAddInsight(res.data);
    if (overrideQuestion !== undefined) setQuestion('');
    setLoading(false);

    onRecordTelemetry({
      task: 'privacy_coach',
      sourceUsed: res.source,
      latencyMs: res.latencyMs,
      tokensSavedEstimate: res.tokensSavedEstimate,
      detail: res.detail
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Metabolic Snapshot */}
      <section className="edge-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                On-Device Privacy Health Coach
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Biometric and nutrition trends are evaluated locally with{' '}
                <code className="font-mono text-emerald-500">ONLY_ON_DEVICE</code> by default.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
            <Lock className="w-3.5 h-3.5" />
            Strict Edge Privacy
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          {[
            { label: 'Energy Logged', value: `${stats.kcal} kcal`, sub: `of ${goals.calories} kcal` },
            { label: 'Protein Progress', value: `${stats.protein}g`, sub: `${stats.proteinPct}% of target` },
            { label: 'Carbs / Fat', value: `${stats.carbs}g / ${stats.fat}g`, sub: 'Logged macros' },
            { label: 'Entries Analyzed', value: `${diaryEntries.length}`, sub: 'Local context items' }
          ].map((tile) => (
            <div key={tile.label} className="p-3 edge-subcard">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                {tile.label}
              </span>
              <span className="font-display font-bold text-base text-slate-900 dark:text-white block mt-0.5">
                {tile.value}
              </span>
              <span className="text-[11px] text-slate-400">{tile.sub}</span>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask your private nutrition coach anything about today's intake..."
              className="flex-1 px-4 py-3 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => handleAnalyze()}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{loading ? 'Analyzing...' : 'Analyze Privately'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400">Prompts:</span>
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleAnalyze(q)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-500/10 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/70 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={allowCloudFallback}
              onChange={(e) => setAllowCloudFallback(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
            />
            <span>
              Allow Cloud Gemini fallback on devices without local Gemini Nano 4
            </span>
          </label>
        </div>
      </section>

      {/* Coaching Insights Feed */}
      <section className="space-y-3">
        {insights.length === 0 ? (
          <div className="edge-card p-8 text-center space-y-2">
            <Activity className="w-7 h-7 text-emerald-500/70 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No coaching insights generated yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click <strong>Analyze Privately</strong> above to review your daily calorie pace and
              macro balance on-device.
            </p>
          </div>
        ) : (
          insights.map((insight) => (
            <article key={insight.generatedAt} className="edge-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  {insight.headline}
                </h3>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      insight.privacyVerified
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border-indigo-500/30'
                    }`}
                  >
                    {insight.privacyVerified ? (
                      <ShieldCheck className="w-3 h-3" />
                    ) : (
                      <ShieldAlert className="w-3 h-3" />
                    )}
                    {insight.privacyVerified ? 'Zero Off-Device Data' : 'Cloud Fallback Used'}
                  </span>
                  <SourceBadge source={insight.source} latencyMs={insight.latencyMs} compact />
                </div>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {insight.summary}
              </p>

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
                <strong>Recommended Action:</strong> {insight.actionTip}
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
};
