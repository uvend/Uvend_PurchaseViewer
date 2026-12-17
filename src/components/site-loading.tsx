"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export function SitePending({ pending }: { pending: boolean }) {
  if (!pending) {
    return null;
  }

  return <span data-site-pending="true" hidden />;
}

export function SiteLoadingBanner() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setVisible(true);
    let frame = 0;
    let timer = 0;

    function check() {
      const pending = document.querySelector("[data-site-pending='true']");
      const shell = document.querySelector("[data-site-shell]");
      if (!pending && shell) {
        frame = window.requestAnimationFrame(() => {
          timer = window.setTimeout(() => setVisible(false), 40);
        });
        return;
      }
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      setVisible(true);
    }

    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-site-pending", "data-site-shell"],
    });

    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  if (!visible) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="rounded-full bg-sidebar px-4 py-2 text-sm font-semibold text-white shadow-lg">Loading Site</div>
    </div>
  );
}
