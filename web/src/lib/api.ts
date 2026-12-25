export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:4000";

export interface UserProfile {
  id: string;
  email?: string;
  name?: string;
  city: string;
  address: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  budget: number;
}

export interface CartItemView {
  dish_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
  spice_level: number;
}

export interface CartView {
  is_empty: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
  } | null;
  items: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_minutes: number;
  budget_check: {
    userBudget: number;
    totalAmount: number;
    overBudget: boolean;
    budgetExcess: number;
    requiresHighValueReconfirm: boolean;
    warnings: string[];
  };
}

export interface OrderUpdateEvent {
  orderId: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  timestamp: string;
  message: string;
}

async function apiFetch<T>(path: string, token?: string | null, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function signup(payload: {
  email: string;
  password: string;
  name: string;
  city: string;
  address?: string;
  diet: string;
  allergens: string[];
  budget: number;
}) {
  return apiFetch<{ ok: boolean; token: string; user: UserProfile }>("/api/auth/signup", null, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function login(payload: { email: string; password: string }) {
  return apiFetch<{ ok: boolean; token: string; user: UserProfile }>("/api/auth/login", null, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createQuickDemoToken(payload: {
  city: string;
  diet: string;
  allergens: string[];
  budget: number;
}) {
  return apiFetch<{ token: string; user: UserProfile }>("/api/eval/token", null, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchProfile(token: string) {
  return apiFetch<{ ok: boolean; user: UserProfile }>("/api/profile", token);
}

export async function updateProfile(token: string, updates: Partial<UserProfile>) {
  return apiFetch<{ ok: boolean; user: UserProfile }>("/api/profile", token, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function fetchCart(token: string) {
  return apiFetch<CartView & { ok: boolean }>("/api/cart", token);
}

export async function clearCartApi(token: string) {
  return apiFetch<CartView & { ok: boolean }>("/api/cart", token, {
    method: "DELETE",
  });
}

/**
 * Subscribes to /api/orders/:id/stream using fetch streaming so Bearer auth works cleanly.
 */
export function subscribeOrderStream(
  orderId: string,
  token: string,
  onEvent: (evt: OrderUpdateEvent) => void
): () => void {
  const controller = new AbortController();

  (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(orderId)}/stream`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "text/event-stream",
        },
        signal: controller.signal,
      });

      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const line = chunk.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          try {
            const parsed = JSON.parse(line.slice(5).trim()) as OrderUpdateEvent;
            onEvent(parsed);
          } catch {
            // ignore malformed SSE frames
          }
        }
      }
    } catch {
      // stream aborted or closed
    }
  })();

  return () => controller.abort();
}
