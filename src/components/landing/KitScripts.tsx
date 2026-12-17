"use client";

import { useEffect } from "react";

// The design kit's own scripts: the phone menu, hover states and the headline's entrance.
// Added after React has taken over the page, because they change the markup.
const FILES = ["/assets/system.js", "/assets/motion/motion.js", "/assets/layout/layout.js"];

export default function KitScripts() {
  useEffect(() => {
    for (const src of FILES) {
      if (document.querySelector(`script[src="${src}"]`)) continue;
      const s = document.createElement("script");
      s.type = "module";
      s.async = false;
      s.src = src;
      document.body.append(s);
    }
  }, []);
  return null;
}
