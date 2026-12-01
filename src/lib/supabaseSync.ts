import { sanitizeBackupJson } from "./gistSync";

export const SUPABASE_SCHEMA_SQL = `create table if not exists public.alokasi_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.alokasi_snapshots enable row level security;

create policy "Users can manage own snapshots"
  on public.alokasi_snapshots
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);`;

export interface SupabaseSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
}

export interface SupabaseSyncTarget {
  url: string;
  anonKey: string;
  accessToken: string;
  userId: string;
}

type FetchFn = typeof fetch;

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      error_description?: string;
      message?: string;
      msg?: string;
      error?: string;
    };
    return (
      body.error_description ||
      body.message ||
      body.msg ||
      body.error ||
      `Request failed (${res.status})`
    );
  } catch {
    return `Request failed (${res.status})`;
  }
}

export async function signInSupabase(
  url: string,
  anonKey: string,
  email: string,
  password: string,
  fetchImpl: FetchFn = fetch
): Promise<SupabaseSession> {
  const base = cleanBaseUrl(url);
  const res = await fetchImpl(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey.trim(),
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    user: { id: string; email?: string };
  };

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    userId: data.user.id,
    email: data.user.email ?? email.trim(),
  };
}

export async function signUpSupabase(
  url: string,
  anonKey: string,
  email: string,
  password: string,
  fetchImpl: FetchFn = fetch
): Promise<
  { session: SupabaseSession; needsEmailConfirmation: false } | { needsEmailConfirmation: true }
> {
  const base = cleanBaseUrl(url);
  const res = await fetchImpl(`${base}/auth/v1/signup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey.trim(),
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    user?: { id: string; email?: string };
  };

  if (data.access_token && data.refresh_token && data.user?.id) {
    return {
      needsEmailConfirmation: false,
      session: {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        userId: data.user.id,
        email: data.user.email ?? email.trim(),
      },
    };
  }

  return { needsEmailConfirmation: true };
}

export async function refreshSupabaseSession(
  url: string,
  anonKey: string,
  refreshToken: string,
  fetchImpl: FetchFn = fetch
): Promise<SupabaseSession> {
  const base = cleanBaseUrl(url);
  const res = await fetchImpl(`${base}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey.trim(),
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    user: { id: string; email?: string };
  };

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    userId: data.user.id,
    email: data.user.email ?? "",
  };
}

export async function pushSnapshotToSupabase(
  target: SupabaseSyncTarget,
  payloadJson: string,
  fetchImpl: FetchFn = fetch
): Promise<void> {
  const base = cleanBaseUrl(target.url);
  const parsedPayload = JSON.parse(sanitizeBackupJson(payloadJson)) as unknown;

  const res = await fetchImpl(
    `${base}/rest/v1/alokasi_snapshots?on_conflict=user_id`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: target.anonKey.trim(),
        Authorization: `Bearer ${target.accessToken}`,
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        user_id: target.userId,
        payload: parsedPayload,
        updated_at: new Date().toISOString(),
      }),
    }
  );

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
}

export async function pullSnapshotFromSupabase(
  target: SupabaseSyncTarget,
  fetchImpl: FetchFn = fetch
): Promise<{ payloadJson: string; updatedAt: string } | null> {
  const base = cleanBaseUrl(target.url);
  const res = await fetchImpl(
    `${base}/rest/v1/alokasi_snapshots?user_id=eq.${encodeURIComponent(
      target.userId
    )}&select=payload,updated_at`,
    {
      method: "GET",
      headers: {
        apikey: target.anonKey.trim(),
        Authorization: `Bearer ${target.accessToken}`,
      },
    }
  );

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const rows = (await res.json()) as Array<{
    payload: unknown;
    updated_at: string;
  }>;

  if (!rows.length) return null;
  return {
    payloadJson: JSON.stringify(rows[0].payload),
    updatedAt: rows[0].updated_at,
  };
}
