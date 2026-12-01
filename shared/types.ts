/**
 * API data transfer objects shared by the worker and the frontend.
 */
import type {
  ActivityCategory,
  BookingStatus,
  BookingType,
  CostKind,
  ExpenseCategory,
  FxSource,
  PackingCategory,
  PackingVisibility,
  PaymentStatus,
  PlaceCategory,
  Role,
  SplitMethod,
  TripStatus,
} from './constants';

export interface Versioned {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  isInstanceAdmin: boolean;
}

export interface AuthStatus {
  user: UserDto | null;
  setupRequired: boolean;
  setupEnabled: boolean;
}

export interface TripDto extends Versioned {
  name: string;
  /** A plan ("Erst gemeinsam planen"): no destination/dates yet; hidden from trip lists. */
  isPlan?: boolean;
  destinationCountry: string | null;
  startDate: string;
  endDate: string;
  coverImageUrl: string | null;
  baseCurrency: string;
  localCurrency: string | null;
  description: string | null;
  status: TripStatus;
  archivedAt: string | null;
  originName: string | null;
  originLat: number | null;
  originLng: number | null;
  homeTimezone: string;
  importKey: string | null;
  isDemo: boolean;
  /** Optional daily spending target in the base currency (minor units). */
  dailyBudgetMinor: number | null;
  /** Free-text emergency info (insurance hotline, policy number, …). */
  emergencyNotes: string | null;
  /** Role of the requesting user. */
  role: Role;
}

export interface TripSummaryDto extends TripDto {
  destinationCount: number;
  travelerCount: number;
  /** First trip photo (same order as the album) – cover when none is set. */
  coverPhotoId?: string | null;
}

