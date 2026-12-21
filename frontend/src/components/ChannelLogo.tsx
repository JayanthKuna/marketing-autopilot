import { CHANNELS } from "@/lib/channels";
import type { Channel } from "@/types";

/** Simple channel marks drawn in SVG, so they stay sharp and need no image files. */
export function ChannelLogo({ channel, size = 20 }: { channel: Channel; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true, className: "shrink-0" } as const;
  if (channel === "telegram") return (
    <svg {...common}><circle cx="12" cy="12" r="12" fill="#229ED9" /><path d="M5.2 11.7l12.1-4.7c.6-.2 1.1.1.9.9l-2 9.6c-.1.7-.6.9-1.1.5l-3-2.2-1.5 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.4-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9z" fill="#fff" /></svg>
  );
  if (channel === "linkedin") return (
    <svg {...common}><rect width="24" height="24" rx="5" fill="#0A66C2" /><path d="M6.6 9.8h2.3V17H6.6zM7.7 6.4a1.3 1.3 0 110 2.6 1.3 1.3 0 010-2.6zM10.4 9.8h2.2v1c.4-.7 1.2-1.2 2.3-1.2 2.3 0 2.7 1.5 2.7 3.500V17h-2.300v-3.400c0-.8 0-1.800-1.100-1.800s-1.300.9-1.300 1.800V17h-2.300z" fill="#fff" /></svg>
  );
  // Gmail-style mark: the newsletter goes out as email.
  return (
    <svg {...common}>
      <path d="M2 8.200V19a1 1 0 0 0 1 1h3.500v-8.800z" fill="#4285F4" />
      <path d="M22 8.200V19a1 1 0 0 1-1 1h-3.500v-8.800z" fill="#34A853" />
      <path d="M17.500 4.500L22 7.800v.4l-4.500 3z" fill="#FBBC04" />
      <path d="M2 7.800l4.500-3.300v6.700L2 8.200z" fill="#C5221F" />
      <path d="M6.500 11.200V4.500L12 8.700l5.500-4.200v6.700L12 15.300z" fill="#EA4335" />
    </svg>
  );
}}

/** Logo plus channel name, for headers and list rows. */
export function ChannelTag({ channel, className = "" }: { channel: Channel; className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 font-semibold ${className}`}><ChannelLogo channel={channel} />{CHANNELS[channel].label}</span>;
}
