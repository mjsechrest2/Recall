export interface CategoryDefinition {
  slug: string;
  label: string;
  shortLabel: string;
  description: string;
  primaryAgencies: string[];
}

export const RECALL_CATEGORIES: CategoryDefinition[] = [
  {
    slug: 'food-and-beverages',
    label: 'Food and Beverages',
    shortLabel: 'Food & Beverages',
    description: 'Packaged foods, fresh produce, meat, poultry, dairy, infant formula, and beverages regulated by FDA and USDA FSIS.',
    primaryAgencies: ['FDA', 'USDA_FSIS'],
  },
  {
    slug: 'medicine-and-pharmaceuticals',
    label: 'Medicine and Pharmaceuticals',
    shortLabel: 'Pharmaceuticals',
    description: 'Prescription medications, over-the-counter drugs, biologics, and sterile injectable products.',
    primaryAgencies: ['FDA'],
  },
  {
    slug: 'dietary-supplements',
    label: 'Dietary Supplements',
    shortLabel: 'Supplements',
    description: 'Vitamins, herbal blends, protein powders, wellness capsules, and nutritional products.',
    primaryAgencies: ['FDA'],
  },
  {
    slug: 'medical-devices',
    label: 'Medical Devices',
    shortLabel: 'Medical Devices',
    description: 'Diagnostic monitors, infusion pumps, surgical instruments, implants, and home healthcare equipment.',
    primaryAgencies: ['FDA'],
  },
  {
    slug: 'baby-and-childrens-products',
    label: "Baby and Children's Products",
    shortLabel: "Baby & Children's",
    description: 'Cribs, strollers, high chairs, car seats, bassinets, sleepwear, and nursery essentials.',
    primaryAgencies: ['CPSC', 'NHTSA'],
  },
  {
    slug: 'toys',
    label: 'Toys',
    shortLabel: 'Toys',
    description: 'Plush toys, magnetic sets, ride-on toys, water beads, games, and play equipment.',
    primaryAgencies: ['CPSC'],
  },
  {
    slug: 'electronics',
    label: 'Electronics',
    shortLabel: 'Electronics',
    description: 'Power banks, lithium-ion batteries, chargers, smart home devices, laptops, and audio gear.',
    primaryAgencies: ['CPSC'],
  },
  {
    slug: 'appliances',
    label: 'Appliances',
    shortLabel: 'Appliances',
    description: 'Kitchen ranges, blenders, air fryers, space heaters, washers, refrigerators, and small home appliances.',
    primaryAgencies: ['CPSC'],
  },
  {
    slug: 'vehicles',
    label: 'Vehicles',
    shortLabel: 'Vehicles',
    description: 'Passenger cars, trucks, SUVs, motorcycles, electric vehicles, buses, and recreational vehicles.',
    primaryAgencies: ['NHTSA'],
  },
  {
    slug: 'tires-and-automotive-equipment',
    label: 'Tires and Automotive Equipment',
    shortLabel: 'Tires & Auto Parts',
    description: 'Replacement tires, child safety seats, brake assemblies, trailer hitches, and aftermarket vehicle parts.',
    primaryAgencies: ['NHTSA', 'CPSC'],
  },
  {
    slug: 'household-products',
    label: 'Household Products',
    shortLabel: 'Household',
    description: 'Furniture, lighting, cleaning chemicals, storage chests, mattresses, and home furnishings.',
    primaryAgencies: ['CPSC'],
  },
  {
    slug: 'clothing-and-accessories',
    label: 'Clothing and Accessories',
    shortLabel: 'Clothing',
    description: 'Apparel, footwear, children sleepwear, jewelry, helmets, and wearable accessories.',
    primaryAgencies: ['CPSC'],
  },
  {
    slug: 'outdoor-equipment',
    label: 'Outdoor Equipment',
    shortLabel: 'Outdoor & Tools',
    description: 'Power tools, lawn mowers, bicycles, e-bikes, generators, grills, pools, and sporting gear.',
    primaryAgencies: ['CPSC'],
  },
  {
    slug: 'other-consumer-products',
    label: 'Other Consumer Products',
    shortLabel: 'Other Products',
    description: 'General consumer goods, specialty items, and multi-category safety notices.',
    primaryAgencies: ['CPSC', 'FDA'],
  },
];

export const CATEGORY_MAP: Record<string, CategoryDefinition> = Object.fromEntries(
  RECALL_CATEGORIES.map((c) => [c.slug, c]),
);

