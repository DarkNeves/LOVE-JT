export type FinanceTransactionType = 'income' | 'expense';
export type FinanceTransactionScope = 'personal' | 'couple';
export type FinanceCategoryType = FinanceTransactionType | 'both';

export interface FinanceCategory {
  id: string;
  code: string;
  name: string;
  type: FinanceCategoryType;
  room_id: string | null;
  owner_user_id: string | null;
  scope: FinanceTransactionScope | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface FinanceTransaction {
  credit_purchase_id?: string | null;
  payer_user_id?: string | null;
  payment_method?: FinancePaymentMethod | null;
  source?: 'manual' | 'credit_invoice_payment';
  id: string;
  room_id: string;
  owner_user_id: string;
  type: FinanceTransactionType;
  scope: FinanceTransactionScope;
  title: string;
  category_id: string | null;
  /** Positive safe integer in cents; type determines the sign. */
  amount_cents: number;
  currency: string;
  /** Calendar day YYYY-MM-DD. Do not convert through a UTC instant. */
  occurred_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateFinanceTransactionInput {
  payer_user_id?: string | null;
  payment_method?: FinancePaymentMethod | null;
  room_id: string;
  type: FinanceTransactionType;
  scope: FinanceTransactionScope;
  title: string;
  category_id?: string | null;
  amount_cents: number;
  currency?: string;
  occurred_at: string;
  notes?: string | null;
}

export type UpdateFinanceTransactionInput = Partial<Omit<CreateFinanceTransactionInput, 'room_id'>>;

export interface ListFinanceTransactionsInput {
  room_id: string;
  /** mine includes every owned transaction; couple includes only shared rows. */
  view: 'mine' | 'couple';
  /** Inclusive from and exclusive to, in YYYY-MM-DD. Maximum 366 days. */
  from: string;
  to: string;
  limit?: number;
  offset?: number;
}

export interface FinanceTransactionPage {
  transactions: FinanceTransaction[];
  next_offset: number | null;
}

export interface CreateFinanceFixedExpenseInput extends Pick<CreateFinanceTransactionInput,
  'room_id' | 'scope' | 'title' | 'category_id' | 'amount_cents'> {
  due_day: number;
  start_month: string;
}

export interface FinanceFixedOccurrence extends Omit<CreateFinanceFixedExpenseInput, 'start_month'> {
  payment_method?: FinancePaymentMethod;
  credit_purchase_id?: string | null;
  is_active?: boolean;
  credit_recurring_rule_id?: string;
  card_name?: string | null;
  tracking_status?: 'pending' | 'confirmed';
  definition?: FinanceFixedExpense | null;
  id: string;
  fixed_expense_id: string;
  owner_user_id: string;
  month: string;
  due_at: string;
  currency: string;
  status: 'pending' | 'paid';
  transaction_id: string | null;
  paid_at: string | null;
}

export interface FinanceFixedPayment {
  occurrence: FinanceFixedOccurrence;
  transaction: FinanceTransaction;
}

export interface FinanceFixedExpense extends CreateFinanceFixedExpenseInput { id: string; owner_user_id: string; credit_recurring_rule?: import('../../../backend/src/types/financeCredit').CreditRecurringRule; }
export type UpdateFinanceFixedExpenseInput = Omit<CreateFinanceFixedExpenseInput, 'room_id' | 'start_month'>;
export interface FinanceDeleteResult { occurrence: FinanceFixedOccurrence | null; }

export interface AppUser {
  user_id: string;
  email: string;
  username?: string | null;
  birthdate?: string | null;
  photo_url?: string | null;
  avatar_media_asset_id?: string | null;
  cover_media_asset_id?: string | null;
  avatar_url?: string | null;
  cover_url?: string | null;
  timezone?: string | null;
  location_latitude?: number | null;
  location_longitude?: number | null;
  location_city?: string | null;
  location_country?: string | null;
  /** Legacy source retained by the backend. Shared UI must use Room.relationship_start_date. */
  anniversary_date?: string | null;
  profile_bio?: string | null;
  profile_tagline?: string | null;
  profile_card_style?: ProfileCardStyle | null;
  profile_card_color?: string | null;
  appearance_mode?: AppearanceModePreference | null;
  dark_background_style?: DarkBackgroundStylePreference | null;
  app_background_color?: string | null;
  primary_theme?: PrimaryThemePreference | null;
  custom_primary_color?: string | null;
  home_relationship_card_filled?: boolean | null;
  profile_gallery_layout?: ProfileGalleryLayout | null;
  created_at: string;
  updated_at?: string;
}

export interface ProfileGalleryPhoto {
  id: string;
  post_id: string;
  media_asset_id: string | null;
  media_url: string;
  created_at: string;
}

export interface UserProfileBundle {
  user: AppUser;
  gallery: ProfileGalleryPhoto[];
  feed_posts?: CouplePost[];
  stats: {
    memories: number;
    photos: number;
  };
}

export type ProfileCardStyle = 'minimal' | 'romantic' | 'colorful';
export type ProfileGalleryLayout = 'dynamic' | 'grid';
export type AppearanceModePreference = 'light' | 'dark' | 'system';
export type DarkBackgroundStylePreference = 'black' | 'dark' | 'gray';
export type PrimaryThemePreference =
  | 'wine'
  | 'pink'
  | 'purple'
  | 'blue'
  | 'green'
  | 'coral'
  | 'lavender'
  | 'red'
  | 'deep-blue'
  | 'custom';

export interface Room {
  room_id: string;
  user_1: string | null;
  user_2?: string | null;
  filled: boolean;
  relationship_start_date?: string | null;
  created_at?: string;
}

export interface CouplePost {
  id: string;
  room_id: string;
  author_user_id: string;
  caption: string;
  media_url: string;
  cloudinary_public_id?: string | null;
  media_asset_id?: string | null;
  display_aspect_ratio?: MemoryAspectRatio | null;
  frame_position_x?: number;
  frame_position_y?: number;
  frame_zoom?: number;
  moment_date?: string | null;
  memory_layout?: MemoryLayout;
  card_color?: string | null;
  media?: CouplePostMedia[];
  created_at: string;
  updated_at: string;
  interactions?: CouplePostInteraction[];
  delete_request?: CouplePostDeleteRequest | null;
}

export type MemoryAspectRatio = '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
export type MemoryLayout = 'single' | 'split' | 'stacked' | 'feature' | 'hero-pair' | 'balanced' | 'grid' | 'mosaic';

export interface CouplePostMedia {
  id: string;
  post_id: string;
  media_url: string;
  cloudinary_public_id: string;
  media_asset_id?: string | null;
  display_order: number;
  frame_position_x: number;
  frame_position_y: number;
  frame_zoom: number;
  created_at: string;
}

export interface CouplePostInteraction {
  post_id: string;
  user_id: string;
  liked: boolean;
  favorited: boolean;
  updated_at: string;
}

export interface CouplePostDeleteRequest {
  id: string;
  post_id: string;
  room_id: string;
  requested_by: string;
  status: 'pending' | 'approved' | 'rejected';
  responded_by: string | null;
  created_at: string;
  responded_at: string | null;
}

export interface CoupleNote {
  id: string;
  room_id: string;
  author_user_id: string;
  title: string;
  description: string | null;
  message: string;
  card_background_color?: string | null;
  card_text_color?: 'white' | 'black' | null;
  created_at: string;
  updated_at: string;
}

export type EventScope = 'personal' | 'couple';
export type EventStatus = 'pending' | 'scheduled' | 'confirmed' | 'completed' | 'cancelled';
export type EventRecurrenceFrequency =
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly'
  | 'custom';

export interface EventRecurrence {
  frequency: EventRecurrenceFrequency;
  interval: number;
  /** ISO weekday numbers: Monday = 1, Sunday = 7. */
  weekdays: number[];
  until: string | null;
  count: number | null;
  /** Reserved for a validated custom recurrence rule; no recurrence UI exists yet. */
  rule: string | null;
}

/** Canonical Agenda event used by every current and future event view. */
export interface CalendarEvent {
  monthly_goal_id?: string | null;
  id: string;
  room_id: string;
  user_1: string | null;
  user_2: string | null;
  scope: EventScope;
  /** Set by the backend for personal events; null for couple events. */
  owner_user_id: string | null;
  title: string;
  /** ISO instant. start_timezone is the IANA zone used for calendar display. */
  start_time: string;
  start_timezone: string;
  /** Optional end; for all-day events it is the exclusive end instant/date. */
  end_time: string | null;
  end_timezone: string | null;
  /** Uses the event timezone's calendar date rather than a floating device-local date. */
  all_day: boolean;
  category_id: string;
  status: EventStatus;
  recurrence: EventRecurrence | null;
}

export interface CreateEventInput {
  room_id: string;
  title: string;
  start_time: string;
  start_timezone: string;
  end_time?: string | null;
  end_timezone?: string | null;
  all_day?: boolean;
  scope?: EventScope;
  category_id?: string;
  status?: EventStatus;
  recurrence?: EventRecurrence | null;
}

export interface UpdateEventInput {
  room_id: string;
  title?: string;
  start_time?: string;
  start_timezone?: string;
  end_time?: string | null;
  end_timezone?: string | null;
  all_day?: boolean;
  scope?: EventScope;
  category_id?: string;
  status?: EventStatus;
  recurrence?: EventRecurrence | null;
}

export interface CreatePostInput {
  room_id: string;
  author_user_id: string;
  caption: string;
  media_asset_id: string;
  display_aspect_ratio: MemoryAspectRatio;
  frame_position_x: number;
  frame_position_y: number;
  frame_zoom: number;
  moment_date: string;
  memory_layout: MemoryLayout;
  card_color?: string;
  additional_media: Array<{
    media_asset_id: string;
    display_order: number;
    frame_position_x: number;
    frame_position_y: number;
    frame_zoom: number;
  }>;
}

export interface UpdateProfileInput {
  username?: string;
  birthdate?: string;
  photo_url?: string;
  timezone?: string;
  location_latitude?: number;
  location_longitude?: number;
  location_city?: string;
  location_country?: string;
  profile_bio?: string | null;
  profile_tagline?: string | null;
  profile_card_style?: ProfileCardStyle;
  profile_card_color?: string | null;
  appearance_mode?: AppearanceModePreference;
  dark_background_style?: DarkBackgroundStylePreference;
  app_background_color?: string;
  primary_theme?: PrimaryThemePreference;
  custom_primary_color?: string | null;
  home_relationship_card_filled?: boolean;
  profile_gallery_layout?: ProfileGalleryLayout;
}

export interface MonthlyGoalPhoto {
  id: string;
  goal_id: string;
  media_url: string;
  cloudinary_public_id: string | null;
  media_asset_id?: string | null;
  display_order: number;
  created_at: string;
}

export interface MonthlyGoalInteraction {
  goal_id: string;
  user_id: string;
  liked: boolean;
  favorited: boolean;
  updated_at: string;
}

export interface MonthlyGoal {
  id: string;
  room_id: string;
  goal_month: string;
  options: string[];
  chosen_option: string | null;
  created_by: string;
  spun_by: string | null;
  spun_at: string | null;
  completion_date: string | null;
  completion_caption: string | null;
  completed_by: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  completion_photos: MonthlyGoalPhoto[];
  interactions: MonthlyGoalInteraction[];
}

export type ResourceStatus = 'idle' | 'loading' | 'ready' | 'error';
export type FinanceSavingsMovementType = 'deposit' | 'withdrawal';
export interface FinanceSavingsAccount {
  id: string; room_id: string; owner_user_id: string; name: string; created_at: string; updated_at: string;
}
export interface FinanceSavingsMovement {
  id: string; savings_account_id: string; room_id: string; owner_user_id: string;
  type: FinanceSavingsMovementType; amount_cents: number; request_id: string; balance_month: string;
  occurred_at: string; created_at: string;
}
export interface FinanceSavingsSnapshot {
  account: FinanceSavingsAccount | null;
  /** Aggregate cents/version are strings to preserve precision beyond JSON's safe integer range. */
  balance_cents: string; version: string; history: FinanceSavingsMovement[];
}
export interface CreateFinanceSavingsMovementInput {
  room_id: string; month: string; type: FinanceSavingsMovementType; amount_cents: number; request_id: string;
}
export interface FinanceSavingsResult { snapshot: FinanceSavingsSnapshot; movement: FinanceSavingsMovement; }
export type { CreateCreditCardInput, UpdateCreditCardInput, FinanceCreditCard, CreditCardLimitSummary,
  CreditInvoiceCycle, FinanceCreditCardSummary, FinanceCreditCardDetails, CreateCreditPurchaseInput,
  FinanceCreditPurchase, CreditPurchaseResult, CreditInvoicePurchase, ListCreditPurchasesInput, FinanceCreditPurchasePage } from '../../../backend/src/types/financeCredit';
export type FinancePaymentMethod = 'cash' | 'credit_card';
export type { CreditAnalyticInstallment, CreditInstallmentPage, CreditFutureMonth, CreditFuturePage, CreditRecurringFields,
  CreateCreditRecurringInput, CreditRecurringRule, CreditRecurringResult, CreditRecurringPage } from '../../../backend/src/types/financeCredit';

export type { CreditSettlementResult, CreditInvoiceBalance, CreditInvoicePayment, CreditRefund } from '../../../backend/src/types/financeCredit';
export type { CreditInvoicePage, CreditInvoiceDetails } from '../../../backend/src/types/financeCredit';
export type { CreateSharedCreditPurchaseInput, SharedCreditPurchaseResult, CreateCreditFixedInput, CreditFixedResult, CreditFixedConfirmationResult } from '../../../backend/src/types/financeCredit';
export type { FinanceExpenseChecklistItem, FinanceExpenseChecklistFields, CreateFinanceExpenseChecklistInput } from '../../../backend/src/types/financeExpenseChecklist';
