"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Save,
  RotateCcw,
  List,
  Gavel,
  Trophy,
  Layers,
  ChevronDown,
  Calendar,
  Clock,
  MapPin,
} from "lucide-react";
import CoreEngineStepper from "../../components/CoreEngineStepper";

type EventCategory = "match" | "non-match" | "";

interface MatchFormState {
  // Category
  eventCategory: EventCategory;

  // Common identifier
  entityId: string;

  // MATCH-SPECIFIC (Section 1: Match Identity & Teams)
  team1: string;
  team1_short: string;
  team2: string;
  team2_short: string;
  tournament: string;
  total_overs: number | "";
  target: string;

  // NON-MATCH SPECIFIC (Section 1: Event Identity)
  nonMatchType: string;
  league: string;
  gender: string;
  season: string;
  title: string;

  // VENUE, FORMAT & DATE (Section 2: Shared fields)
  format: string;
  venue: string;
  city: string;
  date: string;
  time: string;
  stage: string;
  status: "" | "upcoming" | "live" | "completed" | "paused";

  // Optional Auction Financials
  totalPurse: number | "";
  pursePerTeam: number | "";
  currency: string;
  rules: string;
}

const generateRandomMatchId = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let random = "";
  for (let i = 0; i < 6; i++) {
    random += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `MATCH-${Date.now().toString(36).toUpperCase()}-${random}`;
};

const generateRandomAuctionId = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let random = "";
  for (let i = 0; i < 6; i++) {
    random += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `AUC-${Date.now().toString(36).toUpperCase()}-${random}`;
};

const normalizeGender = (g?: unknown): string => {
  if (!g) return "Mens";
  const s = String(g).trim().toLowerCase();
  if (s === "female" || s.startsWith("women")) return "Womens";
  return "Mens";
};

const createEmptyForm = (category: EventCategory = ""): MatchFormState => ({
  eventCategory: category,
  entityId:
    category === "match"
      ? generateRandomMatchId()
      : category === "non-match"
      ? generateRandomAuctionId()
      : "",
  // Match
  team1: "",
  team1_short: "",
  team2: "",
  team2_short: "",
  tournament: "",
  total_overs: "",
  target: "",
  // Non-Match
  nonMatchType: "Auction",
  league: "IPL",
  gender: "Mens",
  season: new Date().getFullYear().toString(),
  title: "",
  // Venue, Format & Date
  format: "T20",
  venue: "",
  city: "",
  date: new Date().toISOString().split("T")[0],
  time: category === "match" ? "19:30 IST" : "13:00 IST",
  stage: category === "match" ? "League Match" : "Day 1 - Marquee Set",
  status: "upcoming",
  // Auction extras
  totalPurse: "",
  pursePerTeam: "",
  currency: "INR",
  rules: "",
});

