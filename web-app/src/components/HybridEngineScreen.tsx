import React, { useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  Download,
  Info,
  Link2,
  LogIn,
  LogOut,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff
} from 'lucide-react';
import {
  DeviceAiCapabilities,
  InferenceModeSetting,
  TelemetryEvent
} from '../data/types';
import { AppUser } from '../firebase/client';
import { SourceBadge } from './SourceBadge';

interface HybridEngineScreenProps {
  user: AppUser;
  capabilities: DeviceAiCapabilities;
  inferenceMode: InferenceModeSetting;
  onChangeMode: (mode: InferenceModeSetting) => void;
  simulateOffline: boolean;
  onToggleOffline: () => void;
  telemetryLog: TelemetryEvent[];
  isCloudSynced: boolean;
  syncRoomCode: string;
  onUpdateSyncRoom: (code: string) => void;
  onLoadDemoDay: () => Promise<void>;
  onWarmupNano: () => Promise<{ ready: boolean; message: string }>;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const HybridEngineScreen: React.FC<HybridEngineScreenProps> = ({
  user,
  capabilities,
  inferenceMode,
  onChangeMode,
  simulateOffline,
  onToggleOffline,
  telemetryLog,
  isCloudSynced,
  syncRoomCode,
  onUpdateSyncRoom,
  onLoadDemoDay,
  onWarmupNano,
  onGoogleSignIn,
  onSignOut
}) => {
  const [roomInput, setRoomInput] = useState(syncRoomCode);
  const [warmingUp, setWarmingUp] = useState(false);
  const [warmupMessage, setWarmupMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const totalTokensSaved = telemetryLog.reduce((sum, e) => sum + e.tokensSavedEstimate, 0);
  const onDeviceCount = telemetryLog.filter((e) => e.sourceUsed !== 'cloud-gemini-flash').length;
  const cloudCount = telemetryLog.filter((e) => e.sourceUsed === 'cloud-gemini-flash').length;

  const handleWarmup = async () => {
    setWarmingUp(true);
    setWarmupMessage(null);
    const res = await onWarmupNano();
    setWarmupMessage(res.message);
    setWarmingUp(false);
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In requires Firebase .env.');
    }
  };

  const handleGenerateCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'KCAL-';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    setRoomInput(code);
    onUpdateSyncRoom(code);
  };

  return (
    <div className="space-y-6">
      {/* Top Diagnostic Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Chrome Gemini Nano 4 Runtime */}
        <section className="edge-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-500" />
              On-Device AI Runtime
            </h2>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                capabilities.chromeNanoStatus === 'available'
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : capabilities.chromeNanoStatus === 'downloadable'
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-slate-500/15 text-slate-400'
              }`}
            >
              Nano 4: {capabilities.chromeNanoStatus}
            </span>
          </div>

          <div className="p-3 edge-subcard text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <div>Browser: {capabilities.userAgentSummary}</div>
            <div>
              Prompt API:{' '}
              <span className="font-mono font-semibold">
                {capabilities.chromePromptApiSupported ? 'Exposed' : 'Not exposed'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleWarmup}
            disabled={warmingUp}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{warmingUp ? 'Initializing Nano 4...' : 'Check / Warm Up Gemini Nano 4'}</span>
          </button>

          {warmupMessage && (
            <p className="p-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              {warmupMessage}
            </p>
          )}

          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
            <span>
              In Google Chrome Desktop, enable{' '}
              <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 rounded">
                chrome://flags/#optimization-guide-on-device-model
              </code>{' '}
              and{' '}
              <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 rounded">
                #prompt-api-for-gemini-nano
              </code>
              .
            </span>
          </div>
        </section>

        {/* Card 2: Firebase AI Logic Inference Strategy */}
        <section className="edge-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-500" />
              Hybrid Inference Router
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              {capabilities.firebaseConfigured ? 'Live Firebase SDK' : 'Edge Sandbox'}
            </span>
          </div>

          <div className="space-y-2">
            {(
              [
                {
                  id: 'PREFER_ON_DEVICE',
                  title: 'Hybrid (PREFER_ON_DEVICE)',
                  desc: 'Runs on Gemini Nano 4 locally; falls back to Cloud Gemini 3.5 Flash-Lite automatically.'
                },
                {
                  id: 'ONLY_ON_DEVICE',
                  title: 'Edge Only (ONLY_ON_DEVICE)',
                  desc: 'Zero cloud calls allowed. Strict offline & privacy execution.'
                },
                {
                  id: 'PREFER_IN_CLOUD',
                  title: 'Cloud First (PREFER_IN_CLOUD)',
                  desc: 'Prioritizes Cloud Gemini 3.5 Flash-Lite when online.'
                }
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeMode(opt.id)}
                className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  inferenceMode === opt.id
                    ? 'bg-emerald-500/12 border-emerald-500 text-slate-900 dark:text-white'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <div className="text-xs font-bold">{opt.title}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between p-3 edge-subcard">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              {simulateOffline ? (
                <WifiOff className="w-4 h-4 text-amber-500" />
              ) : (
                <Wifi className="w-4 h-4 text-emerald-500" />
              )}
              <span>Simulate Offline Mode</span>
            </div>
            <button
              type="button"
              onClick={onToggleOffline}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                simulateOffline
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {simulateOffline ? 'Offline ON' : 'Online'}
            </button>
          </div>
        </section>

        {/* Card 3: Cross-Device Sync & Demo Session */}
        <section className="edge-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-500" />
              Sync, Auth &amp; Demo Data
            </h2>
            <span className="text-[11px] font-semibold text-emerald-500">
              {isCloudSynced ? 'Firestore Live' : 'Local Cache'}
            </span>
          </div>

          <div className="p-3 edge-subcard space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Session</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {user.displayName}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">App Check</span>
              <span className="font-semibold text-emerald-500">
                {capabilities.appCheckConfigured ? 'Active' : 'Debug Ready'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Remote Config</span>
              <span className="font-semibold text-indigo-400">
                {capabilities.remoteConfigLoaded ? 'Synced' : 'Defaults'}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-indigo-500" />
              Cross-Device Sync Room (Web ↔ Android)
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="KCAL-XXXXXX"
                className="flex-1 px-3 py-1.5 rounded-lg text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => onUpdateSyncRoom(roomInput)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
              >
                Pair
              </button>
              <button
                type="button"
                onClick={handleGenerateCode}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                New
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onLoadDemoDay}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Demo Day
            </button>

            {user.isAnonymous ? (
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-emerald-500" />
                Google Sign-In
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignOut}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-rose-500 border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>

          {authError && <p className="text-[11px] text-amber-500">{authError}</p>}
        </section>
      </div>

      {/* Session Telemetry Log Table */}
      <section className="edge-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-500" />
            Live Inference Telemetry Log
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <span className="text-emerald-500">{onDeviceCount} Edge / Local</span>
            <span className="text-indigo-400">{cloudCount} Cloud Fallback</span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-500 font-mono">
              ~{totalTokensSaved} cloud tokens saved
            </span>
          </div>
        </div>

        {telemetryLog.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            No AI calls recorded in this session yet. Try typing a meal in Today&apos;s Diary or
            generating recipes in Smart Fridge.
          </p>
        ) : (
          <div className="space-y-2">
            {telemetryLog.map((ev) => (
              <div
                key={ev.id}
                className="p-3 edge-subcard flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                      {ev.task}
                    </span>
                    <SourceBadge source={ev.sourceUsed} latencyMs={ev.latencyMs} />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{ev.detail}</p>
                </div>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
