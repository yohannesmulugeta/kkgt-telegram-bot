import type { LanguageCode } from "@kkgt/shared";

export type SortOption = "recommended" | "name_asc" | "name_desc" | "recently_reviewed";
export type TargetType = "weed" | "insect" | "disease" | "seed_treatment" | "other" | "not_sure";
export type Availability = "available" | "limited" | "out_of_stock" | "unknown";

export type CatalogueFilters = {
  language: LanguageCode;
  search?: string;
  categorySlug?: string;
  cropId?: string;
  targetType?: TargetType;
  formulation?: string;
  availability?: Availability;
  sort: SortOption;
  page: number;
  pageSize: number;
};

export type PublicCategory = {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
};

export type PublicProductCard = {
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  description?: string;
  activeIngredient?: string;
  formulation?: string;
  availability: Availability;
  lastReviewedAt?: string;
  packSizes: string[];
  imageUrl?: string;
  imageAltText?: string;
};

export type PublicProductDetail = PublicProductCard & {
  countryOfOrigin?: string;
  registrationNumber?: string;
  productPurpose?: string;
  translations: ProductTranslation[];
  images: ProductImage[];
  documents: ProductDocument[];
  approvedUses: ApprovedUse[];
  relatedProducts: PublicProductCard[];
  packSizeOptions: PackSizeOption[];
};

export type PackSizeOption = {
  id: string;
  label: string;
};

export type ProductTranslation = {
  language: LanguageCode;
  name: string;
  productPurpose?: string;
  applicationTiming?: string;
  mixingInformation?: string;
  safetyInformation?: string;
  ppe?: string;
  storage?: string;
  disposal?: string;
};

export type ProductImage = {
  id: string;
  altText?: string;
  isPrimary: boolean;
  sortOrder: number;
  url?: string;
};

export type ProductDocument = {
  id: string;
  documentType: string;
  title: string;
  sourceName?: string;
  approvedAt?: string;
};

export type ApprovedUse = {
  id: string;
  crop?: string;
  targetType: TargetType;
  targetName?: string;
  applicationRate?: string;
  applicationTiming?: string;
  mixingInformation?: string;
  preHarvestInterval?: string;
  reEntryInterval?: string;
  safetyInformation?: string;
};
