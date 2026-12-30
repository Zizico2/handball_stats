import withStylex from "@stylexswc/nextjs-plugin/turbopack";
import type { NextConfig } from "next";

const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  reactCompiler: true,
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  turbopack: { root: process.cwd() },
  experimental: {
    exposeTestingApiInProductionBuild: process.env.EXPOSE_TESTING_API === "1",
  },
};

export default withStylex({
  rsOptions: {
    dev: process.env.NODE_ENV === "development",
    unstable_moduleResolution: { type: "commonJS" },
  },
})(config);
