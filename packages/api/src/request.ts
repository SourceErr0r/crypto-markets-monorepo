import type { z } from "zod";

import {
  type ApiErrorResponse,
  ApiError,
  httpErrorMessage,
  INVALID_RESPONSE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  parseRetryAfter,
  TIMEOUT_MESSAGE,
} from "./errors";

// Without a limit, a hung connection spins until the user leaves the screen.
// 10 s is generous for a small JSON response on a slow mobile network.
export const DEFAULT_TIMEOUT_MS = 10_000;

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  // Sent as JSON.
  body?: unknown;
  signal?: AbortSignal;
};

// Aborts when the caller cancels or when `timeoutMs` passes, whichever comes
// first, and remembers which one it was. Written by hand rather than with
// AbortSignal.any/timeout, which not every JS engine (e.g. Hermes) provides.
function withTimeout(signal: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const cancel = () => controller.abort();

  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel);

  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    },
  };
}

// Shared by the proxy client and the watchlist client: both APIs use the same
// error format, so one function turns any response into typed data or an
// ApiError.
export function createRequest(baseUrl: string, timeoutMs: number) {
  // The time limit covers the whole exchange, body included: a response can
  // stall halfway through as easily as before it starts.
  return async function request<T>(
    path: string,
    schema: z.ZodType<T>,
    options: RequestOptions = {},
  ): Promise<T> {
    const timeout = withTimeout(options.signal, timeoutMs);
    try {
      return await send(`${baseUrl}${path}`, schema, options, timeout.signal);
    } catch (error) {
      if (timeout.timedOut()) {
        throw new ApiError(TIMEOUT_MESSAGE, { kind: "timeout", cause: error });
      }
      throw error;
    } finally {
      timeout.cleanup();
    }
  };
}

// Every response is checked against a schema, so callers get typed data or
// an ApiError, never an unchecked cast.
async function send<T>(
  url: string,
  schema: z.ZodType<T>,
  { method = "GET", headers, body }: RequestOptions,
  signal: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      signal,
      headers:
        body === undefined
          ? headers
          : { ...headers, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    // Cancelled or timed-out requests are handled by `request`. Anything
    // else means no response.
    if (signal.aborted) throw error;
    throw new ApiError(NETWORK_ERROR_MESSAGE, {
      kind: "network",
      cause: error,
    });
  }

  if (!response.ok) {
    const errorBody = (await response
      .json()
      .catch(() => null)) as ApiErrorResponse | null;
    const code = errorBody?.error?.code;
    throw new ApiError(httpErrorMessage(response.status, code), {
      kind: "http",
      status: response.status,
      code,
      retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
    });
  }

  // 204 No Content has no body to read; the schema decides whether that's
  // what the caller expected (z.undefined() for writes).
  let data: unknown;
  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch (error) {
      throw new ApiError(INVALID_RESPONSE_MESSAGE, {
        kind: "invalid-response",
        cause: error,
      });
    }
  }

  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ApiError(INVALID_RESPONSE_MESSAGE, {
      kind: "invalid-response",
      cause: result.error,
    });
  }
  return result.data;
}
