// types/auction.ts
// Type definitions for Core Engine Auctions, Auction Moments, and related entities.

export type AuctionStatus = "upcoming" | "live" | "paused" | "completed";

export interface AuctionItem {
  auction_id?: string;
  auctionId: string;
  id: string;
  title: string;
  league: string;
  season?: string | number;
  sport?: string;
  venue?: string;
  city?: string;
  startDate?: string;
  startTime?: string;
  totalPurse?: number | string;
  pursePerTeam?: number | string;
  currency?: string;
  totalPlayers?: number | string;
  currentSet?: string;
  currentRound?: string;
  status: AuctionStatus;
  isCoreEngineAuction?: boolean;
  sourceTable?: string;
  bannerUrl?: string;
  rules?: string;
  createdAt?: number | string;
  updatedAt?: number | string;
}

export interface AuctionMomentItem {
  id?: string;
  momentId: string;
  auctionId: string;
  phase: string;
  setNumber?: string | number;
  category?: string;
  playerName?: string;
  playerRole?: string;
  playerCountry?: string;
  playerBasePrice?: string | number;
  currentBid?: string | number;
  currentHighestBidder?: string;
  finalSoldPrice?: string | number;
  soldToTeam?: string;
  timingLabel?: string;
  timelineOrder?: number;
  event: string;
  auctionMoment?: string;
  description?: string;
  status?: "active" | "completed" | "cancelled";
  createdAt?: number;
  updatedAt?: number;
}
