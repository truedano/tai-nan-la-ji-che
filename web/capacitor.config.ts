import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "tw.tainan.garbagetruck",
  appName: "台南垃圾車",
  webDir: "dist",
  android: {
    allowMixedContent: false,
  },
};

export default config;
