import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const ADMIN_COOKIE = "admin_session";
export const ADMIN_DURATION = 8 * 60 * 60; // en secondes

function sign(value: string) {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET manquant");
  return createHmac("sha256", `${secret}:${process.env.ADMIN_PASSWORD}`)
    .update(value)
    .digest("hex");
}

export function createAdminToken() {
  const expires = String(Date.now() + ADMIN_DURATION * 1000);
  return `${expires}.${sign(expires)}`;
}

export async function requireAdmin() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value ?? "";
  const [expires, signature] = token.split(".");

  if (expires && signature && Number(expires) > Date.now()) {
    const received = Buffer.from(signature);
    const expected = Buffer.from(sign(expires));
    if (received.length === expected.length && timingSafeEqual(received, expected)) {
      return null;
    }
  }
  return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
}
