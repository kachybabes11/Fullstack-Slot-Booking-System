import { useAuthStore } from "../store/authStore";

export class ApiError extends Error {
  public readonly status: number;

  constructor(
    message: string,
    status: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  const authState = useAuthStore.getState();
  if (authState.expiresAt !== null && authState.expiresAt <= Date.now()) {
    authState.clearSession();
  }
  const accessToken = useAuthStore.getState().accessToken;
  if (accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api/${path.replace(/^\/+/, "")}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const responseBody: unknown = await response.json().catch(() => null);
  const data =
    typeof responseBody === "object" && responseBody !== null
      ? (responseBody as Record<string, unknown>)
      : null;

  if (!response.ok) {
    if (response.status === 401 && accessToken) {
      useAuthStore.getState().clearSession();
    }
    const message =
      typeof data?.message === "string"
        ? data.message
        : "The request could not be completed. Please try again.";
    throw new ApiError(message, response.status);
  }

  return responseBody as T;
}

export function postJson<T>(path: string, body: unknown) {
  return apiRequest<T>(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
