export interface PackageOption {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  fullDescription?: string;
  mediaType?: "image" | "video";
  mediaSrc?: string;
  thumbnail?: string;
  features?: string[];
  extraFeatures?: string[];
  duration?: string;
  durationMinutes?: number | null;
  delivery?: string;
  price: number;
  popular?: boolean;
  isActive?: boolean;
  isHourly?: boolean;
  packageType?: string;
  bookingConfig?: {
    mode?: string;
    durationLabel?: string;
    durationOptions?: Array<{
      label: string;
      value: number;
      price: number;
    }>;
    videoLabel?: string;
    videoPrice?: number;
    videoOptions?: number[];
    eventTypes?: string[];
  };
}

export interface PackagesResponse {
  success: boolean;
  packages: PackageOption[];
}

export function formatNaira(amount: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
}
