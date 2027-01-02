// SERVER-ONLY. "Sign in with Google" (OpenID Connect with state, nonce and PKCE).
// Off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

export const FLOW_COOKIE = "pp_google";
export const googleReady = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const redirectUri = (origin: string) => `${origin}/api/auth/google/callback`;

export type Flow = { state: string; nonce: string; verifier: string; mode: "login" | "link" };

export function newFlow(mode: Flow["mode"]): Flow {
  const r = () => randomBytes(32).toString("base64url");
  return { state: r(), nonce: r(), verifier: r(), mode };
}

export function authUrl(flow: Flow, origin: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

// Swap the code for an ID token and check that Google signed it for us, for this attempt.
export async function googleIdentity(code: string, flow: Flow, origin: string): Promise<{ sub: string; email: string }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
      code_verifier: flow.verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`google token ${res.status}`);
  const { id_token } = (await res.json()) as { id_token?: string };
  const { payload } = await jwtVerify(id_token ?? "", keys, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: process.env.GOOGLE_CLIENT_ID! });
  if (payload.nonce !== flow.nonce || !payload.sub) throw new Error("google: wrong attempt");
  return { sub: payload.sub, email: typeof payload.email === "string" ? payload.email : "" };
}
