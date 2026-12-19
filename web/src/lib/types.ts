export interface LevelInfo {
  level: number;
  total_xp: number;
  level_xp: number;
  level_span: number;
  next_level_xp: number;
  progress_pct: number;
}

export interface StreakInfo {
  current_streak: number;
  longest_streak: number;
  last_active_date?: string | null;
}

export interface UserApplianceItem {
  appliance_th: string;
  quantity: number;
  estimated_watt?: number | null;
  hours_per_day?: number | null;
  has_label5?: boolean | null;
  label5_stars?: number | null;
}

export interface UserData {
  user_uuid: string;
  display_name: string;
  level: LevelInfo;
  streak: StreakInfo;
  profile: {
    home_type: string;
    residents?: number | null;
    goals: string[];
    onboarding_completed: boolean;
    avatar_style: string;
  };
  appliances: UserApplianceItem[];
}

export interface DailyGoal {
  goal_date: string;
  target_count: number;
  completed_count: number;
  display_completed: number;
  action_completed_count: number;
  discovery_xp_earned: number;
  discovery_xp_cap: number;
  swaps_used: number;
  swaps_remaining: number;
  bonus_xp: number;
  bonus_claimed: boolean;
  bonus_eligible: boolean;
  needs_action_for_bonus: boolean;
  progress_pct: number;
  reset_note: string;
}

export interface QuizInfo {
  id: number;
  topic: string;
  question_th: string;
  options: string[];
  source_title: string;
  source_url: string;
  source_file: string;
}

export interface MissionImpact {
  est_watt: number;
  est_hours_saved: number;
  est_quantity: number;
  est_kwh_saved: number;
  est_baht_saved: number;
  est_co2_saved: number;
  impact_note?: string | null;
  impact_group: string;
}

export interface DailyMission {
  daily_mission_id: number;
  mission_id: number;
  code: string;
  slot_index: number;
  status: "AVAILABLE" | "COMPLETED" | "SWAPPED_OUT";
  completed_at?: string | null;
  title: string;
  description: string;
  mission_type: "DISCOVERY" | "KNOWLEDGE" | "ACTION";
  how_to: string;
  verification_method: string;
  xp_reward: number;
  effective_xp_reward: number;
  discovery_cap_reached: boolean;
  target_appliance?: string | null;
  source_title: string;
  source_url: string;
  source_file: string;
  impact?: MissionImpact | null;
  quiz?: QuizInfo | null;
}

export interface HomeResponse {
  user: UserData;
  daily_goal: DailyGoal;
  streak: { current_streak: number; longest_streak: number };
  recommendation: {
    daily_mission_id?: number | null;
    title: string;
    target_appliance?: string | null;
    mission_type: string;
    xp_reward: number;
    message: string;
    source_title: string;
    source_url: string;
    source_file: string;
  };
  impact_preview: {
    estimated: { kwh: number; baht: number; co2_kg: number; label: string };
    meter_bill: {
      period_label: string;
      saved_kwh: number;
      saved_baht: number;
      saved_co2_kg: number;
      reduction_percent: number;
      evidence_level: string;
    } | null;
    constants: { emission_factor: number; reference_price: number; source_file: string };
  };
  ecodex_progress: { discovered: number; total_categories: number };
}

export interface MissionsTodayResponse {
  goal_date: string;
  daily_goal: DailyGoal;
  missions: DailyMission[];
  rules: {
    pick_target: number;
    pool_size: number;
    bonus_xp: number;
    requires_action_for_bonus: boolean;
    max_daily_discovery_xp: number;
    max_daily_swaps: number;
    reset_time: string;
  };
}

export interface EcoDexProduct {
  id: number;
  slug: string;
  category_th: string;
  category_en: string;
  brand?: string | null;
  model?: string | null;
  watt_reference?: number | null;
  kwh_per_year_ref?: number | null;
  baht_per_year_ref?: number | null;
  label5_stars?: number | null;
  data_status?: string;
  is_core_category?: boolean;
  description_th: string;
  source_note: string;
  source_url: string;
  icon_name: string;
  discovered?: boolean;
  discovered_at?: string | null;
  verification_status?: string | null;
  xp_awarded?: number;
}

export interface EcoDexResponse {
  progress: {
    discovered_categories: number;
    total_categories: number;
    discovered_total_items: number;
    catalog_total_items: number;
  };
  categories: string[];
  items: EcoDexProduct[];
}

