import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
export const arcazziTheme = defineTheme({
  name: "arcazzi",
  extends: neutralTheme,
  typography: {
    scale: { base: 15, ratio: 1.2 },
    body: { family: "Arial", fallbacks: "Helvetica, sans-serif" },
    heading: {
      family: "Arial",
      fallbacks: "Helvetica, sans-serif",
      weight: "bold",
    },
  },
  tokens: {
    "--color-background-body": ["#f6f7fa", "#10151e"],
    "--color-background-surface": ["#ffffff", "#171e29"],
    "--color-background-card": ["#ffffff", "#202938"],
    "--color-accent": ["#116b55", "#77e0ba"],
    "--radius-element": "10px",
    "--radius-container": "16px",
    "--size-element-sm": "44px",
    "--size-element-md": "46px",
    "--size-element-lg": "56px",
  },
});
