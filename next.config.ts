import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.100.5"],
  experimental: {
    serverActions: {
      // Server actions accept 1 MB by default. Campaign covers are compressed
      // in the browser first, but can be up to 5 MB if compression doesn't
      // help, plus the rest of the form.
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
