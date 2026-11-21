import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  globalIgnores([
    // Next.js generated files
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",

    // Files served as-is from public/ (the copied PDF.js files and our loader), not written as app code
    "public/**",

    // Dependencies and generated output
    "node_modules/**",
    "**/dist/**",
    "**/coverage/**",
  ]),
]);

export default eslintConfig;