export interface ScanAnalyzeResponse {
  vision_result: {
    annual?: number | null;
    appliance_type: string;
    brand: string;
    model: string;
    watt: number | null;
    has_label5: boolean | null;
    label5_stars: number | null;
    confidence: number;
    visible_evidence: string[];
    needs_confirmation: boolean;
  };
  provider: string;
  error_message?: string | null;
  anti_cheat: {
    image_sha256: string;
    image_phash: string;
    is_duplicate_image: boolean;
    duplicate_reason?: string | null;
    discovery_cap_reached?: boolean;
    note: string;
  };
  verification: {
    status: string;
    message: string;
    matched_product: Partial<EcoDexProduct> | null;
  };
  carbon_note: string;
}

export interface EnergyRecord {
  id: number;
  period_label: string;
  input_method: string;
  evidence_level: string;
  kwh_used: number;
  days_in_period: number;
  daily_kwh: number;
  estimated_bill_baht: number;
  carbon_kg: number;
  reduction_percent: number | null;
  saved_kwh_vs_prev: number | null;
  saved_baht_vs_prev: number | null;
  saved_co2_vs_prev: number | null;
  reward_xp_awarded: number;
}

export interface ImpactDashboardResponse {
  segregated_impacts: {
    POTENTIAL: { kwh_saved: number; baht_saved: number; co2_kg_saved: number; count: number; label?: string };
    ESTIMATED: { kwh_saved: number; baht_saved: number; co2_kg_saved: number; count: number };
    METER_BILL: { kwh_saved: number; baht_saved: number; co2_kg_saved: number; count: number };
  };
  do_not_combine_note: string;
  constants: {
    emission_factor: number;
    emission_unit: string;
    reference_price: number;
    price_unit: string;
    source_file: string;
  };
  energy_records: EnergyRecord[];
  mission_history: Array<{ date: string; DISCOVERY: number; KNOWLEDGE: number; ACTION: number; total: number }>;
  total_missions_completed: number;
}

export interface DemoImpactResponse {
  disclaimer_th: string;
  source_files: string[];
  constants: { emission_factor: number; emission_unit: string; reference_price: number; price_unit: string };
  summary: {
    total_households: number;
    total_residents: number;
    total_appliances: number;
    items_with_alternative: number;
    avg_kwh_per_household_month: number;
    total_kwh_year_saving_potential: number;
    total_baht_year_saving_potential: number;
    total_co2_kg_year_saving_potential: number;
  };
  label5_distribution: { has_label5: number; no_label5: number; unknown: number };
  by_region: Array<{ region: string; households: number; avg_kwh_month: number }>;
  appliance_ranking: Array<{
    appliance_th: string;
    count: number;
    with_alternative: number;
    kwh_now_yr: number;
    kwh_saving_yr: number;
    baht_saving_yr: number;
    co2_saving_yr: number;
  }>;
  top_replacements: Array<{
    household_id: string;
    appliance_th: string;
    current_option: string;
    alternative_model: string;
    kwh_saving_yr: number;
    baht_saving_yr: number;
    co2_saving_yr: number;
  }>;
}

export interface ChatMessageItem {
  id?: number;
  role: "user" | "assistant";
  content: string;
  tools_used?: Array<{ tool: string; args?: Record<string, unknown> }>;
  citations?: Array<{ title?: string; url: string; source_file?: string }>;
  provider?: string;
}

export interface RewardPayload {
  title: string;
  subtitle?: string;
  xpAwarded: number;
  bonusXp?: number;
  product?: Partial<EcoDexProduct> | null;
  impact?: {
    saved_kwh: number;
    saved_baht: number;
    saved_co2_kg: number;
    evidence_level?: string;
  } | null;
  achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
  extraNote?: string;
}

export interface MetaStatusResponse {
  status: string;
  today_bangkok: string;
  ai_provider_mode: string;
  vision_api_ready: boolean;
  database_counts: {
    egat_knowledge_total: number;
    egat_knowledge_idea1: number;
    egat_knowledge_idea4: number;
    egat_households: number;
    egat_appliances: number;
    egat_carbon_factors: number;
    egat_products_total: number;
    ecodex_categories: number;
    missions: number;
  };
  constants: {
    emission_factor: number;
    emission_unit: string;
    reference_price: number;
    price_unit: string;
    source_file: string;
  };
}
