import type { Channel } from "@/types";

export const CHANNELS: Record<Channel, { label: string; icon: string; limit: number }> = {
  telegram: { label: "Telegram", icon: "✈", limit: 900 },
  linkedin: { label: "LinkedIn", icon: "💼", limit: 3000 },
  email: { label: "Email newsletter", icon: "✉", limit: 2500 },
};

export const CHANNEL_IDS = Object.keys(CHANNELS) as Channel[];

export const hasImage = (p: { image_url: string | null; image_mode: string }) =>
  !!p.image_url && ["generate", "upload", "infographic"].includes(p.image_mode);

export const CHANNEL_COLOR: Record<Channel, string> = {
  telegram: "bg-sky-500", linkedin: "bg-blue-800", email: "bg-amber-600",
};
