import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const socket = new URL(process.env.NEXT_PUBLIC_WS_URL || "ws://127.0.0.1:8000/ws/alerts");
    const socketSource = ["ws:", "wss:"].includes(socket.protocol) ? ` ${socket.origin}` : "";
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
      ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy",
        value: `connect-src 'self'${socketSource}; img-src 'self' data: blob:` }] : []),
    ] }];
  },
};
export default config;
