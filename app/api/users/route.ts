import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebaseAdmin";
import { docClient } from "@/lib/dynamodb";
import { TABLES } from "@/lib/tableNames";
import { cacheService } from "@/lib/cacheService";
import { ScanCommand, UpdateCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";

export const dynamic = "force-dynamic";

const USERS_CACHE_TTL_SECONDS = 120;
const USERS_VERSION_KEY = "users:cache:ver";
const usersInflight = new Map<string, Promise<any[]>>();

async function getUsersCacheVersion(): Promise<string> {
  const ver = await cacheService.get<string | number>(USERS_VERSION_KEY);
  return ver ? String(ver) : "1";
}

async function invalidateUsersCache(): Promise<void> {
  await cacheService.set(USERS_VERSION_KEY, String(Date.now()));
}

function parseTimestamp(val: any): number | null {
  if (val === null || val === undefined || val === "") return null;

  // 1. If it's a Firestore Timestamp object with toDate() or _seconds
  if (typeof val === "object") {
    if (typeof val.toDate === "function") {
      try {
        const d = val.toDate();
        if (d instanceof Date && !isNaN(d.getTime())) return d.getTime();
      } catch {}
    }
    if (typeof val._seconds === "number") {
      return val._seconds * 1000 + Math.floor((val._nanoseconds || 0) / 1000000);
    }
    if (typeof val.seconds === "number") {
      return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1000000);
    }
  }

  // 2. If it's a number
  if (typeof val === "number") {
    if (isNaN(val) || val <= 0) return null;
    const ms = val < 10000000000 ? val * 1000 : val;
    // Discard corrupt future timestamps beyond 1 day from now
    if (ms > Date.now() + 86400000) return null;
    return ms;
  }

  // 3. If it's a string
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed || trimmed === "null" || trimmed === "undefined" || trimmed === "0") return null;

    const num = Number(trimmed);
    if (!isNaN(num) && num > 0) {
      const ms = num < 10000000000 ? num * 1000 : num;
      if (ms > Date.now() + 86400000) return null;
      return ms;
    }

    const parsed = Date.parse(trimmed);
    if (!isNaN(parsed) && parsed > 0) {
      if (parsed > Date.now() + 86400000) return null;
      return parsed;
    }
  }

  return null;
}

