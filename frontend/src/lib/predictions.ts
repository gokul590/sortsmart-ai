import type { WasteCategory } from "./scans";

export type Prediction = {
  predicted_class: WasteCategory;
  confidence: number;
  uncertain?: boolean;
  probabilities?: Record<string, number>;
  disposal_recommendation: string;
};

export const categoryInfo: Record<WasteCategory, {
  label: string;
  title: string;
  color: string;
  examples: string[];
  guidance: string;
}> = {
  recyclable: {
    label: "Recyclable",
    title: "Give it another life.",
    color: "mint",
    examples: ["Clean paper", "Cardboard", "Glass bottles", "Metal cans"],
    guidance: "Empty and rinse containers, keep paper dry, and place the item in your local recycling stream. Accepted materials vary by area.",
  },
  organic: {
    label: "Organic",
    title: "Return it to the earth.",
    color: "leaf",
    examples: ["Fruit peels", "Vegetable scraps", "Coffee grounds", "Garden trimmings"],
    guidance: "Separate food and garden scraps for a community or home compost program where available. Keep packaging out of the compost bin.",
  },
  general: {
    label: "General waste",
    title: "Dispose of it thoughtfully.",
    color: "stone",
    examples: ["Soiled wrappers", "Broken mixed-material items", "Used tissues", "Non-recyclable packaging"],
    guidance: "Place this item in the residual waste bin. Check local guidance for special drop-off options before disposal.",
  },
};

export const sampleItems: { name: string; category: WasteCategory; icon: "bottle" | "leaf" | "box" }[] = [
  { name: "Glass bottle", category: "recyclable", icon: "bottle" },
  { name: "Fruit peel", category: "organic", icon: "leaf" },
  { name: "Food wrapper", category: "general", icon: "box" },
];
