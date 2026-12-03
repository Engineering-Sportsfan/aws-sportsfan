// app/api/flipLong/route.ts — FlipLONG Video Uploads in DynamoDB (RealTimeChat Table) & Firestore Dual-Write
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebaseAdmin";
import { docClient } from "@/lib/dynamodb";
import { TABLES, getFirestoreCollection } from "@/lib/tableNames";
import { dualWrite, dualDelete } from "@/lib/dualWrite";
import { QueryCommand, ScanCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import cloudinary from "@/lib/cloudinary";
import { notifyFlipLongVideoPublished } from "@/lib/notifications";

export const dynamic = "force-dynamic";

const VIDEO_FOLDER = "IndvsSl";
const ROOM_ID = "FLIPLONG#VIDEOS";

function slugifyTitle(title: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80) || "fliplong_video"
  );
}

function formatDuration(seconds?: number): string {
  if (!seconds || isNaN(seconds) || !isFinite(seconds) || seconds <= 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface UploadedMediaResult {
  url: string;
  thumbnailUrl: string;
  duration: string;
  durationSeconds: number;
  format: string;
  publicId: string;
}

// ─── Cloudinary Video Upload Helper ──────────────────────────────────────────
async function uploadVideoFile(file: File, title?: string): Promise<UploadedMediaResult> {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const baseName = title ? slugifyTitle(title) : "fliplong";
  const uploadResult = await new Promise<any>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: "video",
        asset_folder: VIDEO_FOLDER,
        public_id: `${baseName}_${Date.now()}`,
        display_name: title || baseName,
        overwrite: false,
      },
      (error, result) => {
        if (error) reject(error);
        else resolve(result);
      }
    );
    uploadStream.end(buffer);
  });

  const durationSec = uploadResult.duration ? Math.round(uploadResult.duration) : 0;
  const durationStr = formatDuration(durationSec);

  const deliveryUrl = cloudinary.url(uploadResult.public_id, {
    resource_type: "video",
    format: "mp4",
    transformation: [{ quality: "auto" }],
  }) || uploadResult.secure_url;

  const thumbnailUrl = cloudinary.url(uploadResult.public_id, {
    resource_type: "video",
    format: "jpg",
    transformation: [{ width: 400, height: 300, crop: "fill" }],
  }) || "";

  return {
    url: deliveryUrl,
    thumbnailUrl,
    duration: durationStr,
    durationSeconds: durationSec,
    format: uploadResult.format || "mp4",
    publicId: uploadResult.public_id,
  };
}

