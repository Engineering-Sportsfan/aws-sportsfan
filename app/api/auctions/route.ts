// app/api/auctions/route.ts — Auctions CRUD API (MatchMoments Table + Firestore auctions)
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebaseAdmin";
import { docClient } from "@/lib/dynamodb";
import { dualWrite, dualDelete, getCandidateTableNames } from "@/lib/dualWrite";
import { TABLES, getFirestoreCollection } from "@/lib/tableNames";
import { cleanAuctionId } from "@/lib/coreEngineScope";
import { AuctionItem, AuctionStatus } from "@/types/auction";
import { ScanCommand, GetCommand, PutCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";

export const dynamic = "force-dynamic";

// ─── GET /api/auctions
// Query params: league, status, season, limit (default 50)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const league = searchParams.get("league");
  const status = searchParams.get("status");
  const season = searchParams.get("season");
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "50", 10), 1000);

  try {
    const auctionsMap = new Map<string, AuctionItem>();
    const resolvedTable = TABLES.MatchMoments;
    const candidateTables = Array.from(new Set([
      resolvedTable,
      "MatchMoments-dev",
      "MatchMoments",
    ])).filter(Boolean);

    // 1. Scan candidate DynamoDB MatchMoments tables for AUCTION#META
    for (const table of candidateTables) {
      try {
        let lastKey: Record<string, any> | undefined;
        let pages = 0;
        do {
          const scanRes = await docClient.send(
            new ScanCommand({
              TableName: table,
              FilterExpression: "begins_with(entityId, :aPrefix) AND sk = :metaSk",
              ExpressionAttributeValues: {
                ":aPrefix": "AUCTION#",
                ":metaSk": "AUCTION#META",
              },
              ExclusiveStartKey: lastKey,
            })
          );

          for (const item of (scanRes.Items || []) as any[]) {
            const rawId = item.auctionId || item.auction_id || String(item.entityId || "").replace(/^AUCTION#/, "");
            const auctionId = cleanAuctionId(rawId);
            if (auctionId && !auctionsMap.has(auctionId)) {
              auctionsMap.set(auctionId, {
                id: auctionId,
                auctionId,
                title: item.title || `Auction ${auctionId}`,
                league: item.league || "Cricket",
                season: item.season,
                sport: item.sport || "cricket",
                venue: item.venue,
                city: item.city,
                startDate: item.startDate || item.date,
                startTime: item.startTime || item.time,
                totalPurse: item.totalPurse,
                pursePerTeam: item.pursePerTeam,
                currency: item.currency || "INR",
                totalPlayers: item.totalPlayers,
                currentSet: item.currentSet,
                currentRound: item.currentRound,
                status: (item.status as AuctionStatus) || "upcoming",
                isCoreEngineAuction: true,
                sourceTable: table,
                createdAt: item.createdAt,
                updatedAt: item.updatedAt,
              });
            }
          }
          lastKey = scanRes.LastEvaluatedKey;
          pages++;
        } while (lastKey && pages < 10);
      } catch (tableErr) {
        // Table doesn't exist or isn't accessible — continue
      }
    }

    // 2. Also merge from Firestore auctions collection
    if (db) {
      try {
        const auctionsCol = getFirestoreCollection("auctions");
        const snap = await db.collection(auctionsCol).limit(limit).get();
        for (const doc of snap.docs) {
          const data = doc.data();
          const auctionId = cleanAuctionId(data.auctionId || doc.id);
          if (auctionId && !auctionsMap.has(auctionId)) {
            auctionsMap.set(auctionId, {
              id: auctionId,
              auctionId,
              title: data.title || `Auction ${auctionId}`,
              league: data.league || "Cricket",
              season: data.season,
              sport: data.sport || "cricket",
              venue: data.venue,
              city: data.city,
              startDate: data.startDate || data.date,
              startTime: data.startTime || data.time,
              totalPurse: data.totalPurse,
              pursePerTeam: data.pursePerTeam,
              currency: data.currency || "INR",
              totalPlayers: data.totalPlayers,
              currentSet: data.currentSet,
              currentRound: data.currentRound,
              status: (data.status as AuctionStatus) || "upcoming",
              isCoreEngineAuction: true,
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            });
          }
        }
      } catch (fsErr) {
        console.warn("[auctions GET] Firestore notice:", fsErr);
      }
    }

    let results = Array.from(auctionsMap.values());

    // Apply query filters
    if (league) {
      results = results.filter((a) => a.league.toLowerCase() === league.toLowerCase());
    }
    if (status && status !== "all") {
      results = results.filter((a) => a.status.toLowerCase() === status.toLowerCase());
    }
    if (season) {
      results = results.filter((a) => String(a.season) === season);
    }

    // Sort newest first
    results.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

    return NextResponse.json(
      {
        success: true,
        data: results.slice(0, limit),
        count: results.length,
        storageTable: "MatchMoments",
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
        },
      }
    );
  } catch (err: any) {
    console.error("[auctions GET] Error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch auctions" },
      { status: 500 }
    );
  }
}

// ─── POST /api/auctions — Create Auction
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      title,
      league,
      season,
      sport = "cricket",
      venue,
      city,
      startDate,
      startTime,
      totalPurse,
      pursePerTeam,
      currency = "INR",
      totalPlayers,
      currentSet,
      currentRound,
      status = "upcoming",
      bannerUrl,
      rules,
    } = body;

    if (!title || !league) {
      return NextResponse.json(
        { success: false, error: "Title and League are required" },
        { status: 400 }
      );
    }

    const rawId = body.auctionId || body.id;
    const auctionId = rawId
      ? cleanAuctionId(rawId)
      : `AUC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const now = Date.now();
    const payload: AuctionItem = {
      id: auctionId,
      auctionId,
      title: String(title).trim(),
      league: String(league).trim(),
      season: season ? String(season).trim() : undefined,
      sport: String(sport).trim().toLowerCase(),
      venue: venue ? String(venue).trim() : undefined,
      city: city ? String(city).trim() : undefined,
      startDate: startDate ? String(startDate).trim() : undefined,
      startTime: startTime ? String(startTime).trim() : undefined,
      totalPurse: totalPurse ? Number(totalPurse) || totalPurse : undefined,
      pursePerTeam: pursePerTeam ? Number(pursePerTeam) || pursePerTeam : undefined,
      currency: String(currency).trim(),
      totalPlayers: totalPlayers ? Number(totalPlayers) || totalPlayers : undefined,
      currentSet: currentSet ? String(currentSet).trim() : undefined,
      currentRound: currentRound ? String(currentRound).trim() : undefined,
      status: (status as AuctionStatus) || "upcoming",
      bannerUrl: bannerUrl ? String(bannerUrl).trim() : undefined,
      rules: rules ? String(rules).trim() : undefined,
      isCoreEngineAuction: true,
      createdAt: now,
      updatedAt: now,
    };

    const entityIdVal = `AUCTION#${auctionId}`;

    // Dual-write to DynamoDB MatchMoments table + Firestore auctions collection
    await dualWrite({
      tableName: TABLES.MatchMoments,
      dynamoItem: {
        entityId: entityIdVal,
        pk: entityIdVal,
        sk: "AUCTION#META",
        ...payload,
      },
      collectionName: getFirestoreCollection("auctions"),
      docId: auctionId,
      firestoreData: payload,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Auction ${auctionId} created successfully`,
        data: payload,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[auctions POST] Error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to create auction" },
      { status: 500 }
    );
  }
}
