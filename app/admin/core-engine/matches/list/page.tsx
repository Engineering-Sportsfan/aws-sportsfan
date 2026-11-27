"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
  Target,
  Layers,
} from "lucide-react";
import CoreEngineStepper from "../../components/CoreEngineStepper";

type EventCategoryFilter = "all" | "match" | "non-match";
type EventStatusFilter = "all" | "live" | "upcoming" | "completed";

interface UnifiedEventItem {
  id: string; // match_id or auctionId
  eventType: "match" | "non-match";
  title: string;
  team1?: string;
  team2?: string;
  team1_short?: string;
  team2_short?: string;
  league?: string;
  tournament?: string;
  format?: string;
  categoryText: string; // "Match" or "Event"
  venue?: string;
  city?: string;
  date?: string;
  time?: string;
  status: string; // "live" | "upcoming" | "completed" | "paused"
  stage?: string;
  season?: string | number;
  totalPurse?: number | string;
  pursePerTeam?: number | string;
  currency?: string;
  totalPlayers?: number | string;
  createdAt?: string | number;
}

function MatchListContent() {
  const searchParams = useSearchParams();
  const queryCategory = searchParams.get("category") as EventCategoryFilter | null;

  const [events, setEvents] = useState<UnifiedEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<EventCategoryFilter>(
    queryCategory === "match" || queryCategory === "non-match" ? queryCategory : "all"
  );
  const [statusFilter, setStatusFilter] = useState<EventStatusFilter>("all");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Match completion modal states
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [completeModalMatch, setCompleteModalMatch] = useState<{ id: string; title: string } | null>(null);
  const [sendUserSummary, setSendUserSummary] = useState(true);
  const [sendMatchSummary, setSendMatchSummary] = useState(true);
  const [sendFanOfMatchSummary, setSendFanOfMatchSummary] = useState(true);
  const [modalRecognitionCount, setModalRecognitionCount] = useState<number | null>(null);
  const [loadingRecognitionCount, setLoadingRecognitionCount] = useState<boolean>(false);
  const [matchRecognitions, setMatchRecognitions] = useState<Record<string, number>>({});

  const fetchAllEvents = async () => {
    setLoading(true);
    try {
      const [matchesRes, auctionsRes] = await Promise.all([
        fetch(`/api/matches?coreOnly=true&limit=1000&_t=${Date.now()}`),
        fetch(`/api/auctions?limit=1000&_t=${Date.now()}`),
      ]);

      const [matchesJson, auctionsJson] = await Promise.all([
        matchesRes.json().catch(() => ({ success: false, data: [] })),
        auctionsRes.json().catch(() => ({ success: false, data: [] })),
      ]);

      const matchList: UnifiedEventItem[] =
        matchesJson.success && Array.isArray(matchesJson.data)
          ? matchesJson.data.map((m: Record<string, unknown>) => ({
              id: String(m.match_id || m.id || (m.entityId ? String(m.entityId).replace(/^MATCH#/, "") : "")),
              eventType: "match" as const,
              title: `${String(m.team1 || "")} vs ${String(m.team2 || "")}`.trim() || "Match Fixture",
              team1: String(m.team1 || ""),
              team2: String(m.team2 || ""),
              team1_short: m.team1_short ? String(m.team1_short) : undefined,
              team2_short: m.team2_short ? String(m.team2_short) : undefined,
              tournament: m.tournament ? String(m.tournament) : undefined,
              format: m.format ? String(m.format) : "T20",
              categoryText: "Match",
              venue: m.venue ? String(m.venue) : undefined,
              city: m.city ? String(m.city) : undefined,
              date: m.date ? String(m.date) : undefined,
              time: m.time ? String(m.time) : undefined,
              status: String(m.status || "upcoming").toLowerCase(),
              stage: m.stage ? String(m.stage) : undefined,
              season: m.season ? String(m.season) : undefined,
              createdAt: typeof m.createdAt === "string" || typeof m.createdAt === "number" ? m.createdAt : undefined,
            }))
          : [];

      const auctionList: UnifiedEventItem[] =
        auctionsJson.success && Array.isArray(auctionsJson.data)
          ? auctionsJson.data.map((a: Record<string, unknown>) => ({
              id: String(a.auctionId || a.id || ""),
              eventType: "non-match" as const,
              title: String(a.title || `${a.league || "Event"} ${a.season || ""} Event`).trim(),
              league: a.league ? String(a.league) : undefined,
              tournament: a.league ? String(a.league) : undefined,
              format: a.format ? String(a.format) : "T20",
              categoryText: "Event",
              venue: a.venue ? String(a.venue) : undefined,
              city: a.city ? String(a.city) : undefined,
              date: a.startDate ? String(a.startDate) : a.date ? String(a.date) : undefined,
              time: a.startTime ? String(a.startTime) : a.time ? String(a.time) : undefined,
              status: String(a.status || "upcoming").toLowerCase(),
              stage: a.currentRound ? String(a.currentRound) : a.stage ? String(a.stage) : undefined,
              season: a.season ? String(a.season) : undefined,
              totalPurse: a.totalPurse ? Number(a.totalPurse) : undefined,
              pursePerTeam: a.pursePerTeam ? Number(a.pursePerTeam) : undefined,
              currency: a.currency ? String(a.currency) : "INR",
              totalPlayers: a.totalPlayers ? Number(a.totalPlayers) : undefined,
              createdAt: typeof a.createdAt === "string" || typeof a.createdAt === "number" ? a.createdAt : undefined,
            }))
          : [];

      setEvents([...matchList, ...auctionList]);
    } catch (err: unknown) {
      setFeedback({ type: "error", text: (err as Error).message || "Failed to load events" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllEvents();
  }, []);

  const handleDeleteItem = async (item: UnifiedEventItem) => {
    const isMatch = item.eventType === "match";
    const label = isMatch ? "match" : "non-match event";
    if (
      !confirm(
        `Are you sure you want to delete this ${label} "${item.title || item.id}"? This action cannot be undone.`
      )
    ) {
      return;
    }

    try {
      let res: Response;
      if (isMatch) {
        res = await fetch(`/api/matches/${encodeURIComponent(item.id)}`, { method: "DELETE" });
        if (!res.ok) {
          res = await fetch(`/api/matches?match_id=${encodeURIComponent(item.id)}`, { method: "DELETE" });
        }
      } else {
        res = await fetch(`/api/auctions/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      }

      const json = await res.json().catch(() => ({ success: res.ok }));
      if (res.ok && json.success) {
        setFeedback({ type: "success", text: `${isMatch ? "Match" : "Event"} deleted successfully.` });
        setEvents((prev) => prev.filter((e) => e.id !== item.id));
      } else {
        setFeedback({ type: "error", text: json.error || `Failed to delete ${label}.` });
      }
    } catch (err: unknown) {
      setFeedback({ type: "error", text: (err as Error).message || `Network error deleting ${label}.` });
    }
  };

  const handleOpenCompleteModal = async (matchId: string, matchTitle?: string) => {
    setCompleteModalMatch({ id: matchId, title: matchTitle || matchId });
    setSendUserSummary(true);
    setSendMatchSummary(true);
    setSendFanOfMatchSummary(true);
    setModalRecognitionCount(null);
    setLoadingRecognitionCount(true);

    try {
      const res = await fetch(`/api/visible-recognition?matchId=${encodeURIComponent(matchId)}&_t=${Date.now()}`);
      const json = await res.json();
      const count = typeof json.count === "number" ? json.count : Array.isArray(json.data) ? json.data.length : 0;
      setModalRecognitionCount(count);
      setMatchRecognitions((prev) => ({ ...prev, [matchId]: count }));
    } catch (err) {
      console.warn("Failed to fetch recognition count:", err);
      setModalRecognitionCount(0);
    } finally {
      setLoadingRecognitionCount(false);
    }
  };

  const handleConfirmCompleteMatch = async () => {
    if (!completeModalMatch) return;
    const matchId = completeModalMatch.id;
    setCompletingId(matchId);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "completed",
          sendUserSummary,
          sendMatchSummary,
          sendFanOfMatchSummary,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setEvents((prev) =>
          prev.map((e) => (e.id === matchId ? { ...e, status: "completed" } : e))
        );
        const parts: string[] = [];
        if (sendUserSummary) {
          const sentCount = Number(json.playerSummariesGenerated || 0);
          parts.push(`${sentCount} User Summaries`);
        }
        if (sendMatchSummary) parts.push("Match Summary");
        if (sendFanOfMatchSummary) parts.push("Fan of the Match");

        const recCount = json.recognitionsCount ?? modalRecognitionCount;
        const recText = typeof recCount === "number" && recCount > 0 ? ` (${recCount} Recognitions)` : "";

        setFeedback({
          type: "success",
          text: `Match marked completed${recText}. Dispatched: ${parts.length > 0 ? parts.join(", ") : "no summaries"}.`,
        });
        setCompleteModalMatch(null);
      } else {
        setFeedback({ type: "error", text: json.error || "Failed to mark match completed" });
      }
    } catch (err: unknown) {
      setFeedback({ type: "error", text: (err as Error).message || "Network error updating match" });
    } finally {
      setCompletingId(null);
    }
  };

  // Filtered Events
  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      // 1. Category Filter (match vs non-match vs all)
      if (categoryFilter === "match" && e.eventType !== "match") return false;
      if (categoryFilter === "non-match" && e.eventType !== "non-match") return false;

      // 2. Status Filter
      if (statusFilter !== "all" && e.status.toLowerCase() !== statusFilter.toLowerCase()) return false;

      // 3. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesQuery =
          e.id.toLowerCase().includes(q) ||
          e.title.toLowerCase().includes(q) ||
          (e.team1 && e.team1.toLowerCase().includes(q)) ||
          (e.team2 && e.team2.toLowerCase().includes(q)) ||
          (e.tournament && e.tournament.toLowerCase().includes(q)) ||
          (e.league && e.league.toLowerCase().includes(q)) ||
          (e.venue && e.venue.toLowerCase().includes(q)) ||
          (e.city && e.city.toLowerCase().includes(q)) ||
          (e.format && e.format.toLowerCase().includes(q));
        if (!matchesQuery) return false;
      }

      return true;
    });
  }, [events, categoryFilter, statusFilter, searchQuery]);

  // Counts
  const matchCount = events.filter((e) => e.eventType === "match").length;
  const nonMatchCount = events.filter((e) => e.eventType === "non-match").length;
  const liveCount = events.filter((e) => (e.status || "").toLowerCase() === "live").length;
  const upcomingCount = events.filter((e) => (e.status || "").toLowerCase() === "upcoming").length;
  const completedCount = events.filter((e) => (e.status || "").toLowerCase() === "completed").length;

  return (
    <div className="max-w-[1400px] mx-auto p-4 sm:p-6 text-white space-y-6">
      {/* Stepper Header */}
      <CoreEngineStepper currentStepKey="match" compact />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-pink-600 via-rose-600 to-amber-500 p-[1.5px]">
              <div className="w-full h-full bg-[#0D111C] rounded-[10px] flex items-center justify-center text-xl">
                ⚡
              </div>
            </div>
            <div>
              <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
                Event List
              </h1>
              <p className="text-xs text-gray-400">
                Manage matches and non-match events, live status, and drill into moments &amp; fan engagements
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchAllEvents}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-all border border-white/10"
            title="Refresh Events"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
          <Link href="/admin/core-engine/matches/add">
            <button className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:opacity-95 text-white text-xs font-black transition-all shadow-md">
              <Plus size={15} />
              <span>Add Event</span>
            </button>
          </Link>
        </div>
      </div>

      {/* Alert toast */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="text-gray-400 hover:text-white text-sm">
            ✕
          </button>
        </div>
      )}

      {/* Combined Filter & Classification Bar */}
      <div className="p-4 rounded-2xl bg-[#111625] border border-white/10 space-y-4">
        {/* Row 1: Category Switcher (Match vs Non-Match filter) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-gray-400 flex items-center gap-1.5">
              <Layers size={14} className="text-pink-400" /> Filter Classification:
            </span>
            <div className="flex items-center gap-1 p-1 bg-[#0a0d17] border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  categoryFilter === "all"
                    ? "bg-white/20 text-white shadow"
                    : "text-gray-400 hover:text-white hover:bg-white/5"
                }`}
              >
                All Events ({events.length})
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter("match")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  categoryFilter === "match"
                    ? "bg-pink-600 text-white shadow"
                    : "text-gray-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <span>🏏</span>
                <span>Match ({matchCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter("non-match")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  categoryFilter === "non-match"
                    ? "bg-amber-500 text-black shadow"
                    : "text-gray-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <span>⚡</span>
                <span>Non-Match ({nonMatchCount})</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-gray-400 justify-end">
            <span>
              Showing {filteredEvents.length} of {events.length} events
            </span>
          </div>
        </div>

        {/* Row 2: Status Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 border-t border-white/5">
          <div
            onClick={() => setStatusFilter("all")}
            className={`p-3 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "all"
                ? "bg-white/10 border-white/30 text-white"
                : "bg-[#0a0d17] border-white/5 text-gray-400 hover:border-white/20"
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider block">Total Filtered</span>
            <span className="text-xl font-black text-white">{filteredEvents.length}</span>
          </div>

          <div
            onClick={() => setStatusFilter("live")}
            className={`p-3 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "live"
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-[#0a0d17] border-white/5 text-gray-400 hover:border-white/20"
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider block">Live Now</span>
            <span className="text-xl font-black text-emerald-400">{liveCount}</span>
          </div>

          <div
            onClick={() => setStatusFilter("upcoming")}
            className={`p-3 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "upcoming"
                ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                : "bg-[#0a0d17] border-white/5 text-gray-400 hover:border-white/20"
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider block">Upcoming</span>
            <span className="text-xl font-black text-amber-400">{upcomingCount}</span>
          </div>

          <div
            onClick={() => setStatusFilter("completed")}
            className={`p-3 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "completed"
                ? "bg-slate-500/15 border-slate-500/40 text-slate-300"
                : "bg-[#0a0d17] border-white/5 text-gray-400 hover:border-white/20"
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider block">Completed</span>
            <span className="text-xl font-black text-slate-300">{completedCount}</span>
          </div>
        </div>

        {/* Row 3: Search Bar */}
        <div className="relative w-full pt-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by event title, team, venue, event ID, tournament, format..."
            className="w-full bg-[#0a0d17] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-pink-500 transition-colors"
          />
        </div>
      </div>

      {/* Events List Cards */}
      {loading ? (
        <div className="p-12 text-center text-gray-400 space-y-2">
          <RefreshCw size={24} className="animate-spin mx-auto text-pink-500" />
          <p className="text-xs">Loading matches and events from database...</p>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#111625] border border-white/10 text-center space-y-3">
          <p className="text-sm text-gray-300">No events found matching your classification and status filters.</p>
          <Link href="/admin/core-engine/matches/add">
            <button className="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white font-bold text-xs">
              + Add a New Event
            </button>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEvents.map((item) => {
            const isMatch = item.eventType === "match";
            const isLive = (item.status || "").toLowerCase() === "live";
            const isCompleted = (item.status || "").toLowerCase() === "completed";
            const isPaused = (item.status || "").toLowerCase() === "paused";

            return (
              <div
                key={`${item.eventType}-${item.id}`}
                className={`p-4 sm:p-5 rounded-2xl bg-[#111625] border transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  isMatch
                    ? "border-white/10 hover:border-pink-500/30"
                    : "border-amber-500/20 hover:border-amber-500/40"
                }`}
              >
                {/* Left Info */}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Category Pill: "Match" or "Event" */}
                    <span
                      className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                        isMatch
                          ? "bg-pink-500/15 text-pink-300 border-pink-500/30"
                          : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      }`}
                    >
                      {item.categoryText}
                    </span>

                    {/* Status Pill */}
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                        isLive
                          ? "bg-emerald-500/20 text-emerald-400 animate-pulse border border-emerald-500/40"
                          : isCompleted
                          ? "bg-slate-500/20 text-slate-300"
                          : isPaused
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "bg-blue-500/20 text-blue-300"
                      }`}
                    >
                      {item.status || "upcoming"}
                    </span>

                    {item.format && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/5 text-gray-300 border border-white/5">
                        {item.format}
                      </span>
                    )}

                    {item.stage && (
                      <span className="text-[10px] font-medium text-gray-400">· {item.stage}</span>
                    )}

                    <span className="text-[10px] font-mono text-gray-500 ml-auto lg:ml-0">
                      ID: {item.id}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    {isMatch ? (
                      <>
                        <span>{item.team1}</span>
                        <span className="text-pink-400 text-xs font-bold">vs</span>
                        <span>{item.team2}</span>
                      </>
                    ) : (
                      <span>{item.title}</span>
                    )}
                  </h3>

                  {/* Meta Details */}
                  <div className="flex items-center gap-3 text-xs text-gray-400 flex-wrap">
                    {(item.tournament || item.league) && (
                      <span>
                        🏆 {item.tournament || item.league} {item.season ? `(${item.season})` : ""}
                      </span>
                    )}
                    {item.venue && (
                      <span>
                        📍 {item.venue}
                        {item.city ? `, ${item.city}` : ""}
                      </span>
                    )}
                    {item.date && (
                      <span>
                        📅 {item.date} {item.time || ""}
                      </span>
                    )}
                    {!isMatch && item.pursePerTeam && (
                      <span className="text-amber-300 font-semibold">
                        💰 {item.currency || "INR"} {item.pursePerTeam} Cr/team
                      </span>
                    )}
                    {isMatch && matchRecognitions[item.id] !== undefined && (
                      <span className="text-amber-400 font-bold">
                        🎖️ {matchRecognitions[item.id]} Recognitions
                      </span>
                    )}
                  </div>
                </div>

                {/* Right Actions */}
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {/* Step 2: Add Moment */}
                  <Link
                    href={
                      isMatch
                        ? `/admin/core-engine/match-moments/add?matchId=${encodeURIComponent(item.id)}`
                        : `/admin/core-engine/match-moments/add?auctionId=${encodeURIComponent(item.id)}`
                    }
                  >
                    <button className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black transition-all flex items-center gap-1 shadow-sm">
                      <Zap size={13} />
                      <span>+ Add Moment</span>
                    </button>
                  </Link>

                  {/* Step 3: Add Engagement (for Non-Match Events) */}
                  {!isMatch && (
                    <Link
                      href={`/admin/core-engine/engagement-setup/add?auctionId=${encodeURIComponent(item.id)}`}
                      title="Add Engagement"
                    >
                      <button className="px-3 py-1.5 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 text-pink-300 border border-pink-500/30 font-bold text-xs transition-colors flex items-center gap-1">
                        <Target size={12} />
                        <span>+ Engage</span>
                      </button>
                    </Link>
                  )}

                  {/* Moments List */}
                  <Link
                    href={`/admin/core-engine/match-moments/list?matchId=${encodeURIComponent(item.id)}`}
                  >
                    <button className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white text-xs font-bold transition-all border border-white/10 flex items-center gap-1">
                      <span>Moments</span>
                      <ArrowRight size={12} />
                    </button>
                  </Link>

                  {/* Mark Complete (for Matches) */}
                  {isMatch && !isCompleted && (
                    <button
                      onClick={() => handleOpenCompleteModal(item.id, item.title)}
                      disabled={completingId === item.id}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-emerald-300 text-xs font-bold transition-all border border-emerald-500/30 flex items-center gap-1 shadow-sm"
                      title="Mark Completed & Select Summaries to Send"
                    >
                      <CheckCircle2 size={13} />
                      <span>{completingId === item.id ? "Completing..." : "Mark Complete"}</span>
                    </button>
                  )}

                  {/* Edit */}
                  <Link href={`/admin/core-engine/matches/add?editId=${encodeURIComponent(item.id)}`}>
                    <button
                      className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-all border border-white/10"
                      title={isMatch ? "Edit Match" : "Edit Event"}
                    >
                      <Edit3 size={14} />
                    </button>
                  </Link>

                  {/* Delete */}
                  <button
                    onClick={() => handleDeleteItem(item)}
                    className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-all border border-red-500/20"
                    title={isMatch ? "Delete Match" : "Delete Event"}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Match Completion & Summary Dispatch Modal */}
      {completeModalMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#0b101b] border border-white/10 rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-5 text-white">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Match Completion
                </span>
                <h3 className="text-lg font-black text-white mt-1">Complete Match &amp; Dispatch Summaries</h3>
                <p className="text-xs text-gray-400 mt-0.5">{completeModalMatch.title}</p>
              </div>
              <button
                onClick={() => setCompleteModalMatch(null)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-gray-300">
              Marking this match as <strong className="text-emerald-400">Completed</strong> finalizes the match in the
              system. Select which summary cards to post directly to the match room for fans:
            </p>

            {/* Recognition Count Banner */}
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-amber-500/10 via-pink-500/10 to-purple-500/10 border border-amber-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-base">
                  🎖️
                </div>
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span>Recognitions in Match</span>
                    <span className="text-[10px] text-gray-400 font-normal">(MatchMoments)</span>
                  </div>
                  <div className="text-[11px] text-gray-300">
                    Fan &amp; player milestone recognitions awarded in this match
                  </div>
                </div>
              </div>
              <div className="text-right">
                {loadingRecognitionCount ? (
                  <div className="text-xs text-amber-400 font-bold animate-pulse">Loading...</div>
                ) : (
                  <div className="flex items-baseline gap-1 justify-end">
                    <span className="text-xl font-black text-amber-400">{modalRecognitionCount ?? 0}</span>
                    <span className="text-[10px] font-bold text-gray-400 uppercase">total</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3">
              {/* Checkbox 1: User Summary */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-emerald-500/30 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={sendUserSummary}
                  onChange={(e) => setSendUserSummary(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-600 text-emerald-500 focus:ring-emerald-500 bg-black/40 cursor-pointer"
                />
                <div className="flex-1 text-xs">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>User Summary (Personalized Progress)</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-blue-500/20 text-blue-300 rounded font-semibold border border-blue-500/20">
                      Per User
                    </span>
                  </div>
                  <p className="text-gray-400 text-[11px] mt-0.5">
                    Delivers each active fan their personal progress card showing their Interactions, Predictions (e.g.
                    8/10), SXP earned, fan persona, and leaderboard standing.
                  </p>
                </div>
              </label>

              {/* Checkbox 2: Match Summary */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-purple-500/30 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={sendMatchSummary}
                  onChange={(e) => setSendMatchSummary(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-600 text-purple-500 focus:ring-purple-500 bg-black/40 cursor-pointer"
                />
                <div className="flex-1 text-xs">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>Match Summary (Match Snapshot)</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-purple-500/20 text-purple-300 rounded font-semibold border border-purple-500/20">
                      All Fans
                    </span>
                  </div>
                  <p className="text-gray-400 text-[11px] mt-0.5">
                    Broadcasts the overall in-app match room engagement summary (Total Actions, Total Moments, Total
                    Participants) across all fans to the entire room.
                  </p>
                </div>
              </label>

              {/* Checkbox 3: Fan of the Match */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-amber-500/30 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={sendFanOfMatchSummary}
                  onChange={(e) => setSendFanOfMatchSummary(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-600 text-amber-500 focus:ring-amber-500 bg-black/40 cursor-pointer"
                />
                <div className="flex-1 text-xs">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>Fan of the Match Summary</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded font-semibold border border-amber-500/20">
                      Leaderboard #1
                    </span>
                  </div>
                  <p className="text-gray-400 text-[11px] mt-0.5">
                    Celebrates the highest-scoring fan of this match with a spotlight award card and rank #1 leaderboard
                    recognition.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setCompleteModalMatch(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-gray-300 hover:text-white hover:bg-white/5 border border-white/10 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={completingId === completeModalMatch.id}
                onClick={handleConfirmCompleteMatch}
                className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black flex items-center gap-1.5 transition-all shadow-md shadow-emerald-500/20"
              >
                <CheckCircle2 size={14} />
                <span>{completingId === completeModalMatch.id ? "Completing..." : "Confirm & Complete"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MatchListPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Loading Event List...</div>}>
      <MatchListContent />
    </Suspense>
  );
}
