let rawUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').trim();

if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
  rawUrl = `https://${rawUrl}`;
}

export const API_BASE_URL = rawUrl.endsWith('/') ? rawUrl.slice(0, -1) : rawUrl;

export interface IntentContext {
  condition?: string | null;
  procedure?: string | null;
  location?: string | null;
  location_label?: string | null;
  location_lat?: number | null;
  location_lng?: number | null;
  location_accuracy_m?: number | null;
  budget_inr?: number | null;
  age?: number | null;
  comorbidities?: string[] | null;
  urgency?: string | null;
}

export interface ScoreBreakdown {
  clinical_match: number;
  reputation: number;
  distance_km: number;
  affordability: number;
  capacity: number;
}

export interface Provider {
  hospital_id: string;
  name: string;
  city: string;
  lat?: number | null;
  lng?: number | null;
  rank: number;
  score: number;
  score_breakdown: ScoreBreakdown;
  nabh_accredited: boolean;
  price_tier: string;
  why_this_hospital: string;
  contact: string;
}

export interface CostComponent {
  name: string;
  min_inr: number;
  max_inr: number;
}

export interface CostEstimate {
  components: CostComponent[];
  total_range_inr: { min: number; max: number };
  confidence?: {
    confidence_score: number;
    risk_flags: string[];
    assumptions: string[];
  };
  disclaimer?: string;
}

export interface ReportParam {
  name: string;
  value: number | string;
  unit: string;
  status: string;
  severity: string;
  reference_range: number[];
  explanation: string;
}
