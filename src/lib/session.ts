import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { apiError } from "./contracts";
import { database } from "./db";

const cookieName = "sc_demo";
const lifetime = 86400;
const select = { id: true, expiresAt: true } as const;
type Session = { id: string; expiresAt: Date };
type ErrorCode = z.infer<typeof apiError>["error"]["code"];

export function appOrigin() {
  const raw =
    process.env.APP_ORIGIN ||
    (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "");
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error("Invalid APP_ORIGIN");
  return url.origin;
}

export function privateError(status: number, code: ErrorCode, message: string) {
  return NextResponse.json(apiError.parse({ error: { code, message } }), {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function setCookie(response: NextResponse, token: string, maxAge: number) {
  response.cookies.set(cookieName, token, {
    path: "/",
    maxAge,
    httpOnly: true,
    sameSite: "lax",
    secure: appOrigin().startsWith("https:"),
  });
}
export function unauthorised(clear: boolean) {
  const response = privateError(
    401,
    "SESSION_REQUIRED",
    "Start a new demo session.",
  );
  if (clear) setCookie(response, "", 0);
  return response;
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// Reject multiple values instead of silently choosing one.
function tokenFrom(request: Request) {
  const matches = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .filter((c) => c.split("=", 1)[0].trim() === cookieName);
  if (!matches.length) return null;
  if (matches.length !== 1 || !matches[0].startsWith(cookieName + "="))
    return "";
  return matches[0].slice(cookieName.length + 1);
}

type SessionStore = Pick<ReturnType<typeof database>, "demoSession">;
async function lookup(
  token: string,
  store: SessionStore = database(),
): Promise<Session | NextResponse> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return unauthorised(true);
  const session = await store.demoSession.findUnique({
    where: { tokenDigest: digest(token) },
    select,
  });
  if (!session || session.expiresAt.getTime() <= Date.now())
    return unauthorised(true);
  return session;
}

// Protected routes never create a session on a failed lookup.
export async function requireSession(request: Request) {
  appOrigin();
  const token = tokenFrom(request);
  return token === null ? unauthorised(false) : lookup(token);
}

// Coarse process-wide cap. Never use caller-supplied forwarding headers as identity.
export function makeBudget(limit: number) {
  let resetAt = 0,
    used = 0;
  return {
    take() {
      const now = Date.now();
      if (now >= resetAt) {
        resetAt = now + 60000;
        used = 0;
      }
      if (used >= limit) return false;
      used++;
      return true;
    },
  };
}
export const creationBudget = makeBudget(60);

// Call after checking origin and validating the POST body.
export async function ensureSession(
  request: Request,
  respond: (
    owner: Session,
    created: boolean,
  ) => NextResponse | Promise<NextResponse>,
  store: SessionStore = database(),
) {
  const token = tokenFrom(request);
  if (token !== null) {
    const owner = await lookup(token, store);
    if (owner instanceof Response) return owner;
    return respond(owner, false);
  }
  if (!creationBudget.take()) {
    const response = privateError(
      429,
      "RATE_LIMITED",
      "Please retry in a minute.",
    );
    response.headers.set("Retry-After", "60");
    return response;
  }
  const raw = randomBytes(32).toString("base64url");
  const owner = await store.demoSession.create({
    data: {
      tokenDigest: digest(raw),
      expiresAt: new Date(Date.now() + lifetime * 1000),
    },
    select,
  });
  const response = await respond(owner, true);
  if (response.ok) setCookie(response, raw, lifetime);
  return response;
}

export async function revokeSession(owner: Session) {
  await database().demoSession.updateMany({
    where: { id: owner.id },
    data: { expiresAt: new Date() },
  });
  const response = new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
  setCookie(response, "", 0);
  return response;
}
export function pruneExpiredSessions() {
  return database().demoSession.deleteMany({
    where: {
      expiresAt: { lte: new Date() },
      tokenDigest: { not: "expired-fixture-owner" },
    },
  });
}