export const AGENCIES = [
  {
    code: 'CPSC',
    name: 'U.S. Consumer Product Safety Commission',
    shortName: 'CPSC',
    url: 'https://www.cpsc.gov/Recalls',
    apiUrl: 'https://www.saferproducts.gov/RestWebServices/Recall',
    scope: 'Consumer goods, electronics, appliances, toys, nursery items, furniture, and outdoor equipment.',
  },
  {
    code: 'FDA',
    name: 'U.S. Food and Drug Administration',
    shortName: 'FDA',
    url: 'https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts',
    apiUrl: 'https://api.fda.gov',
    scope: 'Food, beverages, pharmaceuticals, dietary supplements, cosmetics, and medical devices.',
  },
  {
    code: 'NHTSA',
    name: 'National Highway Traffic Safety Administration',
    shortName: 'NHTSA',
    url: 'https://www.nhtsa.gov/recalls',
    apiUrl: 'https://api.nhtsa.gov/recalls',
    scope: 'Motor vehicles, motorcycles, tires, child car seats, and automotive equipment.',
  },
  {
    code: 'USDA_FSIS',
    name: 'USDA Food Safety and Inspection Service',
    shortName: 'USDA FSIS',
    url: 'https://www.fsis.usda.gov/recalls',
    apiUrl: 'https://www.fsis.usda.gov/fsis/api/recall/v/1',
    scope: 'Meat, poultry, and processed egg products under federal inspection.',
  },
] as const;

export function getCategoryLabel(slug: string): string {
  return CATEGORY_MAP[slug]?.label ?? 'Other Consumer Products';
}

export function classifyRecallCategory(input: {
  sourceAgency: string;
  productType?: string | null;
  title?: string | null;
  description?: string | null;
}): string {
  const agency = (input.sourceAgency || '').toUpperCase();
  const productType = (input.productType || '').toLowerCase();
  const haystack = `${input.title ?? ''} ${input.description ?? ''} ${productType}`.toLowerCase();

  if (agency === 'USDA_FSIS') {
    return 'food-and-beverages';
  }

  if (agency === 'NHTSA') {
    if (/\b(tire|tires|car seat|booster seat|child restraint|child seat|wheel|brake pad|hitch|trailer equipment)\b/.test(haystack)) {
      if (/\b(car seat|booster seat|child restraint|child seat)\b/.test(haystack)) {
        return 'baby-and-childrens-products';
      }
      return 'tires-and-automotive-equipment';
    }
    return 'vehicles';
  }

  if (agency === 'FDA') {
    if (productType.includes('device')) return 'medical-devices';
    if (productType.includes('drug')) {
      if (/\b(supplement|vitamin|herbal|dietary|gummy|capsule.*wellness|probiotic)\b/.test(haystack)) {
        return 'dietary-supplements';
      }
      return 'medicine-and-pharmaceuticals';
    }
    if (/\b(supplement|vitamin|herbal|dietary|probiotic|protein powder|collagen|ashwagandha|kratom|melatonin)\b/.test(haystack)) {
      return 'dietary-supplements';
    }
    if (/\b(catheter|ventilator|pump|implant|syringe|surgical|pacemaker|glucose monitor|diagnostic|stent|cpap|defibrillator)\b/.test(haystack)) {
      return 'medical-devices';
    }
    if (/\b(tablet|capsule|injection|mg\b|usp\b|rx only|prescription|ophthalmic|oral solution|acetaminophen|ibuprofen|antibiotic)\b/.test(haystack)) {
      return 'medicine-and-pharmaceuticals';
    }
    return 'food-and-beverages';
  }

  // CPSC and general consumer products
  if (/\b(crib|stroller|bassinet|high chair|infant|baby|toddler|pacifier|play yard|playpen|bouncer|nursery|lounger|carrier|car seat)\b/.test(haystack)) {
    return 'baby-and-childrens-products';
  }
  if (/\b(toy|plush|doll|rattle|playset|water bead|magnetic ball|scooter.*kid|action figure|fidget|slime|blocks)\b/.test(haystack)) {
    return 'toys';
  }
  if (/\b(power bank|battery|charger|lithium|usb|speaker|headphone|laptop|phone|adapter|extension cord|smart plug|camera|projector|tablet|electronics)\b/.test(haystack)) {
    return 'electronics';
  }
  if (/\b(refrigerator|washer|dryer|dishwasher|oven|stove|range|microwave|air fryer|blender|toaster|coffee maker|space heater|dehumidifier|humidifier|vacuum|kettle|fan|pressure cooker|appliance)\b/.test(haystack)) {
    return 'appliances';
  }
  if (/\b(tire|automotive|car jack|ramp|roof rack|tow|trailer|motorcycle helmet)\b/.test(haystack)) {
    return 'tires-and-automotive-equipment';
  }
  if (/\b(e-bike|bicycle|bike|lawn mower|chainsaw|generator|grill|pool|trampoline|kayak|tent|snowblower|pressure washer|ladder|drill|saw|trimmer|helmet|atv|utility vehicle|off-highway|golf cart)\b/.test(haystack)) {
    return 'outdoor-equipment';
  }
  if (/\b(shirt|jacket|pajama|robe|sleepwear|hoodie|shoe|boot|sandal|dress|clothing|apparel|sweater|pants|hat|jewelry|necklace|bracelet|watch)\b/.test(haystack)) {
    return 'clothing-and-accessories';
  }
  if (/\b(dresser|chest of drawers|furniture|chair|table|bed frame|mattress|lamp|candle|detergent|cleaner|chemical|rug|curtain|blind|mirror|stool|cabinet|shelf|couch|sofa|ottoman)\b/.test(haystack)) {
    return 'household-products';
  }

  return 'other-consumer-products';
}
