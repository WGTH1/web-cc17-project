import { apiRequest } from "./api";

export type Device = {
  id: string;
  kind: string;
  name: string;
  source: string;
  peer?: string;
  mode: "hours" | "annual" | "cycle";
  power: number;
  use: number;
  qty: number;
  rate: number;
  warm: number;
  warmHours: number;
};
export type Plan = {
  steps: {
    name: string;
    kind: string;
    cut: number;
    use: number;
    kwh: number;
    rate: number;
    saving: number;
  }[];
  target: number;
  saving: number;
  days: string[];
  factor: number;
  docs: { title: string; url: string; snippet: string }[];
};
export type Room = {
  items: Device[];
  todo: string[]; // owned in the profile, not in the room yet
  plan: Plan | null;
  today: string;
  version: number;
  xp: number;
  code: string | null;
  members: { name: string; xp: number; days: number }[];
  outfit: string;
  level: number;
  outfits: Record<string, number>;
};
export type Catalog = {
  rate: number;
  factor: number;
  refs: Record<
    string,
    { label: string; watt: number; annual: number | null }[]
  >;
  alternatives: Record<
    string,
    {
      model: string;
      option: string;
      now: number;
      saving: number;
      qty: number;
    }[]
  >;
};
export const readRoom = () => apiRequest<Room>("/api/room");
export const catalog = () => apiRequest<Catalog>("/api/room/catalog");
export function update<T = Room>(
  version: number,
  action: string,
  body: Record<string, unknown> = {},
) {
  return apiRequest<T>("/api/room", {
    method: "POST",
    body: JSON.stringify({ version, action, ...body }),
  });
}
export function monthly(d: Device) {
  if (d.mode === "annual") return (d.power * d.qty) / 12;
  if (d.mode === "cycle") return d.power * d.qty * d.use;
  return ((d.power * d.use + d.warm * d.warmHours) * d.qty * 30) / 1000;
}
export const money = (v: number) =>
  v.toLocaleString("th-TH", { maximumFractionDigits: 2 });
export const cost = (d: Device) => monthly(d) * d.rate;
export const total = (items: Device[]) =>
  items.reduce((sum, d) => sum + cost(d), 0);