export interface MemberDto {
  userId: string;
  displayName: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface TravelerDto extends Versioned {
  tripId: string;
  name: string;
  userId: string | null;
  color: string;
  sortOrder: number;
  paypalMe: string | null;
  iban: string | null;
  /** Partner in the same trip (mutual), for couple balances. */
  partnerId: string | null;
}

export interface DestinationDto extends Versioned {
  tripId: string;
  name: string;
  country: string | null;
  arrivalDate: string;
  departureDate: string;
  timezone: string;
  accommodationName: string | null;
  accommodationAddress: string | null;
  accommodationNotes: string | null;
  lat: number | null;
  lng: number | null;
  notes: string | null;
  coverImageUrl: string | null;
  sortOrder: number;
}

export interface ActivityDto extends Versioned {
  tripId: string;
  title: string;
  description: string | null;
  category: ActivityCategory;
  date: string;
  startTime: string | null;
  endTime: string | null;
  locationName: string | null;
  lat: number | null;
  lng: number | null;
  estCostMinor: number | null;
  currency: string | null;
  bookingStatus: BookingStatus;
  completed: boolean;
  notes: string | null;
  placeId: string | null;
  /** Google Place ID – Google content is loaded live, never stored. */
  googlePlaceId?: string | null;
  sortOrder: number;
  createdBy: string | null;
  updatedBy: string | null;
  /** Who takes part; null or empty = everyone. */
  travelerIds?: string[] | null;
}

export interface PlaceDto extends Versioned {
  tripId: string;
  name: string;
  category: PlaceCategory;
  description: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  externalUrl: string | null;
  notes: string | null;
  favorite: boolean;
  destinationId: string | null;
  /** Google Place ID – Google content is loaded live, never stored. */
  googlePlaceId?: string | null;
  createdBy: string | null;
  /** Travelers who gave this place a 👍 (may be missing on offline-created places). */
  votes?: string[];
}

export interface BookingDto extends Versioned {
  tripId: string;
  title: string;
  type: BookingType;
  provider: string | null;
  reference: string | null;
  startDate: string | null;
  startTime: string | null;
  startTimezone: string | null;
  endDate: string | null;
  endTime: string | null;
  endTimezone: string | null;
  fromLocation: string | null;
  toLocation: string | null;
  location: string | null;
  destinationId: string | null;
  fromDestinationId: string | null;
  toDestinationId: string | null;
  priceMinor: number | null;
  currency: string | null;
  personsCount: number | null;
  unitPriceMinor: number | null;
  unitPriceNote: string | null;
  costKind: CostKind;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  paidByTravelerId: string | null;
  clarificationNote: string | null;
  notes: string | null;
  /** Linked wallet expense (prevents double counting). */
  expenseId: string | null;
  /** Flight number such as "PG 123" (flights only; drives check-in reminders). */
  flightNumber?: string | null;
  /** When online check-in was marked as done (ISO timestamp). */
  checkinDoneAt?: string | null;
  /** Down payment recorded as its own wallet expense (Anzahlung), if any. */
  depositExpenseId?: string | null;
  /** Amount of that down payment (booking currency). */
  depositMinor?: number | null;
  /** Travelers this booking applies to (empty = not assigned). */
  travelerIds: string[];
  createdBy: string | null;
}

export interface ExpenseShareDto {
  travelerId: string;
  shareMinor: number;
  baseShareMinor: number;
  weight: number | null;
}

export interface ExpensePayerDto {
  travelerId: string;
  /** Paid amount in the expense currency. */
  amountMinor: number;
  /** Paid amount in the trip base currency. */
  baseAmountMinor: number;
}

export interface ExpenseDto extends Versioned {
  tripId: string;
  title: string;
  amountMinor: number;
  currency: string;
  date: string;
  category: ExpenseCategory;
  paidByTravelerId: string;
  splitMethod: SplitMethod;
  fxRate: string;
  fxSource: FxSource;
  fxDate: string | null;
  baseAmountMinor: number;
  notes: string | null;
  bookingId: string | null;
  shares: ExpenseShareDto[];
  /** Who paid how much (one or more travelers; sums to the total). */
  payers: ExpensePayerDto[];
  /** Paid in cash (lowers the payers' cash on hand). */
  paidCash?: boolean;
  createdBy: string | null;
}

export interface SettlementDto extends Versioned {
  tripId: string;
  fromTravelerId: string;
  toTravelerId: string;
  amountMinor: number;
  currency: string;
  fxRate: string;
  fxSource: FxSource;
  fxDate: string | null;
  baseAmountMinor: number;
  date: string;
  notes: string | null;
  /** Set for automatic deposit-return entries (managed via the deposit). */
  depositId: string | null;
  createdBy: string | null;
}

export type DepositStatus = 'open' | 'returned' | 'partial' | 'kept';
export type DepositMethod = 'cash' | 'card' | 'transfer';

/** A deposit (Kaution): parked money, not a cost unless (partly) kept. */
export interface DepositDto extends Versioned {
  tripId: string;
  title: string;
  amountMinor: number;
  currency: string;
  fxRate: string;
  fxSource: FxSource;
  fxDate: string | null;
  baseAmountMinor: number;
  paidByTravelerId: string;
  /** Who put down how much (deposit currency); sums to amountMinor. */
  payers: { travelerId: string; amountMinor: number }[];
  travelerIds: string[];
  method: DepositMethod;
  date: string;
  returnDate: string | null;
  bookingId: string | null;
  status: DepositStatus;
  /** Kept part in the deposit currency (partial / kept). */
  keptMinor: number | null;
  /** Expense created for the kept part. */
  expenseId: string | null;
  /** Cost paid together with the deposit (joint payment), e.g. the rent. */
  costExpenseId: string | null;
  /** Who got the money back (cash). */
  returnedToTravelerId: string | null;
  resolvedAt: string | null;
  notes: string | null;
  createdBy: string | null;
}

export interface ExchangeRateDto {
  id: string;
  tripId: string;
  currency: string;
  baseCurrency: string;
  rate: string;
  source: 'manual' | 'provider';
  effectiveDate: string;
  createdAt: string;
}

export interface PackingListDto extends Versioned {
  tripId: string | null;
  ownerUserId: string;
  visibility: PackingVisibility;
  isTemplate: boolean;
  name: string;
}

export interface PackingItemDto extends Versioned {
  listId: string;
  name: string;
  category: PackingCategory;
  quantity: number;
  packed: boolean;
  sortOrder: number;
}

export interface InvitationDto {
  id: string;
  tripId: string;
  role: Role;
  travelerId: string | null;
  email: string | null;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

/** Fields recognised on an uploaded receipt / confirmation. */
export interface ExtractedDocument {
  kind: BookingType | null;
  title: string | null;
  provider: string | null;
  reference: string | null;
  startDate: string | null;
  endDate: string | null;
  /** Total in minor units of `currency`. */
  amountMinor: number | null;
  currency: string | null;
  paymentStatus: 'paid' | 'unpaid' | 'partial' | 'unknown';
  /** Name printed as payer / guest, if any. */
  payerName: string | null;
  personsCount: number | null;
  /** Optional details – all map onto existing booking fields. */
  startTime?: string | null;
  endTime?: string | null;
  fromLocation?: string | null;
  toLocation?: string | null;
  /** Hotel address / meeting point. */
  location?: string | null;
  flightNumber?: string | null;
  /** e.g. "Kostenlose Stornierung bis 10.11.2026, 18:00" or "Check-in ab 14:00". */
  deadlines?: string | null;
}

/** Result of analysing a document – nothing of the document itself is stored. */
export interface DocumentAnalysis {
  extracted: ExtractedDocument | null;
}

export interface DocumentDto {
  id: string;
  tripId: string;
  filename: string;
  mime: string;
  size: number;
  bookingId: string | null;
  expenseId: string | null;
  extracted: ExtractedDocument | null;
  status: 'uploaded' | 'analyzed' | 'failed';
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TodoDto extends Versioned {
  tripId: string;
  title: string;
  notes: string | null;
  assigneeTravelerId: string | null;
  dueDate: string | null;
  done: boolean;
  createdBy: string | null;
}

export type CommentEntity = 'booking' | 'place' | 'activity' | 'expense';

export interface CashEventDto {
  id: string;
  travelerId: string;
  kind: 'withdraw' | 'exchange' | 'count';
  currency: string;
  amountMinor: number;
  fromCurrency: string | null;
  fromAmountMinor: number | null;
  feeExpenseId: string | null;
  date: string;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
}

export const AWARD_KEYS = ['haggler', 'planner', 'photographer', 'foodie', 'late'] as const;
export type AwardKey = (typeof AWARD_KEYS)[number];
export const APP_FEATURE_KEYS = ['wallet', 'plan', 'bookings', 'home', 'ideas', 'phrasebook', 'news', 'checkin', 'packing', 'todos', 'search', 'receipt'] as const;
export type AppFeatureKey = (typeof APP_FEATURE_KEYS)[number];
export type StayVerdict = 'longer' | 'right' | 'shorter';

/** "Reise abschließen" – visible to all members of the trip. */
export interface TripFeedbackDto {
  userId: string;
  authorName: string | null;
  rating: number | null;
  comment: string | null;
  stops: Record<string, { stars: number | null; stay: StayVerdict | null }>;
  highlights: { food?: string; moment?: string; never?: string };
  awards: Partial<Record<AwardKey, string>>;
  /** True when this person also answered the app questions (content: owner only). */
  answeredApp: boolean;
  updatedAt: string;
}

/** App survey answers – only the trip owner can read them. */
export interface AppFeedbackDto {
  userId: string;
  authorName: string | null;
  helpful: AppFeatureKey[];
  missing: string | null;
  again: 'yes' | 'maybe' | 'no' | null;
  updatedAt: string;
}

export interface CommentDto {
  id: string;
  entityType: CommentEntity;
  entityId: string;
  userId: string | null;
  authorName: string | null;
  text: string;
  createdAt: string;
}

export interface TripSnapshot {
  trip: TripDto;
  members: MemberDto[];
  travelers: TravelerDto[];
  destinations: DestinationDto[];
  activities: ActivityDto[];
  places: PlaceDto[];
  bookings: BookingDto[];
  expenses: ExpenseDto[];
  settlements: SettlementDto[];
  deposits: DepositDto[];
  /** Receipts / confirmations (metadata only – the file is loaded on demand). */
  documents: DocumentDto[];
  exchangeRates: ExchangeRateDto[];
  packingLists: PackingListDto[];
  packingItems: PackingItemDto[];
  todos?: TodoDto[];
  comments?: CommentDto[];
  feedback?: TripFeedbackDto[];
  cashEvents?: CashEventDto[];
  planIdeas?: PlanIdeaDto[];
  availability?: AvailabilityDto[];
  photos?: PhotoDto[];
  diary?: DiaryDto[];
  /** Server time of the snapshot (ISO). */
  syncedAt: string;
}

// ---------------------------------------------------------------------------
// Sync protocol
// ---------------------------------------------------------------------------

/** 'expense' supports create only (editing money offline stays off). */
export type SyncEntity = 'activity' | 'place' | 'packing_list' | 'packing_item' | 'expense';
export type SyncAction = 'create' | 'update' | 'delete' | 'reorder';

export interface SyncOperation {
  /** Stable client-generated UUID – makes the operation idempotent. */
  opId: string;
  entity: SyncEntity;
  action: SyncAction;
  /** Entity ID (client-generated UUID for creates). */
  id: string;
  /** Version the client based its change on (update/delete). */
  baseVersion?: number;
  data?: Record<string, unknown>;
  /** Client timestamp, informational only. */
  clientTime?: string;
}

export type SyncResultStatus = 'applied' | 'duplicate' | 'conflict' | 'rejected';

export interface SyncResult {
  opId: string;
  status: SyncResultStatus;
  /** Current server version of the entity (null when deleted). */
  entity?: unknown;
  error?: { code: string; message: string };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/** "Wohin als Nächstes?" – destination ideas with votes (attached to a trip). */
export interface PlanIdeaDto {
  id: string;
  title: string;
  countryIso: string | null;
  note: string | null;
  createdBy: string | null;
  authorName: string | null;
  createdAt: string;
  /** user ids that voted for it */
  votes: string[];
}

/** When a member has time: inclusive ISO date ranges. */
export interface AvailabilityDto {
  userId: string;
  name: string | null;
  ranges: { from: string; to: string }[];
  updatedAt: string;
}

/** Photo metadata – the image itself is loaded on demand. */
export interface PhotoDto {
  id: string;
  destinationId: string | null;
  userId: string | null;
  authorName: string | null;
  mime: string;
  size: number;
  caption: string | null;
  date: string | null;
  createdAt: string;
}

/** One short diary note per person and day (visible to the group). */
export interface DiaryDto {
  userId: string;
  authorName: string | null;
  date: string;
  text: string;
  updatedAt: string;
}

/** Someone the user has travelled with (for picking plan members). */
export interface CoTravelerDto {
  userId: string;
  displayName: string;
  /** Names of shared trips, newest first. */
  trips: string[];
}

/** "Freunde einladen": a personal link to create a TRAVIO account. */
export interface AppInviteDto {
  id: string;
  note: string | null;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  usedByName: string | null;
  status: 'open' | 'used' | 'expired' | 'revoked';
}
