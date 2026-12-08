import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/getUser";
import { docClient } from "@/lib/dynamodb";
import { TABLES } from "@/lib/tableNames";
import { cacheService } from "@/lib/cacheService";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";

export const dynamic = "force-dynamic";

type RoomTypeCounts = {
  post: number;
  debate: number;
  prediction: number;
  trivia: number;
  battle: number;
};

type RoomSummary = {
  counts: RoomTypeCounts;
  matchEndAt: number | null;
};

const SUMMARY_CACHE_TTL_SECONDS = 30;

function extractMsgId(item: any, cRoomId: string): string {
  if (item.msgId && typeof item.msgId === "string" && item.msgId.trim()) return item.msgId.trim();
  if (item.id && typeof item.id === "string" && item.id.trim()) return item.id.trim();
  if (item.chatId && typeof item.chatId === "string" && item.chatId.trim()) return item.chatId.trim();
  if (typeof item.sk === "string") {
    const raw = item.sk.replace(/^MSG#/, "");
    const parts = raw.split("#");
    const cRoom = cRoomId.replace(/^ROOM#/, "");
    const meaningful = parts.filter((p: string) => p && p !== cRoom && p !== `ROOM#${cRoom}` && !/^\d{10,}$/.test(p));
    if (meaningful.length > 0) return meaningful[meaningful.length - 1];
    const nonTs = parts.filter((p: string) => !/^\d{10,}$/.test(p));
    if (nonTs.length > 0) return nonTs[nonTs.length - 1];
    return parts[parts.length - 1] || item.sk;
  }
  return item.createdAt ? `msg_${item.createdAt}` : "";
}

async function getRoomSummary(roomId: string): Promise<RoomSummary> {
  const cleanRoomId = (roomId || "").replace(/^ROOM#/, "");
  const cacheKey = `roar:room:summary:v1:${cleanRoomId}`;
  const cached = await cacheService.get<RoomSummary>(cacheKey);
  if (cached) return cached;

  const counts: RoomTypeCounts = { post: 0, debate: 0, prediction: 0, trivia: 0, battle: 0 };
  const countedIds = new Set<string>();
  let latestPredLiveTs = -1;
  let matchEndAt: number | null = null;

  const candidates = Array.from(new Set([`ROOM#${cleanRoomId}`, cleanRoomId]));
  for (const cand of candidates) {
    try {
      const res = await docClient.send(
        new QueryCommand({
          TableName: TABLES.RealTimeChat,
          KeyConditionExpression: "roomId = :r AND begins_with(sk, :mPrefix)",
          ExpressionAttributeValues: {
            ":r": cand,
            ":mPrefix": "MSG#",
          },
          ProjectionExpression: "sk, msgId, id, chatId, #t, postType, matchEndAt, createdAt",
          ExpressionAttributeNames: { "#t": "type" },
          ScanIndexForward: false,
          Limit: 200,
        })
      );

      for (const item of res.Items || []) {
        const mId = extractMsgId(item, cleanRoomId);
        if (mId && !countedIds.has(mId)) {
          countedIds.add(mId);
          const t = String(item.type || item.postType || "post").toLowerCase().trim();
          if (t === "debate") counts.debate++;
          else if (t === "prediction" || t === "predictions_live") counts.prediction++;
          else if (t === "trivia" || t === "quiz") counts.trivia++;
          else if (t === "battle") counts.battle++;
          else counts.post++;
        }

        if (item.type === "predictions_live" && item.matchEndAt != null) {
          const ts = Number(item.createdAt ?? 0);
          if (ts >= latestPredLiveTs) {
            latestPredLiveTs = ts;
            matchEndAt = Number(item.matchEndAt);
          }
        }
      }
    } catch {
      // skip missing candidate
    }
  }

  const summary: RoomSummary = { counts, matchEndAt };
  await cacheService.set(cacheKey, summary, SUMMARY_CACHE_TTL_SECONDS);
  return summary;
}

export async function POST(req: NextRequest) {
  try {
    const user = await getUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const roomIds: string[] = Array.isArray(body?.roomIds)
      ? Array.from(new Set<string>(body.roomIds.map((id: any) => String(id || "").trim()).filter(Boolean))).slice(0, 50)
      : [];

    if (roomIds.length === 0) {
      return NextResponse.json({ success: true, rooms: {} });
    }

    const entries = await Promise.all(
      roomIds.map(async (id) => [id, await getRoomSummary(id)] as const)
    );

    return NextResponse.json(
      { success: true, rooms: Object.fromEntries(entries) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to load room summaries";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
