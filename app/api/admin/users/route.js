import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requireAdmin, isAdminUser, normalizePlan } from "@/lib/admin";
import { toObjectId } from "@/lib/projectAccess";
import { USERS_COLLECTION } from "@/models/User";
import { PROJECTS_COLLECTION } from "@/models/Project";

export const dynamic = "force-dynamic";

function json(body, status) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function publicAdminUser(user, projectCount) {
  return {
    id: String(user._id),
    email: user.email || "",
    name: user.name || "",
    role: user.role || "client",
    plan: normalizePlan(user.plan),
    isAdmin: isAdminUser(user),
    projectCount,
    createdAt: user.createdAt || null,
  };
}

async function listUsers(request) {
  try {
    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");

    const auth = await requireAdmin(request, db);
    if (!auth.ok) {
      return json({ success: false, error: auth.error }, auth.status);
    }

    const [users, counts] = await Promise.all([
      db
        .collection(USERS_COLLECTION)
        .find({}, { projection: { password: 0 } })
        .sort({ createdAt: -1 })
        .toArray(),
      db
        .collection(PROJECTS_COLLECTION)
        .aggregate([
          { $match: { status: { $ne: "archived" } } },
          {
            $project: {
              owner: {
                $cond: [
                  { $ifNull: ["$ownerId", false] },
                  "$ownerId",
                  { $ifNull: ["$userId", null] },
                ],
              },
            },
          },
          { $group: { _id: "$owner", count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

    const countByOwner = new Map();
    let activeProjects = 0;

    counts.forEach((entry) => {
      const key = String(entry._id ?? "");
      const count = Number(entry.count) || 0;
      if (key) countByOwner.set(key, count);
      activeProjects += count;
    });

    const publicUsers = users.map((user) =>
      publicAdminUser(user, countByOwner.get(String(user._id)) || 0),
    );

    const freeUsers = publicUsers.filter((user) => user.plan !== "pro").length;
    const proUsers = publicUsers.length - freeUsers;

    return json(
      {
        success: true,
        metrics: {
          totalUsers: publicUsers.length,
          freeUsers,
          proUsers,
          activeProjects,
        },
        users: publicUsers,
      },
      200,
    );
  } catch (error) {
    console.error("Error en GET /api/admin/users:", error);
    return json(
      { success: false, error: "No se pudieron obtener los usuarios" },
      500,
    );
  }
}

async function updateUserPlan(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return json({ success: false, error: "Cuerpo inválido" }, 400);
    }

    const userId = toObjectId(body.userId);
    const plan = normalizePlan(body.plan);

    if (!userId) {
      return json({ success: false, error: "Usuario inválido" }, 400);
    }

    if (body.plan !== "free" && body.plan !== "pro") {
      return json(
        { success: false, error: "El plan debe ser free o pro" },
        400,
      );
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");

    const auth = await requireAdmin(request, db);
    if (!auth.ok) {
      return json({ success: false, error: auth.error }, auth.status);
    }

    const result = await db.collection(USERS_COLLECTION).findOneAndUpdate(
      { _id: userId },
      {
        $set: {
          plan,
          subscriptionStatus: plan,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after", projection: { password: 0 } },
    );

    if (!result) {
      return json({ success: false, error: "Usuario no encontrado" }, 404);
    }

    return json(
      {
        success: true,
        user: publicAdminUser(result, 0),
      },
      200,
    );
  } catch (error) {
    console.error("Error en PATCH /api/admin/users:", error);
    return json(
      { success: false, error: "No se pudo actualizar el plan" },
      500,
    );
  }
}

export const GET = listUsers;
export const PATCH = updateUserPlan;