function AddMatchContent() {
  const searchParams = useSearchParams();
  const editId = searchParams.get("editId");

  // Determine initial event category (always unselected "" by default so user selects it)
  // Only pre-set if actively editing an existing entity by editId
  const initialCategory: EventCategory =
    editId && editId.startsWith("AUC-")
      ? "non-match"
      : editId && editId.startsWith("MATCH-")
      ? "match"
      : "";

  const [form, setForm] = useState<MatchFormState>(() => createEmptyForm(initialCategory));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAdvancedPurse, setShowAdvancedPurse] = useState(false);
  const [submitResult, setSubmitResult] = useState<{
    success: boolean;
    message: string;
    id?: string;
    category?: EventCategory;
  } | null>(null);

  // Load existing data only if editId is provided
  useEffect(() => {
    if (!editId) return;

    const isAuction = editId.startsWith("AUC-");

    if (isAuction) {
      // Load Auction data
      const fetchAuction = async () => {
        try {
          const res = await fetch(`/api/auctions/${encodeURIComponent(editId)}?_t=${Date.now()}`);
          const json = await res.json();
          if (json.success && json.data) {
            const a = json.data;
            setForm({
              eventCategory: "non-match",
              entityId: String(a.auctionId || a.id || editId),
              team1: "",
              team1_short: "",
              team2: "",
              team2_short: "",
              tournament: "",
              total_overs: "",
              target: "",
              nonMatchType: String(a.type || "Auction"),
              league: String(a.league || "IPL"),
              gender: normalizeGender(a.gender),
              season: String(a.season || new Date().getFullYear().toString()),
              title: String(a.title || ""),
              format: String(a.format || "Mega Auction"),
              venue: String(a.venue || ""),
              city: String(a.city || ""),
              date: String(a.startDate || ""),
              time: String(a.startTime || ""),
              stage: String(a.currentRound || a.stage || ""),
              status: (a.status as MatchFormState["status"]) || "upcoming",
              totalPurse: a.totalPurse ? Number(a.totalPurse) : "",
              pursePerTeam: a.pursePerTeam ? Number(a.pursePerTeam) : "",
              currency: String(a.currency || "INR"),
              rules: String(a.rules || ""),
            });
            if (a.totalPurse || a.pursePerTeam || a.rules) {
              setShowAdvancedPurse(true);
            }
          }
        } catch (err) {
          console.warn("Failed to load auction for editing", err);
        }
      };
      fetchAuction();
    } else {
      // Load Match data
      const fetchMatch = async () => {
        try {
          const res = await fetch(`/api/matches?coreOnly=true&limit=1000&_t=${Date.now()}`);
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            const match = json.data.find(
              (m: Record<string, unknown>) => (m.match_id || m.id) === editId
            );
            if (match) {
              setForm({
                eventCategory: "match",
                entityId: String(match.match_id || match.id || editId),
                team1: String(match.team1 || match.home_team || ""),
                team1_short: String(match.team1_short || ""),
                team2: String(match.team2 || match.away_team || ""),
                team2_short: String(match.team2_short || ""),
                tournament: String(match.tournament || ""),
                total_overs: match.total_overs ? Number(match.total_overs) : "",
                target: match.target ? String(match.target) : "",
                nonMatchType: "Auction",
                league: "IPL",
                gender: normalizeGender(match.gender),
                season: String(match.season || ""),
                title: "",
                format: String(match.format || "T20"),
                venue: String(match.venue || ""),
                city: String(match.city || ""),
                date: String(match.date || match.start_date || ""),
                time: String(match.time || ""),
                stage: String(match.stage || ""),
                status: (match.status as MatchFormState["status"]) || "",
                totalPurse: "",
                pursePerTeam: "",
                currency: "INR",
                rules: "",
              });
            }
          }
        } catch (err) {
          console.warn("Failed to load match for editing", err);
        }
      };
      fetchMatch();
    }
  }, [editId]);

  const handleCategorySwitch = (cat: EventCategory) => {
    if (form.eventCategory === cat) return;
    setForm((prev) => {
      let nextId = "";
      if (cat === "match") {
        nextId = prev.entityId.startsWith("MATCH-") ? prev.entityId : generateRandomMatchId();
      } else if (cat === "non-match") {
        nextId = prev.entityId.startsWith("AUC-") ? prev.entityId : generateRandomAuctionId();
      }
      return {
        ...prev,
        eventCategory: cat,
        entityId: nextId,
        format: "T20",
        stage: cat === "match" ? "League Match" : "Day 1 - Marquee Set",
        time: cat === "match" ? "19:30 IST" : "13:00 IST",
      };
    });
    setSubmitResult(null);
  };

  const handleFieldChange = (field: keyof MatchFormState, value: unknown) => {
    setForm((prev) => {
      const updated = { ...prev, [field]: value };
      // Keep gender synced if changed in either identity or venue section
      if (field === "gender") {
        updated.gender = String(value);
      }
      return updated;
    });
  };

  const handleResetForm = () => {
    setForm(createEmptyForm(form.eventCategory));
    setSubmitResult(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitResult(null);

    const isMatch = form.eventCategory === "match";

    try {
      if (isMatch) {
        // MATCH SUBMIT
        const payload = {
          match_id: (form.entityId || generateRandomMatchId()).trim(),
          team1: form.team1.trim(),
          team1_short: form.team1_short.trim() || form.team1.slice(0, 3).toUpperCase(),
          team2: form.team2.trim(),
          team2_short: form.team2_short.trim() || form.team2.slice(0, 3).toUpperCase(),
          tournament: form.tournament.trim(),
          format: form.format || "T20",
          gender: form.gender || "Mens",
          venue: form.venue.trim(),
          city: form.city.trim() || null,
          date: form.date,
          time: form.time.trim() || null,
          season: parseInt(form.season, 10) || new Date().getFullYear(),
          stage: form.stage.trim() || null,
          total_overs: form.total_overs || 20,
          status: form.status || "upcoming",
          toss_winner: null,
          toss_decision: "bat",
          target: form.target ? parseFloat(form.target) : null,
          winner: null,
          match_result: "normal",
          source_file: "core_engine_admin",
          isEdit: Boolean(editId),
        };

        const res = await fetch("/api/matches", {
          method: editId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (res.ok && data.success) {
          setSubmitResult({
            success: true,
            message: editId ? "Match updated successfully!" : "Match registered successfully in DynamoDB!",
            id: payload.match_id,
            category: "match",
          });
        } else {
          setSubmitResult({
            success: false,
            message: data.error || data.message || "Failed to save match.",
          });
        }
      } else {
        // NON-MATCH / AUCTION SUBMIT
        const finalTitle =
          form.title.trim() ||
          `${form.league} ${form.season} ${form.nonMatchType || "Auction"}`.trim();

        const payload = {
          auctionId: (form.entityId || generateRandomAuctionId()).trim(),
          title: finalTitle,
          league: form.league.trim(),
          season: form.season.trim(),
          gender: form.gender || "Mens",
          sport: "cricket",
          type: form.nonMatchType,
          format: form.format || form.nonMatchType || "Mega Auction",
          venue: form.venue.trim(),
          city: form.city.trim() || null,
          startDate: form.date,
          startTime: form.time.trim() || "13:00",
          currentRound: form.stage.trim() || "Round 1",
          status: form.status || "upcoming",
          totalPurse: form.totalPurse ? Number(form.totalPurse) : undefined,
          pursePerTeam: form.pursePerTeam ? Number(form.pursePerTeam) : undefined,
          currency: form.currency || "INR",
          rules: form.rules || "",
        };

        const isEditing = Boolean(editId);
        const endpoint = isEditing
          ? `/api/auctions/${encodeURIComponent(payload.auctionId)}`
          : "/api/auctions";
        const method = isEditing ? "PUT" : "POST";

        const res = await fetch(endpoint, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (res.ok && data.success) {
          setSubmitResult({
            success: true,
            message: isEditing
              ? "Non-match event updated successfully!"
              : "Non-match event registered successfully in DynamoDB & Firestore!",
            id: payload.auctionId,
            category: "non-match",
          });
        } else {
          setSubmitResult({
            success: false,
            message: data.error || data.message || "Failed to save auction.",
          });
        }
      }
    } catch (err: unknown) {
      setSubmitResult({
        success: false,
        message: err instanceof Error ? err.message : "Network error submitting form.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isMatch = form.eventCategory === "match";
  const isNonMatch = form.eventCategory === "non-match";

  return (
    <div className="max-w-[1240px] mx-auto p-4 sm:p-6 text-white space-y-6">
      {/* Stepper Header */}
      <CoreEngineStepper
        currentStepKey="match"
        matchId={isMatch ? form.entityId : undefined}
        auctionId={isNonMatch ? form.entityId : undefined}
        compact
      />

      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3">
          <Link href="/admin/core-engine/matches/list">
            <button className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors border border-white/10">
              <ArrowLeft size={16} />
            </button>
          </Link>
          <div>
            <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
              <span>{isMatch ? "🏏" : isNonMatch ? "⚡" : "⚡"}</span>
              <span>
                {editId
                  ? isMatch
                    ? "Edit Match"
                    : isNonMatch
                    ? "Edit Non-Match Event"
                    : "Edit Event"
                  : isMatch
                  ? "Add Match"
                  : isNonMatch
                  ? "Add Non-Match Event"
                  : "Add Event"}
              </span>
            </h1>
            <p className="text-xs text-gray-400">
              {isMatch
                ? "Register live cricket fixtures, venues, formats, and broadcast status"
                : isNonMatch
                ? "Register auctions, player drafts, and special non-match events for fan prediction loops"
                : "Select an event category below to register a Match or Non-Match event"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/admin/core-engine/matches/list">
            <button className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all flex items-center gap-1.5">
              <List size={14} />
              <span>Event List</span>
            </button>
          </Link>
        </div>
      </div>

      {/* Category Dropdown Selector Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#111625] via-[#141b2d] to-[#111625] border border-white/10 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-pink-500/10 text-pink-400 border border-pink-500/20">
            <Layers size={18} />
          </div>
          <div>
            <span className="text-[10px] uppercase font-black tracking-widest text-pink-400 block">
              Event Classification
            </span>
            <span className="text-xs font-bold text-white">
              Choose whether you are orchestrating a Cricket Match or a Non-Match event
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="text-[11px] font-bold text-gray-300 uppercase tracking-wider">
            Event Category:
          </label>
          <div className="relative min-w-[240px]">
            <select
              value={form.eventCategory}
              onChange={(e) => handleCategorySwitch(e.target.value as EventCategory)}
              className="w-full appearance-none bg-[#0a0d17] border-2 border-pink-500/40 hover:border-pink-500 rounded-xl px-4 py-2 text-xs font-black text-white focus:outline-none transition-all cursor-pointer shadow-inner pr-9"
            >
              <option value="">-- Select Event Category --</option>
              <option value="match">🏏 Match (Cricket Fixture)</option>
              <option value="non-match">⚡ Non-Match</option>
            </select>
            <ChevronDown
              size={15}
              className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-pink-400"
            />
          </div>
        </div>
      </div>

      {/* Success / Error Toast */}
      {submitResult && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs font-bold ${
            submitResult.success
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {submitResult.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{submitResult.message}</span>
          </div>
          {submitResult.success && submitResult.id && (
            <div className="flex items-center gap-2">
              <Link
                href={
                  submitResult.category === "match"
                    ? `/admin/core-engine/match-moments/add?matchId=${submitResult.id}`
                    : `/admin/core-engine/match-moments/add?auctionId=${submitResult.id}`
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center gap-1 transition-all"
              >
                <span>
                  {submitResult.category === "match"
                    ? "Add Moment for this Match"
                    : "Add Moment for this Event"}
                </span>
                <ArrowRight size={13} />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* When no category is selected yet, prompt the user */}
      {!form.eventCategory ? (
        <div className="p-8 sm:p-12 rounded-2xl bg-[#111625] border border-dashed border-white/20 text-center space-y-6 shadow-xl">
          <div className="max-w-md mx-auto space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-pink-500/10 text-pink-400 border border-pink-500/30 flex items-center justify-center mx-auto text-xl font-bold">
              ⚡
            </div>
            <h2 className="text-base font-black text-white">Select Event Category to Begin</h2>
            <p className="text-xs text-gray-400">
              Please choose whether you want to set up a standard Cricket Match or a Non-Match event.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl mx-auto pt-2">
            <button
              type="button"
              onClick={() => handleCategorySwitch("match")}
              className="p-5 rounded-2xl bg-gradient-to-b from-[#141b2d] to-[#0c101d] border-2 border-white/10 hover:border-pink-500/70 hover:shadow-lg hover:shadow-pink-500/10 transition-all text-left group cursor-pointer"
            >
              <div className="text-2xl mb-2 group-hover:scale-110 transition-transform">🏏</div>
              <h3 className="text-sm font-black text-white group-hover:text-pink-400 transition-colors">
                Match
              </h3>
              <p className="text-[11px] text-gray-400 mt-1 leading-relaxed">
                Cricket Fixtures with Teams, Overs, Target, Toss &amp; Match State
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleCategorySwitch("non-match")}
              className="p-5 rounded-2xl bg-gradient-to-b from-[#141b2d] to-[#0c101d] border-2 border-white/10 hover:border-amber-500/70 hover:shadow-lg hover:shadow-amber-500/10 transition-all text-left group cursor-pointer"
            >
              <div className="text-2xl mb-2 group-hover:scale-110 transition-transform">⚡</div>
              <h3 className="text-sm font-black text-white group-hover:text-amber-400 transition-colors">
                Non-Match
              </h3>
              <p className="text-[11px] text-gray-400 mt-1 leading-relaxed">
                Non-Match Events, Player Drafts, Sets, Purses &amp; Bidding Stages
              </p>
            </button>
          </div>
        </div>
      ) : (
        /* Unified Form */
        <form onSubmit={handleSubmit} className="space-y-6">
        {/* ========================================================
            CASE A: MATCH SELECTED
        ======================================================== */}
        {isMatch ? (
          <>
            {/* Section 1: Match Identity & Teams */}
            <div className="p-6 rounded-2xl bg-[#111625] border border-white/10 space-y-6">
              <div className="border-b border-white/5 pb-3 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-pink-400 flex items-center gap-2">
                  <span>📋</span> Match Identity & Teams
                </h3>
                <span className="text-[10px] text-gray-500 font-mono">ID: {form.entityId}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Team 1 (Home) *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.team1}
                    onChange={(e) => handleFieldChange("team1", e.target.value)}
                    placeholder="Enter Team 1 name..."
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Team 1 Short Code (3-4 chars)
                  </label>
                  <input
                    type="text"
                    value={form.team1_short}
                    onChange={(e) => handleFieldChange("team1_short", e.target.value.toUpperCase())}
                    placeholder="e.g. IND, AUS, ENG"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500 font-bold uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Team 2 (Away) *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.team2}
                    onChange={(e) => handleFieldChange("team2", e.target.value)}
                    placeholder="Enter Team 2 name..."
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Team 2 Short Code (3-4 chars)
                  </label>
                  <input
                    type="text"
                    value={form.team2_short}
                    onChange={(e) => handleFieldChange("team2_short", e.target.value.toUpperCase())}
                    placeholder="e.g. NZ, SA, PAK"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500 font-bold uppercase"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Tournament / Series *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.tournament}
                    onChange={(e) => handleFieldChange("tournament", e.target.value)}
                    placeholder="e.g. ICC T20 World Cup, IPL, Bilateral Series"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Venue, Format & Date */}
            <div className="p-6 rounded-2xl bg-[#111625] border border-white/10 space-y-6">
              <div className="border-b border-white/5 pb-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-purple-400 flex items-center gap-2">
                  <span>📍</span> Venue, Format & Date
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Format
                  </label>
                  <select
                    value={form.format}
                    onChange={(e) => handleFieldChange("format", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="">-- Select Format --</option>
                    <option value="T20">T20</option>
                    <option value="T20I">T20I</option>
                    <option value="ODI">ODI</option>
                    <option value="Test">Test</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Gender
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) => handleFieldChange("gender", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="">-- Select Gender --</option>
                    <option value="Mens">Mens</option>
                    <option value="Womens">Womens</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Venue Stadium *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.venue}
                    onChange={(e) => handleFieldChange("venue", e.target.value)}
                    placeholder="Enter Stadium..."
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    value={form.city}
                    onChange={(e) => handleFieldChange("city", e.target.value)}
                    placeholder="Enter City..."
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Match Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => handleFieldChange("date", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Broadcast Time
                  </label>
                  <input
                    type="text"
                    value={form.time}
                    onChange={(e) => handleFieldChange("time", e.target.value)}
                    placeholder="e.g. 19:30 IST"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Match Stage / Round
                  </label>
                  <input
                    type="text"
                    value={form.stage}
                    onChange={(e) => handleFieldChange("stage", e.target.value)}
                    placeholder="e.g. League Match, Semi Final, Final"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Broadcast Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => handleFieldChange("status", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500 font-bold"
                  >
                    <option value="">-- Select Status --</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="live">Live Now</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>
            </div>
          </>
        ) : (
          /* ========================================================
             CASE B: NON MATCH (AUCTION) SELECTED
             Requested structure:
             Section 1: Event Identity (type, League, Gender, Season)
             Section 2: Venue, Format & Date (Format, Gender, Venue, City, Event Date, Broadcast Time, Event Stage / Round, Broadcast Status)
          ======================================================== */
          <>
            {/* Section 1: Event Identity */}
            <div className="p-6 rounded-2xl bg-[#111625] border border-amber-500/20 space-y-6 shadow-md">
              <div className="border-b border-white/5 pb-3 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <span>🏷️</span> Event Identity
                </h3>
                <span className="text-[10px] text-gray-500 font-mono">Event ID: {form.entityId}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                {/* 1. Type */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Type *
                  </label>
                  <select
                    required
                    value={form.nonMatchType || "Auction"}
                    onChange={(e) => handleFieldChange("nonMatchType", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-bold"
                  >
                    <option value="Auction">Auction</option>
                  </select>
                </div>

                {/* 2. League */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    League *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.league}
                    onChange={(e) => handleFieldChange("league", e.target.value)}
                    placeholder="e.g. IPL, WPL, BBL, ICC"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 uppercase font-bold"
                  />
                </div>

                {/* 3. Gender */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Gender *
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) => handleFieldChange("gender", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-semibold"
                  >
                    <option value="Mens">Mens</option>
                    <option value="Womens">Womens</option>
                  </select>
                </div>

                {/* 4. Season */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Season *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.season}
                    onChange={(e) => handleFieldChange("season", e.target.value)}
                    placeholder="e.g. 2025, 2026"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-bold"
                  />
                </div>

                {/* Optional Custom Event Title */}
                <div className="sm:col-span-2 md:col-span-4">
                  <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                    Event Title (Optional, auto-generated if blank)
                  </label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => handleFieldChange("title", e.target.value)}
                    placeholder={`e.g. ${form.league || "IPL"} ${form.season || "2026"} ${form.nonMatchType || "Auction"}`}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Venue, Format & Date */}
            <div className="p-6 rounded-2xl bg-[#111625] border border-amber-500/20 space-y-6 shadow-md">
              <div className="border-b border-white/5 pb-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <span>📍</span> Venue, Format & Date
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                {/* 1. Format */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Format *
                  </label>
                  <select
                    value={form.format}
                    onChange={(e) => handleFieldChange("format", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-semibold"
                  >
                    <option value="T20">T20</option>
                      <option value="T20I">T10</option>
                  </select>
                </div>

                {/* 2. Gender */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Gender *
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) => handleFieldChange("gender", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-semibold"
                  >
                    <option value="Mens">Mens</option>
                    <option value="Womens">Womens</option>
                  </select>
                </div>

                {/* 3. Venue */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Venue *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.venue}
                    onChange={(e) => handleFieldChange("venue", e.target.value)}
                    placeholder="e.g. Jeddah Superdome / Coca-Cola Arena"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                {/* 4. City */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    value={form.city}
                    onChange={(e) => handleFieldChange("city", e.target.value)}
                    placeholder="e.g. Jeddah, Dubai, Bengaluru"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                {/* 5. Event Date */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Event Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => handleFieldChange("date", e.target.value)}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                {/* 6. Broadcast Time */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Broadcast Time
                  </label>
                  <input
                    type="text"
                    value={form.time}
                    onChange={(e) => handleFieldChange("time", e.target.value)}
                    placeholder="e.g. 13:00 IST / 14:30 GST"
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>



                {/* 8. Broadcast Status */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1">
                    Broadcast Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => handleFieldChange("status", e.target.value as MatchFormState["status"])}
                    className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-bold"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="live">Live Now</option>
                    <option value="completed">Completed</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
              </div>

              {/* Optional Collapsible: Financial / Purse settings */}
              <div className="pt-2 border-t border-white/5">
                <button
                  type="button"
                  onClick={() => setShowAdvancedPurse(!showAdvancedPurse)}
                  className="text-xs text-amber-400/80 hover:text-amber-300 font-bold flex items-center gap-1.5 transition-colors"
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform duration-200 ${showAdvancedPurse ? "rotate-180" : ""}`}
                  />
                  <span>{showAdvancedPurse ? "Hide Financial & Purse Rules" : "+ Configure Purse & Team Budgets (Optional)"}</span>
                </button>

                {showAdvancedPurse && (
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-black/30 border border-white/5">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                        Total Purse (₹ / Currency)
                      </label>
                      <input
                        type="number"
                        value={form.totalPurse}
                        onChange={(e) =>
                          handleFieldChange("totalPurse", e.target.value ? Number(e.target.value) : "")
                        }
                        placeholder="e.g. 1200000000 (120 Cr)"
                        className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                        Purse per Team
                      </label>
                      <input
                        type="number"
                        value={form.pursePerTeam}
                        onChange={(e) =>
                          handleFieldChange("pursePerTeam", e.target.value ? Number(e.target.value) : "")
                        }
                        placeholder="e.g. 120000000 (12 Cr)"
                        className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                        Currency
                      </label>
                      <input
                        type="text"
                        value={form.currency}
                        onChange={(e) => handleFieldChange("currency", e.target.value)}
                        placeholder="e.g. INR, USD"
                        className="w-full bg-[#0a0d17] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-4 pt-2">
          <button
            type="button"
            onClick={handleResetForm}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5"
          >
            <RotateCcw size={14} />
            <span>Clear Fields</span>
          </button>

          <div className="flex items-center gap-2">
            <Link href="/admin/core-engine/matches/list">
              <button
                type="button"
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold transition-all"
              >
                Cancel
              </button>
            </Link>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-6 py-2.5 rounded-xl font-extrabold text-xs transition-all shadow-md flex items-center gap-2 disabled:opacity-50 ${
                isMatch
                  ? "bg-gradient-to-r from-pink-600 to-rose-600 hover:opacity-95 text-white"
                  : "bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black shadow-orange-500/20"
              }`}
            >
              <Save size={15} />
              <span>
                {isSubmitting
                  ? isMatch
                    ? "Saving Match..."
                    : "Saving Non-Match Event..."
                  : editId
                  ? isMatch
                    ? "Update Match"
                    : "Update Non-Match Event"
                  : isMatch
                  ? "Save & Register Match"
                  : "Save & Register Non-Match Event"}
              </span>
            </button>
          </div>
        </div>
      </form>
      )}
    </div>
  );
}

export default function AddMatchPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Loading Event Form...</div>}>
      <AddMatchContent />
    </Suspense>
  );
}
