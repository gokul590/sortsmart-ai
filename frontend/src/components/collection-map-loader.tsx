"use client";

import dynamic from "next/dynamic";

const CollectionMap = dynamic(() => import("./collection-map"), {
  ssr: false,
  loading: () => <div className="map-loading"><span className="spin-dot" /> Loading interactive map…</div>,
});

export default CollectionMap;