function resolveUserCreatedAt(u: any): number | null {
  const candidates = [
    u.createdAt,
    u.registeredAt,
    u.joinedAt,
    u.created,
    u.creationTime,
    u.timestamp,
  ];

  for (const cand of candidates) {
    const parsed = parseTimestamp(cand);
    if (parsed) return parsed;
  }

  // Check if sk is USER#<timestamp>
  if (typeof u.sk === "string" && u.sk.startsWith("USER#")) {
    const rest = u.sk.replace(/^USER#/, "");
    if (rest !== "META") {
      const parsed = parseTimestamp(rest);
      if (parsed) return parsed;
    }
  }

  // Fallback to lastLoginAt or updatedAt if available as past timestamp
  const fallback = parseTimestamp(u.lastLoginAt) || parseTimestamp(u.updatedAt);
  if (fallback) return fallback;

  return null;
}

function resolveUserLastLoginAt(u: any, resolvedCreatedAt: number | null): number | null {
  const candidates = [
    u.lastLoginAt,
    u.lastLogin,
    u.lastActive,
    u.lastActiveAt,
    u.updatedAt,
  ];

  for (const cand of candidates) {
    const parsed = parseTimestamp(cand);
    if (parsed) return parsed;
  }

  return resolvedCreatedAt;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const skipCache = searchParams.get("fresh") === "true" || searchParams.get("noCache") === "true";
    const ver = await getUsersCacheVersion();
    const cacheKey = `users:list:v1:${ver}`;

    let users: any[] | null = skipCache ? null : await cacheService.get<any[]>(cacheKey);
    if (!users) {
      const existingInflight = !skipCache ? usersInflight.get(cacheKey) : undefined;
      if (existingInflight) {
        users = await existingInflight;
      } else {
        const buildUsers = async () => {
    // 1. Scan DynamoDB IdentityAndAccess with full pagination
    let rawItems: any[] = [];
    let lastEvaluatedKey: Record<string, any> | undefined = undefined;

    try {
      do {
        const scanRes: any = await docClient.send(
          new ScanCommand({
            TableName: TABLES.IdentityAndAccess,
            FilterExpression: "begins_with(entityId, :prefix) AND begins_with(sk, :skPrefix)",
            ExpressionAttributeValues: {
              ":prefix": "USER#",
              ":skPrefix": "USER#",
            },
            ExclusiveStartKey: lastEvaluatedKey,
          })
        );
        if (scanRes.Items && scanRes.Items.length > 0) {
          rawItems.push(...scanRes.Items);
        }
        lastEvaluatedKey = scanRes.LastEvaluatedKey;
      } while (lastEvaluatedKey);
    } catch (err: any) {
      console.warn("DynamoDB users scan notice:", err?.message || err);
    }

    // 2. Fetch from Firebase for fallback & merging
    let firestoreUsers: any[] = [];
    try {
      const snap = await db.collection("users").get();
      firestoreUsers = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
      }));
    } catch (err: any) {
      console.warn("Firebase users fallback notice:", err?.message || err);
    }

    // 3. Consolidate and deduplicate users by canonical email
    const usersMap = new Map<string, any>();

    // Process DynamoDB users
    for (const item of rawItems) {
      const entityId = String(item.entityId || "");
      if (entityId.startsWith("OTP#") || entityId.startsWith("PREF#")) continue;

      let email = (item.email || entityId.replace(/^USER#/, "")).trim().toLowerCase();
      if (!email || !email.includes("@")) continue;

      const existing = usersMap.get(email);
      // Prefer canonical sk: USER#META record over timestamp records
      if (!existing) {
        usersMap.set(email, { ...item, email });
      } else if (item.sk === "USER#META") {
        const merged = { ...existing };
        for (const [k, v] of Object.entries(item)) {
          if (v !== undefined && v !== null && v !== "") {
            merged[k] = v;
          }
        }
        usersMap.set(email, merged);
      } else {
        // Merge attributes if missing
        usersMap.set(email, {
          ...item,
          ...existing,
          email,
        });
      }
    }

    // Merge any Firestore users that might have additional fields
    for (const fsUser of firestoreUsers) {
      let email = (fsUser.email || fsUser.id || "").trim().toLowerCase();
      if (!email || !email.includes("@")) continue;

      const existing = usersMap.get(email);
      if (!existing) {
        usersMap.set(email, {
          ...fsUser,
          email,
        });
      } else {
        // Merge any extra metadata
        if (!existing.avatar && fsUser.avatar) existing.avatar = fsUser.avatar;
        if (!existing.firstName && fsUser.firstName) existing.firstName = fsUser.firstName;
        if (!existing.lastName && fsUser.lastName) existing.lastName = fsUser.lastName;
        if (!existing.createdAt && fsUser.createdAt) existing.createdAt = fsUser.createdAt;
        if (!existing.lastLoginAt && fsUser.lastLoginAt) existing.lastLoginAt = fsUser.lastLoginAt;
        if (!existing.updatedAt && fsUser.updatedAt) existing.updatedAt = fsUser.updatedAt;
        if (existing.onboardingCompleted === undefined && fsUser.onboardingCompleted !== undefined) existing.onboardingCompleted = fsUser.onboardingCompleted;
        if (existing.isOnboarded === undefined && fsUser.isOnboarded !== undefined) existing.isOnboarded = fsUser.isOnboarded;
        if (!existing.onboardingCompletedAt && fsUser.onboardingCompletedAt) existing.onboardingCompletedAt = fsUser.onboardingCompletedAt;
        if ((!existing.sports || existing.sports.length === 0) && fsUser.sports) existing.sports = fsUser.sports;
        if ((!existing.followEntities || existing.followEntities.length === 0) && fsUser.followEntities) existing.followEntities = fsUser.followEntities;
        if ((!existing.engagementPrefs || existing.engagementPrefs.length === 0) && fsUser.engagementPrefs) existing.engagementPrefs = fsUser.engagementPrefs;
        if (!existing.requestedSport && fsUser.requestedSport) existing.requestedSport = fsUser.requestedSport;
        if (!existing.username && fsUser.username) existing.username = fsUser.username;
        if (!existing.userName && fsUser.userName) existing.userName = fsUser.userName;
        if (!existing.handle && fsUser.handle) existing.handle = fsUser.handle;
      }
    }

    // 4. Format user list with Auth Method (Google vs Email/Password) and timestamps
    const users = Array.from(usersMap.values()).map(u => {
      const hasGoogle = !!(u.authProviders?.google || u.provider === "google" || u.googleId);
      const hasPassword = !!(u.authProviders?.emailPassword || u.password);

      let authMethod = "Email & Password";
      if (hasGoogle && hasPassword) {
        authMethod = "Google + Password";
      } else if (hasGoogle) {
        authMethod = "Google";
      } else if (hasPassword) {
        authMethod = "Email & Password";
      }

      const resolvedAvatar = u.avatarUrl || u.avatar || u.photoURL || u.picture || u.image || "";
      const resolvedCreatedAt = resolveUserCreatedAt(u);
      const resolvedLastLoginAt = resolveUserLastLoginAt(u, resolvedCreatedAt);

      const isOnboarded = !!(
        u.onboardingCompleted === true ||
        u.isOnboarded === true ||
        u.hasCompletedOnboarding === true ||
        (Array.isArray(u.sports) && u.sports.length > 0)
      );

      const resolvedOnboardedAt = parseTimestamp(u.onboardingCompletedAt) || (isOnboarded ? resolvedCreatedAt : null);

      return {
        email: u.email,
        userId: u.userId || u.uid || u.email.replace(/[^a-zA-Z0-9]/g, "_"),
        username: u.username || u.userName || u.handle || "",
        userName: u.userName || u.username || u.handle || "",
        handle: u.handle || u.username || "",
        firstName: u.firstName || "",
        lastName: u.lastName || "",
        name: `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.name || u.userName || u.username || u.email.split("@")[0],
        phone: u.phone || u.phoneNumber || u.mobile || u.contactNumber || u.phone_number || "",
        avatar: resolvedAvatar,
        avatarUrl: resolvedAvatar,
        photoURL: resolvedAvatar,
        picture: resolvedAvatar,
        image: resolvedAvatar,
        role: u.role || "user",
        status: u.status || "active",
        authMethod,
        isVerified: u.isVerified !== false,
        totalPoints: u.totalPoints || 0,
        createdAt: resolvedCreatedAt,
        lastLoginAt: resolvedLastLoginAt,
        onboardingCompleted: isOnboarded,
        onboardingCompletedAt: resolvedOnboardedAt,
        sports: Array.isArray(u.sports) ? u.sports : [],
        followEntities: Array.isArray(u.followEntities) ? u.followEntities : [],
        engagementPrefs: Array.isArray(u.engagementPrefs) ? u.engagementPrefs : [],
        requestedSport: u.requestedSport || null,
      };
    });

    // 5. Sort: Most recent signups at the top (with valid past timestamps first, then lastLoginAt)
    users.sort((a, b) => {
      const timeB = b.createdAt || 0;
      const timeA = a.createdAt || 0;
      if (timeB !== timeA) return timeB - timeA;
      return (b.lastLoginAt || 0) - (a.lastLoginAt || 0);
    });

    return users;
        };

        const runPromise = buildUsers();
        if (!skipCache) {
          usersInflight.set(cacheKey, runPromise);
        }
        try {
          users = await runPromise;
        } finally {
          usersInflight.delete(cacheKey);
        }
        await cacheService.set(cacheKey, users, USERS_CACHE_TTL_SECONDS);
      }
    }

    if (searchParams.get("format") === "csv") {
      const escapeCsv = (val: any) => {
        if (val === null || val === undefined) return '""';
        const str = String(val).replace(/"/g, '""');
        return `"${str}"`;
      };

      const rows = [
        ["Name", "Email", "Phone Number", "Username", "Role", "Auth Method", "Created Date"].join(","),
        ...users.map(u => [
          escapeCsv(u.name),
          escapeCsv(u.email),
          escapeCsv(u.phone || "N/A"),
          escapeCsv(u.username),
          escapeCsv(u.role),
          escapeCsv(u.authMethod),
          escapeCsv(u.createdAt ? new Date(u.createdAt).toISOString().split("T")[0] : "N/A"),
        ].join(","))
      ];

      return new NextResponse(rows.join("\r\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="users_export.csv"',
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json(
      { users, total: users.length },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error: unknown) {
    console.error("GET /api/users error:", error);
    const msg = error instanceof Error ? error.message : "Failed to fetch users";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { email, status, role } = await req.json();
    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    const now = Date.now();

    // 1. Update in DynamoDB (IdentityAndAccess)
    const updateExpressions: string[] = ["#updatedAt = :updatedAt"];
    const exprAttrNames: Record<string, string> = { "#updatedAt": "updatedAt" };
    const exprAttrValues: Record<string, unknown> = { ":updatedAt": now };

    if (status !== undefined) {
      updateExpressions.push("#status = :status");
      exprAttrNames["#status"] = "status";
      exprAttrValues[":status"] = status;
    }
    if (role !== undefined) {
      updateExpressions.push("#role = :role");
      exprAttrNames["#role"] = "role";
      exprAttrValues[":role"] = role;
    }

    try {
      await docClient.send(
        new UpdateCommand({
          TableName: TABLES.IdentityAndAccess,
          Key: {
            entityId: `USER#${cleanEmail}`,
            sk: "USER#META",
          },
          UpdateExpression: `SET ${updateExpressions.join(", ")}`,
          ExpressionAttributeNames: exprAttrNames,
          ExpressionAttributeValues: exprAttrValues,
        })
      );
    } catch (dynamoErr) {
      console.warn("DynamoDB PATCH user update notice:", dynamoErr);
    }

    // 2. Dual-Write Sync to Firebase
    try {
      await db.collection("users").doc(cleanEmail).set(
        {
          ...(status !== undefined && { status }),
          ...(role !== undefined && { role }),
          updatedAt: now,
        },
        { merge: true }
      );
    } catch (fbErr) {
      console.warn("Firebase PATCH user sync notice:", fbErr);
    }

    await invalidateUsersCache();

    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    console.error("PATCH /api/users error:", error);
    const msg = error instanceof Error ? error.message : "Failed to update user";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { email } = await req.json();

    if (!email) {
      return NextResponse.json({ error: "Email required" }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Delete from DynamoDB (IdentityAndAccess)
    try {
      await docClient.send(
        new DeleteCommand({
          TableName: TABLES.IdentityAndAccess,
          Key: {
            entityId: `USER#${cleanEmail}`,
            sk: "USER#META",
          },
        })
      );
      await docClient.send(
        new DeleteCommand({
          TableName: TABLES.IdentityAndAccess,
          Key: {
            entityId: `OTP#${cleanEmail}`,
            sk: "OTP#ACTIVE",
          },
        })
      );
    } catch (dynamoErr) {
      console.warn("DynamoDB user delete notice:", dynamoErr);
    }

    // 2. Delete Sync to Firebase
    try {
      await db.collection("users").doc(cleanEmail).delete();
      await db.collection("otps").doc(cleanEmail).delete();
    } catch (fbErr) {
      console.warn("Firebase user delete notice:", fbErr);
    }

    await invalidateUsersCache();

    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    console.error("DELETE /api/users error:", error);
    const msg = error instanceof Error ? error.message : "Failed to delete user";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}