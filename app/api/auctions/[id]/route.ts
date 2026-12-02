// app/api/auctions/[id]/route.ts — Single Auction GET, PUT, DELETE API
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebaseAdmin";
import { docClient } from "@/lib/dynamodb";
import { dualWrite, dualDelete, getCandidateTableNames } from "@/lib/dualWrite";
import { TABLES, getFirestoreCollection } from "@/lib/tableNames";
import { cleanAuctionId } from "@/lib/coreEngineScope";
import { AuctionItem, AuctionStatus } from "@/types/auction";
import { GetCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";

export const dynamic = "force-dynamic";

// ─── GET /api/auctions/[id]
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await params;
    const auctionId = cleanAuctionId(resolvedParams.id);
    if (!auctionId) {
      return NextResponse.json({ success: false, error: "Invalid auction ID" }, { status: 400 });
    }

    const resolvedTable = TABLES.MatchMoments;
    const candidateTables = Array.from(new Set([
      resolvedTable,
      "MatchMoments-dev",
      "MatchMoments",
    ])).filter(Boolean);
    let item: any = null;

    for (const table of candidateTables) {
      try {
        const res = await docClient.send(
          new GetCommand({
            TableName: table,
            Key: {
              entityId: `AUCTION#${auctionId}`,
              sk: "AUCTION#META",
            },
          })
        );
        if (res.Item) {
          item = res.Item;
          break;
        }
      } catch {}
    }

    if (!item && db) {
      try {
        const snap = await db.collection(getFirestoreCollection("auctions")).doc(auctionId).get();
        if (snap.exists) {
          item = snap.data();
        }
      } catch {}
    }

    if (!item) {
      return NextResponse.json({ success: false, error: "Auction not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        id: auctionId,
        auctionId,
        ...item,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch auction" },
      { status: 500 }
    );
  }
}

// ─── PUT /api/auctions/[id] — Update Auction
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await params;
    const auctionId = cleanAuctionId(resolvedParams.id);
    if (!auctionId) {
      return NextResponse.json({ success: false, error: "Invalid auction ID" }, { status: 400 });
    }

    const body = await req.json();
    const resolvedTable = TABLES.MatchMoments;
    const candidateTables = Array.from(new Set([
      resolvedTable,
      "MatchMoments-dev",
      "MatchMoments",
    ])).filter(Boolean);
    let existing: any = null;

    for (const table of candidateTables) {
      try {
        const res = await docClient.send(
          new GetCommand({
            TableName: table,
            Key: {
              entityId: `AUCTION#${auctionId}`,
              sk: "AUCTION#META",
            },
          })
        );
        if (res.Item) {
          existing = res.Item;
          break;
        }
      } catch {}
    }

    if (!existing && db) {
      try {
        const snap = await db.collection(getFirestoreCollection("auctions")).doc(auctionId).get();
        if (snap.exists) existing = snap.data();
      } catch {}
    }

    const now = Date.now();
    const updatedPayload: AuctionItem = {
      ...(existing || {}),
      id: auctionId,
      auctionId,
      title: body.title !== undefined ? String(body.title).trim() : existing?.title || `Auction ${auctionId}`,
      league: body.league !== undefined ? String(body.league).trim() : existing?.league || "Cricket",
      season: body.season !== undefined ? String(body.season).trim() : existing?.season,
      sport: body.sport !== undefined ? String(body.sport).trim().toLowerCase() : existing?.sport || "cricket",
      venue: body.venue !== undefined ? String(body.venue).trim() : existing?.venue,
      city: body.city !== undefined ? String(body.city).trim() : existing?.city,
      startDate: body.startDate !== undefined ? String(body.startDate).trim() : existing?.startDate,
      startTime: body.startTime !== undefined ? String(body.startTime).trim() : existing?.startTime,
      totalPurse: body.totalPurse !== undefined ? Number(body.totalPurse) || body.totalPurse : existing?.totalPurse,
      pursePerTeam: body.pursePerTeam !== undefined ? Number(body.pursePerTeam) || body.pursePerTeam : existing?.pursePerTeam,
      currency: body.currency !== undefined ? String(body.currency).trim() : existing?.currency || "INR",
      totalPlayers: body.totalPlayers !== undefined ? Number(body.totalPlayers) || body.totalPlayers : existing?.totalPlayers,
      currentSet: body.currentSet !== undefined ? String(body.currentSet).trim() : existing?.currentSet,
      currentRound: body.currentRound !== undefined ? String(body.currentRound).trim() : existing?.currentRound,
      status: (body.status as AuctionStatus) || existing?.status || "upcoming",
      bannerUrl: body.bannerUrl !== undefined ? String(body.bannerUrl).trim() : existing?.bannerUrl,
      rules: body.rules !== undefined ? String(body.rules).trim() : existing?.rules,
      isCoreEngineAuction: true,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const entityIdVal = `AUCTION#${auctionId}`;

    await dualWrite({
      tableName: TABLES.MatchMoments,
      dynamoItem: {
        entityId: entityIdVal,
        pk: entityIdVal,
        sk: "AUCTION#META",
        ...updatedPayload,
      },
      collectionName: getFirestoreCollection("auctions"),
      docId: auctionId,
      firestoreData: updatedPayload,
    });

    return NextResponse.json({
      success: true,
      message: `Auction ${auctionId} updated successfully`,
      data: updatedPayload,
    });
  } catch (err: any) {
    console.error("[auctions PUT] Error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update auction" },
      { status: 500 }
    );
  }
}

// ─── DELETE /api/auctions/[id] — Delete Auction
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await params;
    const auctionId = cleanAuctionId(resolvedParams.id);
    if (!auctionId) {
      return NextResponse.json({ success: false, error: "Invalid auction ID" }, { status: 400 });
    }

    const entityIdVal = `AUCTION#${auctionId}`;

    await dualDelete({
      tableName: TABLES.MatchMoments,
      key: {
        entityId: entityIdVal,
        sk: "AUCTION#META",
      },
      collectionName: getFirestoreCollection("auctions"),
      docId: auctionId,
    });

    return NextResponse.json({
      success: true,
      message: `Auction ${auctionId} deleted successfully`,
    });
  } catch (err: any) {
    console.error("[auctions DELETE] Error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete auction" },
      { status: 500 }
    );
  }
}
