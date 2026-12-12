import type {
  AccountSnapshot,
  ParticipationEligibility,
  ProfileInput,
} from "./account";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    throw new ApiError(
      body.error || "The request could not be completed.",
      response.status,
      body.code,
    );
  }

  return body as T;
}

export interface HealthResponse {
  status: "ok";
  service: string;
  database?: "connected" | "unavailable";
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/api/health", {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new ApiError("Health check failed.", response.status, "health_unavailable");
  }

  const body = (await response.json()) as Partial<HealthResponse>;
  if (body.status !== "ok") {
    throw new ApiError("Health check returned an invalid response.", response.status, "health_invalid");
  }

  return {
    status: "ok",
    service: body.service ?? "sufra",
    database: body.database,
  };
}

export function getAccount(): Promise<AccountSnapshot> {
  return request<AccountSnapshot>("/api/account/me");
}

export function saveAccountProfile(input: ProfileInput): Promise<AccountSnapshot> {
  return request<AccountSnapshot>("/api/account/profile", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function getParticipationEligibility(): Promise<ParticipationEligibility> {
  return request<ParticipationEligibility>("/api/account/participation-check");
}

export function requestAccessReview(): Promise<{ received: true; message: string }> {
  return request<{ received: true; message: string }>("/api/account/access-review", {
    method: "POST",
  });
}