// ─── POST: Upload & Save FlipLong Video ───────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    let title: string | undefined;
    let description: string | string[] = "";
    let author: string | undefined;
    let userId: string | undefined;
    let email: string | undefined;
    let authorPhoto: string | undefined;
    let sport = "general";
    let isScheduled = false;
    let scheduledAt: number | undefined;
    let day: string | undefined;
    let time: string | undefined;
    let timeMs: number | undefined;
    let customDuration: string | undefined;

    let mediaResult: UploadedMediaResult | null = null;
    let existingUrl: string | undefined;
    let existingThumbnailUrl: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();

      title = (formData.get("title") as string) || undefined;
      const descRaw = formData.get("description") as string | null;
      if (descRaw) {
        try {
          description = JSON.parse(descRaw);
        } catch {
          description = descRaw;
        }
      }

      author = (formData.get("author") as string) || undefined;
      userId = (formData.get("userId") as string) || undefined;
      email = (formData.get("email") as string) || undefined;
      authorPhoto = (formData.get("authorPhoto") as string) || undefined;
      sport = (formData.get("sport") as string) || "general";

      const isScheduledStr = formData.get("isScheduled") as string | null;
      isScheduled = isScheduledStr === "true";

      const scheduledAtStr =
        (formData.get("scheduledAt") as string | null) ||
        (formData.get("scheduledTimeMs") as string | null);
      scheduledAt = scheduledAtStr ? Number(scheduledAtStr) : undefined;

      day = (formData.get("day") as string) || undefined;
      time = (formData.get("time") as string) || undefined;
      const timeMsStr = formData.get("timeMs") as string | null;
      timeMs = isScheduled && scheduledAt ? scheduledAt : timeMsStr ? Number(timeMsStr) : Date.now();
      customDuration = (formData.get("duration") as string | null) || undefined;

      existingUrl = (formData.get("videoUrl") as string | null) || (formData.get("url") as string | null) || undefined;
      existingThumbnailUrl = (formData.get("thumbnailUrl") as string | null) || undefined;

      const file = (formData.get("file") as File | null) || (formData.get("video") as File | null);
      if (file && file.size > 0) {
        mediaResult = await uploadVideoFile(file, title);
      }
    } else {
      const body = await req.json();
      ({
        title,
        description = "",
        author,
        userId,
        email,
        authorPhoto,
        sport = "general",
        duration: customDuration,
      } = body);

      existingUrl = body.videoUrl || body.url || body.mediaUrl;
      existingThumbnailUrl = body.thumbnailUrl;
      isScheduled = body.isScheduled === true || body.isScheduled === "true";
      scheduledAt = body.scheduledAt
        ? Number(body.scheduledAt)
        : body.scheduledTimeMs
          ? Number(body.scheduledTimeMs)
          : undefined;
      day = body.day;
      time = body.time;
      timeMs = isScheduled && scheduledAt ? scheduledAt : body.timeMs ? Number(body.timeMs) : Date.now();
    }

    if (!title || !title.trim()) {
      return NextResponse.json({ success: false, error: "Title is required" }, { status: 400 });
    }

    const finalUrl = mediaResult?.url || existingUrl || "";
    const finalThumbnail = mediaResult?.thumbnailUrl || existingThumbnailUrl || "";
    const finalDuration = customDuration || mediaResult?.duration || "0:00";
    const finalDurationSeconds = mediaResult?.durationSeconds || 0;

    const now = Date.now();
    const id = `vid_${now}_${Math.random().toString(36).substring(2, 9)}`;

    const newVideo = {
      id,
      videoId: id,
      title: title.trim(),
      description: typeof description === "string" ? description.trim().slice(0, 80) : description,
      url: finalUrl,
      mediaUrl: finalUrl,
      videoUrl: finalUrl,
      thumbnailUrl: finalThumbnail,
      duration: finalDuration,
      durationSeconds: finalDurationSeconds,
      format: mediaResult?.format || "mp4",
      publicId: mediaResult?.publicId || "",
      resourceType: "video",
      type: "VIDEO",
      badge: "VIDEO",
      sport: sport.toLowerCase(),
      author: (author && author.trim()) || "SportsFan",
      authorPhoto: authorPhoto || "",
      userId: userId || "",
      email: email || "",
      isScheduled,
      ...(scheduledAt ? { scheduledAt, scheduledTimeMs: scheduledAt } : {}),
      ...(day ? { day } : {}),
      ...(time ? { time } : {}),
      timeMs: timeMs || now,
      likes: 0,
      likeCount: 0,
      likedBy: [],
      createdAt: now,
      updatedAt: now,
    };

    const dynamoItem = {
      roomId: ROOM_ID,
      sk: `VIDEO#${now}#${id}`,
      entityId: `FLIPLONG#${id}`,
      contentId: `VIDEO#${id}`,
      ...newVideo,
    };

    // 1. Primary write to RealTimeChat + dual-write to Firestore flipLongVideos
    await dualWrite("flipLongVideos", id, TABLES.RealTimeChat, dynamoItem);

    // Notify all users of new video drop (if not future-scheduled)
    if (!isScheduled) {
      notifyFlipLongVideoPublished({
        videoId: id,
        videoTitle: title.trim(),
        authorName: (author && author.trim()) || "SportsFan",
        authorId: userId,
        sport,
      }).catch((notifErr) => {
        console.warn("Notice sending FlipLong video published notification:", notifErr);
      });
    }

    return NextResponse.json(
      {
        success: true,
        id,
        video: newVideo,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unexpected error uploading FlipLONG video";
    console.error("Error creating FlipLONG video:", error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

// ─── GET: List FlipLong Videos ────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10), 200);
    const includeScheduled = searchParams.get("includeScheduled") === "true";
    const scheduledOnly = searchParams.get("scheduledOnly") === "true";
    const userParam = (searchParams.get("userId") || searchParams.get("user") || "").trim().toLowerCase();
    const emailParam = (searchParams.get("email") || searchParams.get("userEmail") || "").trim().toLowerCase();
    const authorParam = (searchParams.get("author") || "").trim().toLowerCase();
    const search = searchParams.get("search")?.toLowerCase().trim();

    let videos: Array<Record<string, any>> = [];

    // 1. Query DynamoDB RealTimeChat table for roomId = FLIPLONG#VIDEOS
    try {
      const queryRes = await docClient.send(
        new QueryCommand({
          TableName: TABLES.RealTimeChat,
          KeyConditionExpression: "roomId = :r AND begins_with(sk, :skPrefix)",
          ExpressionAttributeValues: {
            ":r": ROOM_ID,
            ":skPrefix": "VIDEO#",
          },
          ScanIndexForward: false, // newest first
          Limit: 200,
        })
      );

      if (queryRes.Items && queryRes.Items.length > 0) {
        videos = queryRes.Items as Array<Record<string, any>>;
      }
    } catch (dynErr) {
      console.warn("DynamoDB flipLong query notice:", dynErr);
    }

    // 1b. Fallback scan if query is empty
    if (videos.length === 0) {
      try {
        const scanRes = await docClient.send(
          new ScanCommand({
            TableName: TABLES.RealTimeChat,
            FilterExpression: "roomId = :r OR begins_with(sk, :skPrefix) OR begins_with(entityId, :ePrefix)",
            ExpressionAttributeValues: {
              ":r": ROOM_ID,
              ":skPrefix": "VIDEO#",
              ":ePrefix": "FLIPLONG#",
            },
            Limit: 200,
          })
        );
        if (scanRes.Items && scanRes.Items.length > 0) {
          videos = scanRes.Items as Array<Record<string, any>>;
        }
      } catch (scanErr) {
        console.warn("DynamoDB flipLong scan notice:", scanErr);
      }
    }

    // 2. Fallback to Firebase Firestore if needed
    if (videos.length === 0 && db) {
      try {
        const snapshot = await db
          .collection(getFirestoreCollection("flipLongVideos"))
          .orderBy("createdAt", "desc")
          .limit(limit)
          .get();

        videos = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
      } catch (fbErr) {
        console.warn("Firestore flipLong fallback notice:", fbErr);
      }
    }

    const nowMs = Date.now();

    // 3. Process & Filter
    let filtered = videos.filter((item) => {
      const isSched = item.isScheduled === true || item.isScheduled === "true";
      const schedTime = Number(item.scheduledAt) || Number(item.scheduledTimeMs);

      if (scheduledOnly) {
        const isFutureSched = isSched || (schedTime && schedTime > nowMs);
        if (!isFutureSched || !schedTime || schedTime <= nowMs) {
          return false;
        }

        if (userParam || emailParam || authorParam) {
          const itemUserId = String(item.userId || "").toLowerCase();
          const itemEmail = String(item.email || "").toLowerCase();
          const itemAuthor = String(item.author || "").toLowerCase();
          const matches =
            (userParam && (itemUserId === userParam || itemEmail === userParam || itemAuthor === userParam)) ||
            (emailParam && (itemEmail === emailParam || itemUserId === emailParam)) ||
            (authorParam && itemAuthor === authorParam);
          if (!matches) return false;
        }

        return true;
      }

      if (!includeScheduled) {
        if (isSched || (schedTime && schedTime > 0)) {
          if (schedTime && schedTime > nowMs) {
            return false; // Future scheduled — hide from live feed
          }
        }
      }

      if (search && item.title) {
        if (!item.title.toLowerCase().includes(search)) return false;
      }

      return true;
    });

    if (scheduledOnly) {
      filtered.sort((a, b) => {
        const aTime = Number(a.scheduledAt || a.scheduledTimeMs || a.timeMs || 0);
        const bTime = Number(b.scheduledAt || b.scheduledTimeMs || b.timeMs || 0);
        return aTime - bTime;
      });
    } else {
      filtered.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    }

    const mappedVideos = filtered.slice(0, limit).map((v) => {
      const cleanId = v.id || v.videoId || (v.sk as string)?.replace(/^VIDEO#\d+#/, "") || "video";
      return {
        id: cleanId,
        videoId: cleanId,
        title: v.title || "Untitled Video",
        description: v.description || "",
        url: v.url || v.videoUrl || v.mediaUrl || "",
        mediaUrl: v.mediaUrl || v.url || v.videoUrl || "",
        videoUrl: v.videoUrl || v.url || v.mediaUrl || "",
        thumbnailUrl: v.thumbnailUrl || "",
        duration: v.duration || "0:00",
        durationSeconds: v.durationSeconds || 0,
        format: v.format || "mp4",
        resourceType: "video",
        type: "VIDEO",
        badge: "VIDEO",
        sport: v.sport || "general",
        author: v.author || "SportsFan",
        authorPhoto: v.authorPhoto || "",
        userId: v.userId || "",
        email: v.email || "",
        isScheduled: v.isScheduled === true || v.isScheduled === "true",
        scheduledAt: v.scheduledAt,
        scheduledTimeMs: v.scheduledTimeMs,
        day: v.day,
        time: v.time,
        timeMs: v.timeMs || v.createdAt,
        likes: Number(v.likes || v.likeCount || 0),
        likeCount: Number(v.likeCount || v.likes || 0),
        likedBy: Array.isArray(v.likedBy) ? v.likedBy : [],
        createdAt: v.createdAt ? new Date(v.createdAt).toISOString() : new Date().toISOString(),
        createdAtMs: v.createdAt || Date.now(),
        sk: v.sk,
        roomId: v.roomId || ROOM_ID,
      };
    });

    // Deduplicate mapped videos by clean ID and URL
    const seenIds = new Set<string>();
    const seenUrls = new Set<string>();
    const deduplicatedVideos: typeof mappedVideos = [];

    for (const item of mappedVideos) {
      const idKey = (item.id || "").toLowerCase().trim();
      const rawUrl = (item.url || "").split("?")[0].replace(/\/v\d+\//, "/").toLowerCase().trim();

      if (idKey && seenIds.has(idKey)) continue;
      if (rawUrl && seenUrls.has(rawUrl)) continue;

      if (idKey) seenIds.add(idKey);
      if (rawUrl) seenUrls.add(rawUrl);
      deduplicatedVideos.push(item);
    }

    const cacheHeader =
      scheduledOnly || includeScheduled
        ? "private, no-store"
        : "public, s-maxage=60, stale-while-revalidate=300";

    return NextResponse.json(
      {
        success: true,
        videos: deduplicatedVideos,
        mediaFiles: deduplicatedVideos,
        totalCount: deduplicatedVideos.length,
      },
      { headers: { "Cache-Control": cacheHeader } }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unexpected error fetching FlipLONG videos";
    console.error("Error fetching FlipLONG videos:", error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

// ─── Helper to extract Cloudinary publicId from URL ─────────────────────────
function extractCloudinaryPublicId(url?: string): string | null {
  if (!url || !url.includes("cloudinary.com")) return null;
  try {
    const cleanUrl = url.split("?")[0].split("#")[0];
    const match = cleanUrl.match(/\/upload\/(?:v\d+\/)?(.+?)(\.[a-zA-Z0-9]+)?$/);
    if (match && match[1]) {
      return match[1];
    }
  } catch {}
  return null;
}

// ─── DELETE: Delete a FlipLong Video ──────────────────────────────────────────
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id") || searchParams.get("videoId");
    let urlParam = searchParams.get("url") || searchParams.get("videoUrl") || searchParams.get("mediaUrl");
    let publicIdParam = searchParams.get("publicId");
    let isMasterPublished =
      searchParams.get("publishedMaster") === "true" ||
      searchParams.get("isMasterPublished") === "true";

    if (!id && !urlParam && !publicIdParam) {
      try {
        const body = await req.json();
        id = body.id || body.videoId;
        urlParam = body.url || body.videoUrl || body.mediaUrl;
        publicIdParam = body.publicId;
        if (body.publishedMaster !== undefined) {
          isMasterPublished = Boolean(body.publishedMaster);
        } else if (body.isMasterPublished !== undefined) {
          isMasterPublished = Boolean(body.isMasterPublished);
        }
      } catch {
        // Body was empty or non-JSON
      }
    }

    if (!id && !urlParam && !publicIdParam) {
      return NextResponse.json({ success: false, error: "Video ID or URL is required" }, { status: 400 });
    }

    const publicIdsToDestroy = new Set<string>();
    if (publicIdParam) publicIdsToDestroy.add(publicIdParam);

    if (id && id.includes("/")) {
      publicIdsToDestroy.add(id);
    }
    if (urlParam) {
      const pId = extractCloudinaryPublicId(urlParam);
      if (pId) publicIdsToDestroy.add(pId);
    }

    const cleanId = (id || "").replace(/^(VIDEO|FLIPLONG)#/, "").trim();

    // 0. Delete from Flipline_Videos AI pipeline DynamoDB tables (removes unposted processed video, reels & highlights)
    if (cleanId) {
      const pipelineTables = ["Flipline_Videos", "Flipline_Videos_dev", "Flipline_Videos_release"];
      for (const pTable of pipelineTables) {
        try {
          await docClient.send(
            new DeleteCommand({
              TableName: pTable,
              Key: { video_id: cleanId },
            })
          );
        } catch (dynErr) {
          // Soft warn to prevent breaking if table does not exist in environment
          console.warn(`DynamoDB ${pTable} pipeline delete notice:`, dynErr);
        }
      }
    }

    // 1. Delete from DynamoDB RealTimeChat table (only if master video was NOT published)
    if (!isMasterPublished) {
      try {
        const qRes = await docClient.send(
          new QueryCommand({
            TableName: TABLES.RealTimeChat,
            KeyConditionExpression: "roomId = :r AND begins_with(sk, :skPrefix)",
            ExpressionAttributeValues: {
              ":r": ROOM_ID,
              ":skPrefix": "VIDEO#",
            },
          })
        );

        if (qRes.Items && qRes.Items.length > 0) {
          for (const item of qRes.Items) {
            const itemCleanId = (item.id || item.videoId || (item.sk as string)?.replace(/^VIDEO#\d+#/, "") || "").trim();
            const itemUrl = item.url || item.videoUrl || item.mediaUrl || "";
            const isMatch =
              (cleanId && (itemCleanId === cleanId || item.id === cleanId || item.videoId === cleanId || (item.sk as string)?.includes(cleanId))) ||
              (urlParam && itemUrl === urlParam) ||
              (cleanId && itemUrl && itemUrl.includes(cleanId));

            if (isMatch) {
              if (item.publicId) publicIdsToDestroy.add(item.publicId);
              const pId = extractCloudinaryPublicId(itemUrl);
              if (pId) publicIdsToDestroy.add(pId);

              await docClient.send(
                new DeleteCommand({
                  TableName: TABLES.RealTimeChat,
                  Key: {
                    roomId: ROOM_ID,
                    sk: item.sk,
                  },
                })
              );
            }
          }
        }
      } catch (dynErr) {
        console.warn("DynamoDB flipLong delete notice:", dynErr);
      }
    }

    // 2. Delete from Firestore flipLongVideos (only if master video was NOT published)
    if (db && !isMasterPublished) {
      try {
        if (cleanId) {
          const docRef = db.collection(getFirestoreCollection("flipLongVideos")).doc(cleanId);
          const docSnap = await docRef.get();
          if (docSnap.exists) {
            const data = docSnap.data();
            if (data?.publicId) publicIdsToDestroy.add(data.publicId);
            const pId = extractCloudinaryPublicId(data?.url || data?.videoUrl || data?.mediaUrl);
            if (pId) publicIdsToDestroy.add(pId);
            await docRef.delete();
          }
        }

        if (urlParam) {
          const querySnap = await db
            .collection(getFirestoreCollection("flipLongVideos"))
            .where("url", "==", urlParam)
            .get();
          for (const doc of querySnap.docs) {
            await doc.ref.delete();
          }
        }
      } catch (fbErr) {
        console.warn("Firestore flipLong delete notice:", fbErr);
      }
    }

    // 3. Delete from Cloudinary (both video and image formats to clean up thumbnails/clips)
    if (!isMasterPublished) {
      for (const pId of publicIdsToDestroy) {
        try {
          await cloudinary.uploader.destroy(pId, { resource_type: "video" });
          if (!pId.startsWith("IndvsSl/")) {
            await cloudinary.uploader.destroy(`IndvsSl/${pId}`, { resource_type: "video" });
          }
          await cloudinary.uploader.destroy(pId, { resource_type: "image" });
        } catch (cErr) {
          console.warn("Cloudinary delete notice for publicId:", pId, cErr);
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: isMasterPublished
        ? "Unposted pipeline video & reels cleared while preserving published master video"
        : "Video and unposted reels deleted successfully from all database stores",
      id: cleanId || urlParam,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unexpected error deleting FlipLONG video";
    console.error("Error deleting FlipLONG video:", error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

// ─── PUT / PATCH: Update an Existing FlipLong Video ──────────────────────────
export async function PUT(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    let id: string | undefined;
    let title: string | undefined;
    let description: string | string[] | undefined;
    let author: string | undefined;
    let userId: string | undefined;
    let email: string | undefined;
    let authorPhoto: string | undefined;
    let sport: string | undefined;
    let isScheduled: boolean | undefined;
    let scheduledAt: number | undefined;
    let day: string | undefined;
    let time: string | undefined;
    let timeMs: number | undefined;
    let customDuration: string | undefined;

    let mediaResult: UploadedMediaResult | null = null;
    let videoUrl: string | undefined;
    let thumbnailUrl: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      id = (formData.get("id") as string) || (formData.get("videoId") as string) || undefined;
      title = (formData.get("title") as string) || undefined;

      const descRaw = formData.get("description") as string | null;
      if (descRaw !== null) {
        try {
          description = JSON.parse(descRaw);
        } catch {
          description = descRaw;
        }
      }

      author = (formData.get("author") as string) || undefined;
      userId = (formData.get("userId") as string) || undefined;
      email = (formData.get("email") as string) || undefined;
      authorPhoto = (formData.get("authorPhoto") as string) || undefined;
      sport = (formData.get("sport") as string) || undefined;

      const isScheduledStr = formData.get("isScheduled") as string | null;
      if (isScheduledStr !== null) {
        isScheduled = isScheduledStr === "true";
      }

      const scheduledAtStr =
        (formData.get("scheduledAt") as string | null) ||
        (formData.get("scheduledTimeMs") as string | null);
      if (scheduledAtStr) scheduledAt = Number(scheduledAtStr);

      day = (formData.get("day") as string) || undefined;
      time = (formData.get("time") as string) || undefined;
      const timeMsStr = formData.get("timeMs") as string | null;
      if (timeMsStr) timeMs = Number(timeMsStr);

      customDuration = (formData.get("duration") as string | null) || undefined;
      videoUrl = (formData.get("videoUrl") as string | null) || (formData.get("url") as string | null) || undefined;
      thumbnailUrl = (formData.get("thumbnailUrl") as string | null) || undefined;

      const file = (formData.get("file") as File | null) || (formData.get("video") as File | null);
      if (file && file.size > 0) {
        mediaResult = await uploadVideoFile(file, title);
      }
    } else {
      const body = await req.json();
      id = body.id || body.videoId;
      title = body.title;
      description = body.description;
      author = body.author;
      userId = body.userId;
      email = body.email;
      authorPhoto = body.authorPhoto;
      sport = body.sport;
      customDuration = body.duration;
      videoUrl = body.videoUrl || body.url || body.mediaUrl;
      thumbnailUrl = body.thumbnailUrl;
      if (body.isScheduled !== undefined) {
        isScheduled = body.isScheduled === true || body.isScheduled === "true";
      }
      if (body.scheduledAt || body.scheduledTimeMs) {
        scheduledAt = Number(body.scheduledAt || body.scheduledTimeMs);
      }
      day = body.day;
      time = body.time;
      if (body.timeMs) timeMs = Number(body.timeMs);
    }

    if (!id) {
      return NextResponse.json({ success: false, error: "Video ID is required for update" }, { status: 400 });
    }

    const cleanId = id.replace(/^(VIDEO|FLIPLONG)#/, "").trim();

    // 1. Fetch existing item from DynamoDB
    let existingItem: any = null;
    let existingSk: string | null = null;

    try {
      const qRes = await docClient.send(
        new QueryCommand({
          TableName: TABLES.RealTimeChat,
          KeyConditionExpression: "roomId = :r AND begins_with(sk, :skPrefix)",
          ExpressionAttributeValues: {
            ":r": ROOM_ID,
            ":skPrefix": "VIDEO#",
          },
        })
      );

      if (qRes.Items && qRes.Items.length > 0) {
        for (const it of qRes.Items) {
          if (it.id === cleanId || it.videoId === cleanId || (it.sk as string)?.includes(cleanId)) {
            existingItem = it;
            existingSk = it.sk;
            break;
          }
        }
      }
    } catch (dynErr) {
      console.warn("DynamoDB flipLong update fetch notice:", dynErr);
    }

    // Fallback to Firestore if needed
    if (!existingItem && db) {
      try {
        const docSnap = await db.collection(getFirestoreCollection("flipLongVideos")).doc(cleanId).get();
        if (docSnap.exists) {
          existingItem = { id: docSnap.id, ...docSnap.data() };
        }
      } catch (fbErr) {
        console.warn("Firestore flipLong update fetch notice:", fbErr);
      }
    }

    if (!existingItem) {
      return NextResponse.json({ success: false, error: "Video not found" }, { status: 404 });
    }

    const now = Date.now();
    const finalUrl = mediaResult?.url || videoUrl || existingItem.url || existingItem.videoUrl || "";
    const finalThumbnail = mediaResult?.thumbnailUrl || thumbnailUrl || existingItem.thumbnailUrl || "";
    const finalDuration = customDuration || mediaResult?.duration || existingItem.duration || "0:00";
    const finalDurationSeconds = mediaResult?.durationSeconds || existingItem.durationSeconds || 0;

    const resolvedScheduledAt = scheduledAt !== undefined ? scheduledAt : existingItem.scheduledAt;
    const resolvedIsScheduled = isScheduled !== undefined ? isScheduled : existingItem.isScheduled;

    const updatedVideo = {
      ...existingItem,
      id: cleanId,
      videoId: cleanId,
      title: title !== undefined ? title.trim() : existingItem.title,
      description:
        description !== undefined
          ? typeof description === "string"
            ? description.trim().slice(0, 80)
            : description
          : existingItem.description,
      url: finalUrl,
      mediaUrl: finalUrl,
      videoUrl: finalUrl,
      thumbnailUrl: finalThumbnail,
      duration: finalDuration,
      durationSeconds: finalDurationSeconds,
      format: mediaResult?.format || existingItem.format || "mp4",
      sport: sport !== undefined ? sport.toLowerCase() : existingItem.sport || "general",
      author: author !== undefined ? author.trim() : existingItem.author,
      authorPhoto: authorPhoto !== undefined ? authorPhoto : existingItem.authorPhoto,
      userId: userId !== undefined ? userId : existingItem.userId,
      email: email !== undefined ? email : existingItem.email,
      isScheduled: resolvedIsScheduled,
      ...(resolvedScheduledAt ? { scheduledAt: resolvedScheduledAt, scheduledTimeMs: resolvedScheduledAt } : {}),
      ...(day !== undefined ? { day } : existingItem.day ? { day: existingItem.day } : {}),
      ...(time !== undefined ? { time } : existingItem.time ? { time: existingItem.time } : {}),
      timeMs: timeMs !== undefined ? timeMs : existingItem.timeMs || now,
      updatedAt: now,
    };

    const targetSk = existingSk || existingItem.sk || `VIDEO#${existingItem.createdAt || now}#${cleanId}`;

    const dynamoItem = {
      roomId: ROOM_ID,
      sk: targetSk,
      entityId: `FLIPLONG#${cleanId}`,
      contentId: `VIDEO#${cleanId}`,
      ...updatedVideo,
    };

    await dualWrite("flipLongVideos", cleanId, TABLES.RealTimeChat, dynamoItem);

    return NextResponse.json({
      success: true,
      message: "FlipLONG video updated successfully",
      video: updatedVideo,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unexpected error updating FlipLONG video";
    console.error("Error updating FlipLONG video:", error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export const PATCH = PUT;

