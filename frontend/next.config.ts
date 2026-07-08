import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  allowedDevOrigins: ["127.0.0.1", "192.168.29.194"],
  images: {
    unoptimized: true,
  },
  reactCompiler: true,
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        ...(config.watchOptions ?? {}),
        aggregateTimeout: 300,
        poll: 1000,
        ignored: [
          "**/node_modules/**",
          "**/.git/**",
          "**/.next/**",
          "**/out/**",
          "**/src-tauri/target/**",
          "**/src-tauri/gen/**",
        ],
      };
    }
    return config;
  },
};

export default nextConfig;
