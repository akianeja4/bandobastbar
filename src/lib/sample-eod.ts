// Isolated illustrative content. This module has no persistence or register commands.
export const sampleStock = [
  ["Old Monk XXX Rum", "180ml", 18, 3, 0],
  ["Old Monk XXX Rum", "375ml", 10, 2, 0],
  ["Old Monk XXX Rum", "750ml", 8, 1, 0],
  ["Old Monk XXX Rum", "1L", 5, 0, 1],
  ["Blenders Pride Rare Premium Whisky", "180ml", 14, 3, 0],
  ["Blenders Pride Rare Premium Whisky", "375ml", 9, 1, 0],
  ["Blenders Pride Rare Premium Whisky", "750ml", 7, 1, 0],
  ["Blenders Pride Rare Premium Whisky", "1L", 4, 0, 1],
  ["Royal Stag Deluxe Whisky", "90ml", 24, 5, 0],
  ["Royal Stag Deluxe Whisky", "180ml", 18, 4, 0],
  ["Royal Stag Deluxe Whisky", "375ml", 12, 2, 0],
  ["Royal Stag Deluxe Whisky", "750ml", 8, 1, 0],
  ["Royal Stag Deluxe Whisky", "2L", 4, 0, 1],
  ["Antiquity Blue Whisky", "180ml", 12, 2, 0],
  ["Antiquity Blue Whisky", "750ml", 6, 1, 0],
  ["Smirnoff Vodka", "180ml", 15, 3, 0],
  ["Smirnoff Vodka", "750ml", 7, 1, 0],
  ["Smirnoff Vodka", "1L", 4, 0, 1],
  ["Kingfisher Ultra Beer", "650ml bottle", 36, 14, 0],
  ["Kingfisher Strong Beer", "500ml can", 48, 18, 0],
].map(([item, size, opening, sold, opened]) => ({
  item: String(item),
  size: String(size),
  opening: Number(opening),
  sold: Number(sold),
  opened: Number(opened),
  closing: Number(opening) - Number(sold) - Number(opened),
}));
export const sampleSales = {
  food: 18500,
  liquor: 26500,
  gross: 45000,
  discounts: 1500,
  gst: 900,
  vat: 2600,
  net: 47000,
  cash: 20000,
  upi: 18000,
  card: 7000,
  credit: 2000,
  float: 3000,
  paidOut: 800,
  actual: 22150,
};
export const sampleExpected = sampleSales.float + sampleSales.cash - sampleSales.paidOut;
export const samplePegs = [
  "Royal Stag 2L — 1 btl opened; 22 × 60ml pegs poured; open bottle ≈ 11 full 60ml pegs left",
  "Old Monk 1L — 1 btl opened; 10 × 60ml and 8 × 30ml pegs poured; ≈ 2 full 60ml pegs left",
  "Blenders Pride 1L — 1 btl opened; 12 × 60ml pegs poured; ≈ 4 full 60ml pegs left",
  "Smirnoff 1L — 1 btl opened; 8 × 60ml and 6 × 30ml pegs poured; ≈ 5 full 60ml pegs left",
];
export const sampleAudit = [
  ["17:00", "Rohit · Cashier", "Counter opened", "Personal PIN + account verified"],
  ["19:42", "Neha · Manager", "Manual drawer open", "Personal account approval"],
  ["20:15", "Rohit / Neha", "Void: duplicate 60ml peg", "Manager account approval"],
  ["23:30", "Rohit / Neha", "Cash close sign-off", "Cashier count / Manager approval"],
];
export function sampleRows(): (string | number)[][] {
  return [
    ["SAMPLE PREVIEW — NOT SAVED TO DATABASE"],
    ["Bandobast Bar & Restaurant", "Illustrative evening shift · 26 Dec 2026"],
    ["Sales summary", "Amount INR"],
    ...Object.entries(sampleSales).map(([k, v]) => [k, v]),
    ["Expected drawer", sampleExpected],
    ["Variance", sampleSales.actual - sampleExpected],
    ["Item", "Size", "Opening", "Sold", "Opened for Pegs", "Closing Sealed"],
    ...sampleStock.map((s) => [s.item, s.size, s.opening, s.sold, s.opened, s.closing]),
    ["Open pouring bottles"],
    ...samplePegs.map((s) => [s]),
    ["Time IST", "Staff (fictional)", "Action", "Approval"],
    ...sampleAudit,
    [
      "Illustrative tax amounts only — not Maharashtra tax advice. All names, transactions and counts are fictional.",
    ],
  ];
}
