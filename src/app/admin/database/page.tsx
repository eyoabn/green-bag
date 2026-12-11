"use client";

import { useEffect, useState } from "react";
import { 
  Database, 
  Server, 
  HardDrive, 
  ShieldCheck, 
  Activity, 
  RefreshCw, 
  CheckCircle2, 
  Layers, 
  FolderLock, 
  Clock, 
  Terminal, 
  Sparkles,
  ArrowRight,
  FolderOpen
} from "lucide-react";

interface TableStat {
  table: string;
  label: string;
  count: number | null;
  rlsEnabled: boolean;
  status: string;
}

interface StorageBucket {
  id: string;
  name: string;
  isPublic: boolean;
  fileCount: number;
}

interface AuditEvent {
  id: string;
  action: string;
  entity: string;
  entity_id: string;
  created_at: string;
  actor_name?: string;
  actor_email?: string;
  metadata?: any;
}

interface DbHealth {
  status: string;
  latencyMs: number;
  dbSize: string;
  version: string;
  totalTables: number;
  totalRows: number;
  rlsEnforced: string;
}

export default function AdminDatabaseDashboardPage() {
  const [health, setHealth] = useState<DbHealth | null>(null);
  const [tableStats, setTableStats] = useState<TableStat[]>([]);
  const [storageBuckets, setStorageBuckets] = useState<StorageBucket[]>([]);
  const [recentEvents, setRecentEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [checkPassed, setCheckPassed] = useState<string | null>(null);

  const fetchDatabaseStats = async () => {
    setIsRefreshing(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/database", {cache:"no-store"});
      const data = await res.json();
      if (res.ok && data.success) {
        setHealth(data.health);
        setTableStats(data.tableStats || []);
        setStorageBuckets(data.storageBuckets || []);
        setRecentEvents(data.recentEvents || []);
        return data.health as DbHealth;
      } else {
        throw new Error(data.error || "Failed to inspect database state");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Unable to reach database monitor API.");
      setHealth(null); setTableStats([]); setStorageBuckets([]); setRecentEvents([]);
      return null;
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDatabaseStats();
    // Auto-refresh stats every 30 seconds
    const interval = setInterval(fetchDatabaseStats, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleRunHealthCheck = async () => {
    setCheckPassed(null);
    const current = await fetchDatabaseStats();
    if (current) setCheckPassed(`Checked ${current.totalTables} application tables: ${current.status.toLowerCase()}. Row-level security enabled on ${current.rlsEnforced}.`);
  };

  return (
    <div className="flex flex-col max-w-6xl mx-auto space-y-8">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#8C4B31]">
              Database Operations & Behind-the-Scenes Monitor
            </span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 mt-1">
            Database & System Telemetry
          </h1>
          <p className="text-xs text-stone-500 mt-1 max-w-2xl leading-relaxed">
            Real-time diagnostics and transparency into PostgreSQL tables, storage buckets, RLS security policies, and behind-the-scenes mutation events.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            onClick={handleRunHealthCheck}
            disabled={isRefreshing}
            className="px-4 py-2.5 rounded-2xl bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck size={14} className="text-[#E0B382]" />
            <span>Run Integrity Check</span>
          </button>

          <button
            onClick={fetchDatabaseStats}
            disabled={isRefreshing}
            className="p-2.5 rounded-2xl bg-white border border-stone-200 text-stone-700 hover:bg-stone-50 transition-all cursor-pointer shadow-xs"
            title="Refresh Database Stats"
          >
            <RefreshCw size={15} className={isRefreshing ? "animate-spin text-[#1E3B2E]" : ""} />
          </button>
        </div>
      </div>

      {/* Diagnostics Alert */}
      {checkPassed && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-xs font-semibold animate-in fade-in">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <span>{checkPassed}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Top 4 Key Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Database Status</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Activity size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-bold text-stone-900">
              {health?.status || (loading ? "Checking…" : "Unavailable")}
            </span>
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full">
              {health ? `${health.latencyMs} ms` : "—"}
            </span>
          </div>
          <p className="text-[11px] text-stone-500 font-mono truncate">
            {health?.version || "—"}
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Total Stored Records</span>
            <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Database size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-bold text-stone-900">
              {health?.totalRows.toLocaleString() ?? "—"}
            </span>
            <span className="text-[11px] font-bold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-full">
              Live Rows
            </span>
          </div>
          <p className="text-[11px] text-stone-500">
            Across {health?.totalTables ?? "—"} tracked application tables
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Row Level Security</span>
            <span className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <ShieldCheck size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-bold text-stone-900">{health?.rlsEnforced ?? "—"}</span>
            <span className="text-[11px] font-bold text-purple-700 bg-purple-100/70 px-2 py-0.5 rounded-full">
              RLS enabled
            </span>
          </div>
          <p className="text-[11px] text-stone-500">
            Measured on tracked application tables
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Storage Buckets</span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <HardDrive size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-bold text-stone-900">{health ? storageBuckets.length : "—"} Buckets</span>
            <span className="text-[11px] font-bold text-amber-800 bg-amber-100/70 px-2 py-0.5 rounded-full">
              {health?.dbSize || "—"}
            </span>
          </div>
          <p className="text-[11px] text-stone-500">
            Proofs, Dielines, Images, Avatars
          </p>
        </div>
      </div>

      {/* Main Grid: Tables on Left, Storage Buckets on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Column: Tables Inventory (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-stone-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-stone-100 pb-4">
            <div className="flex items-center gap-2">
              <Layers size={18} className="text-[#1E3B2E]" />
              <h2 className="font-serif text-lg font-bold text-stone-900">PostgreSQL Tables Inventory</h2>
            </div>
            <span className="text-[11px] font-bold text-stone-500">
              {tableStats.length} Tables Registered
            </span>
          </div>

          <div className="divide-y divide-stone-100">
            {tableStats.map((item) => (
              <div key={item.table} className="py-3 flex items-center justify-between gap-4 hover:bg-stone-50/80 px-2 rounded-xl transition-colors">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-stone-900">{item.table}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${item.rlsEnabled ? "text-emerald-800 bg-emerald-50" : "text-amber-900 bg-amber-100"}`}>
                      {item.rlsEnabled ? "RLS ACTIVE" : item.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500">{item.label}</p>
                </div>

                <div className="text-right shrink-0">
                  <span className="font-mono font-bold text-sm text-[#8C4B31]">
                    {item.count?.toLocaleString() ?? "—"}
                  </span>
                  <span className="text-[10px] text-stone-400 block uppercase">Records</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Storage Buckets & Integrity Status (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Storage Buckets Card */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-stone-100 pb-3">
              <FolderLock size={18} className="text-[#8C4B31]" />
              <h3 className="font-serif text-base font-bold text-stone-900">
                Storage Buckets Telemetry
              </h3>
            </div>

            <div className="space-y-3">
              {storageBuckets.map((b) => (
                <div key={b.id} className="p-3.5 bg-stone-50 rounded-2xl border border-stone-100 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      b.isPublic ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-800"
                    }`}>
                      {b.isPublic ? <FolderOpen size={15} /> : <FolderLock size={15} />}
                    </div>
                    <div>
                      <span className="font-mono text-xs font-bold text-stone-900 block">{b.id}</span>
                      <span className="text-[10px] text-stone-500">{b.name}</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full block uppercase mb-0.5">
                      {b.isPublic ? (
                        <span className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded">Public CDN</span>
                      ) : (
                        <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">Private RLS</span>
                      )}
                    </span>
                    <span className="font-mono text-xs font-semibold text-stone-600">
                      {b.fileCount} files
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Real-Time Database Security Checklist */}
          <div className="bg-[#1E3B2E] text-white rounded-3xl p-6 shadow-md space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-[#E0B382]" />
              <h3 className="font-serif text-base font-bold text-white">Database coverage</h3>
            </div>
            <p className="text-xs text-emerald-100/90 leading-relaxed">
              {health ? `${tableStats.filter(t=>t.rlsEnabled).length} of ${tableStats.length} tracked tables report row-level security enabled.` : "Awaiting database measurements."}
            </p>
            <div className="pt-2 border-t border-emerald-900/60 space-y-1.5 text-[11px] text-emerald-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={13} className="text-[#E0B382]" />
                <span>{storageBuckets.filter(b=>!b.isPublic).length} private buckets in the latest scan</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={13} className="text-[#E0B382]" />
                <span>Receipt previews use 15-minute signed links</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={13} className="text-[#E0B382]" />
                <span>Payment records are listed separately from orders</span>
              </div>
            </div>
          </div>

        </div>

      </div>

      {/* Bottom: Behind-the-Scenes Recent Events Stream */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-stone-100 pb-4">
          <div className="flex items-center gap-2">
            <Clock size={18} className="text-[#1E3B2E]" />
            <h2 className="font-serif text-lg font-bold text-stone-900">
              Behind-the-Scenes Activity Stream (Live Audit Ledger)
            </h2>
          </div>
          <span className="text-[11px] font-bold text-stone-500">
            Last 15 System Events
          </span>
        </div>

        {recentEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            No database activity recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {recentEvents.map((evt) => (
              <div key={evt.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-start gap-3">
                  <span className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase mt-0.5 ${
                    evt.action.includes("DELETE") 
                      ? "bg-red-100 text-red-800" 
                      : evt.action.includes("UPDATE") || evt.action.includes("APPROVE")
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}>
                    {evt.action}
                  </span>
                  <div>
                    <span className="font-bold text-stone-800 mr-1.5">{evt.entity}</span>
                    <span className="text-stone-500 text-[11px]">
                      by {evt.actor_name || evt.actor_email || "System"}
                    </span>
                    {evt.metadata && (
                      <p className="text-[10px] text-stone-400 font-mono mt-0.5 truncate max-w-md">
                        {typeof evt.metadata === "string" ? evt.metadata : JSON.stringify(evt.metadata)}
                      </p>
                    )}
                  </div>
                </div>

                <span className="text-[11px] text-stone-400 shrink-0 font-mono">
                  {new Date(evt.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
