import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: [
    "@zealakit/media-image",
    "@zealakit/media-video",
    "@zealakit/media-audio",
  ],
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.plugins = config.plugins ?? [];
      config.plugins.push({
        apply(compiler: {
          hooks: {
            normalModuleFactory: {
              tap: (
                name: string,
                cb: (nmf: {
                  hooks: {
                    beforeResolve: {
                      tap: (
                        name: string,
                        fn: (res: { request: string }) => void,
                      ) => void;
                    };
                  };
                }) => void,
              ) => void;
            };
          };
        }) {
          compiler.hooks.normalModuleFactory.tap(
            "StripNodePrefixPlugin",
            (nmf) => {
              nmf.hooks.beforeResolve.tap(
                "StripNodePrefixPlugin",
                (resource) => {
                  if (resource.request.startsWith("node:")) {
                    resource.request = resource.request.slice(5);
                  }
                },
              );
            },
          );
        },
      });
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        "fs/promises": false,
        path: false,
        url: false,
        worker_threads: false,
      };
    }
    return config;
  },
};

export default nextConfig;
