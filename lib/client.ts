"use client";
import type { Item } from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new Error("Pas de connexion. Vérifiez le réseau et réessayez.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith("/api/auth/")) {
    const here = window.location.pathname + window.location.search;
    window.location.href = "/connexion" + (here === "/" ? "" : `?suite=${encodeURIComponent(here)}`);
  }
  if (!res.ok) throw new Error((data as { error?: string }).error || "Une erreur est survenue.");
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const auth = {
  me: () => request<{ id: string; email: string }>("/api/auth/me"),
  login: (email: string, password: string) => request<{ email: string }>("/api/auth/login", json("POST", { email, password })),
  register: (email: string, password: string) =>
    request<{ email: string }>("/api/auth/register", json("POST", { email, password })),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),
  forgot: (email: string) => request<{ message: string }>("/api/auth/forgot", json("POST", { email })),
  reset: (token: string, password: string) => request<{ ok: true }>("/api/auth/reset", json("POST", { token, password })),
  changePassword: (current: string, password: string) =>
    request<{ ok: true }>("/api/auth/change-password", json("POST", { current, password })),
};

export const api = {
  list: () => request<Item[]>("/api/items"),
  get: (id: string) => request<Item>(`/api/items/${id}`),
  create: (data: Partial<Item>) => request<Item>("/api/items", json("POST", data)),
  update: (id: string, data: Partial<Item>) => request<Item>(`/api/items/${id}`, json("PATCH", data)),
  adjust: (id: string, delta: number) => request<Item>(`/api/items/${id}`, json("PATCH", { delta })),
  remove: (id: string) => request<{ deleted: boolean }>(`/api/items/${id}`, { method: "DELETE" }),
  async upload(file: Blob) {
    const fd = new FormData();
    fd.append("file", file, "photo.jpg");
    const { url } = await request<{ url: string }>("/api/upload", { method: "POST", body: fd });
    return url;
  },
};
