"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  ArrowRight,
  RefreshCw,
  Zap,
  CheckCircle2,
  X,
  Gavel,
  Target,
} from "lucide-react";
import CoreEngineStepper from "../../components/CoreEngineStepper";
import { AuctionItem, AuctionStatus } from "@/types/auction";

function AuctionListContent() {
  const [auctions, setAuctions] = useState<AuctionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "live" | "upcoming" | "completed">("all");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchAuctions = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/auctions?limit=1000&_t=${Date.now()}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setAuctions(json.data);
      } else {
        setAuctions([]);
      }
    } catch (err: unknown) {
      setFeedback({ type: "error", text: (err as Error).message || "Failed to load auctions" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuctions();
  }, []);

  const handleDeleteAuction = async (auctionId: string, title?: string) => {
    if (!confirm(`Are you sure you want to delete this auction "${title || auctionId}"? This action cannot be undone.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/auctions/${encodeURIComponent(auctionId)}`, { method: "DELETE" });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback({ type: "success", text: `Auction ${auctionId} deleted successfully.` });
        setAuctions((prev) => prev.filter((a) => a.auctionId !== auctionId && a.id !== auctionId));
      } else {
        setFeedback({ type: "error", text: json.error || "Failed to delete auction." });
      }
    } catch (err: unknown) {
      setFeedback({ type: "error", text: (err as Error).message || "Network error deleting auction." });
    }
  };

  const filteredAuctions = useMemo(() => {
    return auctions.filter((a) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.auctionId.toLowerCase().includes(q) ||
        (a.league && a.league.toLowerCase().includes(q)) ||
        (a.venue && a.venue.toLowerCase().includes(q));

      const matchesStatus = statusFilter === "all" || a.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [auctions, searchQuery, statusFilter]);

  return (
    <div className="max-w-[1240px] mx-auto p-4 sm:p-6 text-white space-y-6">
      {/* Stepper Header */}
      <CoreEngineStepper currentStepKey="match" compact />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 border border-amber-500/30 text-amber-400">
            <Gavel size={24} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Core Engine Auctions</h1>
            <p className="text-xs text-gray-400">
              Manage auctions, configure auction sets/moments, and orchestrate live fan prediction loops.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchAuctions}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white text-xs font-semibold border border-white/10 transition-colors"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
          <Link href="/admin/core-engine/matches/add?eventType=non-match">
            <button className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-bold text-xs hover:from-amber-400 hover:to-orange-400 transition-all shadow-lg shadow-orange-500/20">
              <Plus size={14} />
              <span>Create Auction</span>
            </button>
          </Link>
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? <CheckCircle2 size={16} /> : <X size={16} />}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-gray-400 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#0e1320] border border-white/10 rounded-2xl p-3.5">
        <div className="relative w-full sm:w-80">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by title, league, venue, ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-white text-xs placeholder-gray-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
          {(["all", "live", "upcoming", "completed"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
                statusFilter === s
                  ? "bg-amber-500/20 border border-amber-500/40 text-amber-300"
                  : "bg-white/5 border border-white/5 text-gray-400 hover:text-white"
              }`}
            >
              {s === "live" ? "🔴 Live" : s}
            </button>
          ))}
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-[#0e1320] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
        {loading ? (
          <div className="p-12 text-center text-gray-400 text-xs">Loading auctions...</div>
        ) : filteredAuctions.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Gavel size={32} className="mx-auto text-gray-600" />
            <p className="text-gray-400 text-sm font-medium">No auctions found.</p>
            <Link href="/admin/core-engine/matches/add?eventType=non-match">
              <button className="px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs hover:bg-amber-400 transition-colors">
                Create First Auction
              </button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/5 border-b border-white/10 text-gray-400 uppercase text-[10px] tracking-wider font-semibold">
                <tr>
                  <th className="px-4 py-3.5">Auction Event</th>
                  <th className="px-4 py-3.5">League & Season</th>
                  <th className="px-4 py-3.5">Venue & Date</th>
                  <th className="px-4 py-3.5">Purse Details</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Step Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-gray-300">
                {filteredAuctions.map((a) => (
                  <tr key={a.auctionId || a.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-white text-sm">{a.title}</div>
                      <div className="text-[11px] font-mono text-gray-400">{a.auctionId}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="font-semibold text-amber-300">{a.league}</span>
                      {a.season && <span className="text-gray-400 ml-1">({a.season})</span>}
                    </td>
                    <td className="px-4 py-3.5">
                      <div>{a.venue || "TBD"}</div>
                      <div className="text-gray-400 text-[11px]">{a.startDate || "Date TBD"}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div>{a.pursePerTeam ? `${a.currency || "INR"} ${a.pursePerTeam} Cr/team` : "N/A"}</div>
                      <div className="text-gray-400 text-[11px]">{a.totalPlayers ? `${a.totalPlayers} players` : ""}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          a.status === "live"
                            ? "bg-rose-500/20 text-rose-300 border border-rose-500/30 animate-pulse"
                            : a.status === "upcoming"
                            ? "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                            : a.status === "paused"
                            ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                            : "bg-slate-500/20 text-slate-400 border border-slate-500/30"
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Step 2: Add Moment */}
                        <Link
                          href={`/admin/core-engine/match-moments/add?auctionId=${encodeURIComponent(a.auctionId)}`}
                          title="Add Moment for this Auction"
                        >
                          <button className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-semibold text-[11px] transition-colors">
                            <Zap size={12} />
                            <span>+ Moment</span>
                          </button>
                        </Link>

                        {/* Step 3: Add Engagement */}
                        <Link
                          href={`/admin/core-engine/engagement-setup/add?auctionId=${encodeURIComponent(a.auctionId)}`}
                          title="Add Engagement"
                        >
                          <button className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 text-pink-300 border border-pink-500/30 font-semibold text-[11px] transition-colors">
                            <Target size={12} />
                            <span>+ Engage</span>
                          </button>
                        </Link>

                        {/* Edit */}
                        <Link href={`/admin/core-engine/matches/add?eventType=non-match&editId=${encodeURIComponent(a.auctionId)}`}>
                          <button
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white border border-white/10 transition-colors"
                            title="Edit Auction"
                          >
                            <Edit3 size={13} />
                          </button>
                        </Link>

                        {/* Delete */}
                        <button
                          onClick={() => handleDeleteAuction(a.auctionId, a.title)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 border border-red-500/20 transition-colors"
                          title="Delete Auction"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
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

export default function AuctionListPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Loading auctions...</div>}>
      <AuctionListContent />
    </Suspense>
  );
}
