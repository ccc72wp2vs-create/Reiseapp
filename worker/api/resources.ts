/**
 * Trip-scoped resources: activities, places, bookings, wallet, packing, sync.
 */
import { z } from 'zod';
import { Hono } from 'hono';
import {
  activityCreateSchema,
  activityReorderSchema,
  activityUpdateSchema,
  bookingCreateSchema,
  bookingToExpenseSchema,
  bookingDepositSchema,
  commentCreateSchema,
  feedbackSchema,
  cashEventSchema,
  todoCreateSchema,
  todoUpdateSchema,
  bookingSyncExpenseSchema,
  bookingUpdateSchema,
  depositCreateSchema,
  depositResolveSchema,
  depositUpdateSchema,
  jointPaymentSchema,
  exchangeRateCreateSchema,
  expenseCreateSchema,
  expenseUpdateSchema,
  packingItemCreateSchema,
  packingItemUpdateSchema,
  packingListCreateSchema,
  packingListUpdateSchema,
  placeCreateSchema,
  placeUpdateSchema,
  settlementCreateSchema,
  syncRequestSchema,
  assistantPreferencesSchema,
  assistantRequestSchema,
  googleDistanceSchema,
  googleNearbySchema,
  googleUiLoadsSchema,
  planIdeaSchema,
  planVoteSchema,
  availabilitySchema,
  photoUpdateSchema,
  diarySchema,
} from '../../shared/schemas';
import { computeBalances, suggestSettlements } from '../../shared/finance';
import { allocate } from '../../shared/money';
import { remainingMinor } from '../../shared/costs';
import type { ExpenseCategory } from '../../shared/constants';
import type { ActivityDto, BookingDto, ExpenseDto, TodoDto } from '../../shared/types';
import {
  activitySpec,
  bookingSpec,
  placeSpec,
  deleteEntity,
  getEntity,
  insertEntity,
  todoSpec,
  unwrapUpdate,
  updateEntity,
  type DeleteResult,
  type UpdateResult,
} from '../db/entity';
import { ApiError } from '../lib/errors';
import { nowIso, uuid } from '../lib/util';
import { currentUser, loadTripAccess, parseJson, requireRole } from '../middleware/core';
import * as packing from '../services/packing';
import * as plan from '../services/plan';
import { processSyncOps } from '../services/sync';
import { setVote } from '../services/votes';
import * as deposits from '../services/deposits';
import * as docs from '../services/documents';
import { attachTravelersOne, setBookingTravelers } from '../services/bookings';
import { audit } from '../services/trips';
import * as wallet from '../services/wallet';
import * as fx from '../services/fx';
import * as news from '../services/news';
import { notifyExpense } from '../services/push';
import * as assistant from '../services/assistant';
import * as google from '../services/google';
import * as geoapify from '../services/geoapify';
import * as maps from '../services/maps';
import { buildSnapshot } from '../services/trips';
import type { AppContext, AppEnv } from '../types';
import { versionQuery } from './trips';
import * as feedback from '../services/feedback';
import * as cash from '../services/cash';
import * as extras from '../services/extras';

const r = new Hono<AppEnv>();
r.use('/:tripId/*', loadTripAccess);

function deleted<T>(res: DeleteResult<T>, label: string) {
  if (res.status === 'not_found') throw new ApiError('not_found', `${label} nicht gefunden`);
  if (res.status === 'conflict') {
    throw new ApiError('version_conflict', `${label} wurde inzwischen geändert.`, { current: res.entity });
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------

r.post('/:tripId/activities', async (c) => {
  requireRole(c, 'editor');
  const input = await parseJson(c, activityCreateSchema);
  const activity = await plan.createActivity(c.env.DB, c.get('trip').tripId, currentUser(c).id, input);
  return c.json({ activity }, 201);
});

r.patch('/:tripId/activities/:id', async (c) => {
  requireRole(c, 'editor');
  const { version, ...patch } = await parseJson(c, activityUpdateSchema);
  const res = await plan.updateActivity(c.env.DB, c.get('trip').tripId, currentUser(c).id, c.req.param('id'), version, patch);
  return c.json({ activity: unwrapUpdate(res, 'Aktivität') });
});

r.delete('/:tripId/activities/:id', async (c) => {
  requireRole(c, 'editor');
  return c.json(deleted(await plan.deleteActivity(c.env.DB, c.get('trip').tripId, c.req.param('id'), versionQuery(c)), 'Aktivität'));
});

r.post('/:tripId/activities/reorder', async (c) => {
  requireRole(c, 'editor');
  await plan.reorderActivities(c.env.DB, c.get('trip').tripId, await parseJson(c, activityReorderSchema));
  return c.json({ ok: true });
});

r.post('/:tripId/activities/:id/duplicate', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const src = await getEntity<ActivityDto>(c.env.DB, activitySpec, t.tripId, c.req.param('id'));
  if (!src) throw new ApiError('not_found', 'Aktivität nicht gefunden');
  const { id: _id, version: _v, createdAt: _c, updatedAt: _u, tripId: _t, sortOrder: _s, createdBy: _cb, updatedBy: _ub, ...rest } = src;
  const activity = await plan.createActivity(c.env.DB, t.tripId, currentUser(c).id, { ...rest, completed: false });
  return c.json({ activity }, 201);
});

// ---------------------------------------------------------------------------
// To-dos (group list with who is responsible)
// ---------------------------------------------------------------------------

r.post('/:tripId/todos', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const todo = await insertEntity<TodoDto>(c.env.DB, todoSpec, t.tripId, await parseJson(c, todoCreateSchema), { created_by: currentUser(c).id });
  return c.json({ todo }, 201);
});

r.patch('/:tripId/todos/:id', async (c) => {
  requireRole(c, 'editor');
  const { version, ...patch } = await parseJson(c, todoUpdateSchema);
  const res = await updateEntity<TodoDto>(c.env.DB, todoSpec, c.get('trip').tripId, c.req.param('id'), version, patch);
  return c.json({ todo: unwrapUpdate(res, 'To-do') });
});

r.delete('/:tripId/todos/:id', async (c) => {
  requireRole(c, 'editor');
  const res = await deleteEntity(c.env.DB, todoSpec, c.get('trip').tripId, c.req.param('id'));
  if (res.status === 'not_found') throw new ApiError('not_found', 'To-do nicht gefunden');
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Comments on bookings, places, activities and expenses
// ---------------------------------------------------------------------------

const COMMENT_TABLES = { booking: 'bookings', place: 'saved_places', activity: 'activities', expense: 'expenses' } as const;

r.post('/:tripId/comments', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const input = await parseJson(c, commentCreateSchema);
  const exists = await c.env.DB.prepare(`SELECT 1 FROM ${COMMENT_TABLES[input.entityType as keyof typeof COMMENT_TABLES]} WHERE id = ? AND trip_id = ?`).bind(input.entityId, t.tripId).first();
  if (!exists) throw new ApiError('not_found', 'Eintrag nicht gefunden');
  const id = uuid();
  const now = nowIso();
  await c.env.DB.prepare('INSERT INTO comments (id, trip_id, entity_type, entity_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, t.tripId, input.entityType, input.entityId, currentUser(c).id, input.text, now)
    .run();
  return c.json({ comment: { id, ...input, userId: currentUser(c).id, authorName: currentUser(c).displayName, createdAt: now } }, 201);
});

// ---------------------------------------------------------------------------
// Cash on hand
// ---------------------------------------------------------------------------

r.post('/:tripId/cash', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const input = await parseJson(c, cashEventSchema);
  // ATM / exchange fee: a real personal cost of this traveler (not paid in cash).
  let feeExpenseId: string | null = null;
  if (input.feeMinor && input.kind !== 'count') {
    const feeCurrency = input.kind === 'exchange' ? input.fromCurrency! : input.currency;
    const rate = feeCurrency === t.baseCurrency ? null : await c.env.DB.prepare('SELECT rate FROM exchange_rates WHERE trip_id = ? AND currency = ? ORDER BY effective_date DESC LIMIT 1').bind(t.tripId, feeCurrency).first<{ rate: string }>();
    if (feeCurrency !== t.baseCurrency && !rate) throw new ApiError('validation_failed', `Für die Gebühr fehlt ein Kurs ${feeCurrency} → ${t.baseCurrency}`);
    const fee = await wallet.createExpense(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, {
      title: input.kind === 'exchange' ? 'Wechselgebühr' : 'Automatengebühr',
      amountMinor: input.feeMinor,
      currency: feeCurrency,
      date: input.date,
      category: 'other',
      paidByTravelerId: input.travelerId,
      splitMethod: 'equal',
      splits: [{ travelerId: input.travelerId }],
      ...(rate ? { fxRate: rate.rate, fxSource: 'cached' as const, fxDate: input.date } : {}),
      notes: 'Automatisch aus dem Bargeld-Eintrag erstellt.',
    });
    feeExpenseId = fee.id;
  }
  const event = await cash.createCashEvent(c.env.DB, t.tripId, currentUser(c).id, input, feeExpenseId);
  return c.json({ event }, 201);
});

r.delete('/:tripId/cash/:id', async (c) => {
  requireRole(c, 'editor');
  if (!(await cash.deleteCashEvent(c.env.DB, c.get('trip').tripId, c.req.param('id')))) throw new ApiError('not_found', 'Eintrag nicht gefunden');
  return c.json({ ok: true });
});

/** "Reise abschließen": own feedback (upsert); members may give it, also viewers. */
r.put('/:tripId/feedback', async (c) => {
  const t = c.get('trip');
  await feedback.saveFeedback(c.env.DB, t.tripId, currentUser(c).id, await parseJson(c, feedbackSchema));
  return c.json({ feedback: await feedback.listFeedback(c.env.DB, t.tripId) });
});

/** App survey answers – trip owner only. */
r.get('/:tripId/feedback/app', async (c) => {
  requireRole(c, 'owner');
  return c.json({ items: await feedback.listAppFeedback(c.env.DB, c.get('trip').tripId) });
});

// ---------------------------------------------------------------------------
// "Wohin als Nächstes?" + date poll (all members, also viewers)
// ---------------------------------------------------------------------------

r.post('/:tripId/plan-ideas', async (c) => {
  const t = c.get('trip');
  await extras.addIdea(c.env.DB, t.tripId, currentUser(c).id, await parseJson(c, planIdeaSchema));
  return c.json({ ideas: await extras.listIdeas(c.env.DB, t.tripId) }, 201);
});

r.put('/:tripId/plan-ideas/:id/vote', async (c) => {
  const t = c.get('trip');
  const { on } = await parseJson(c, planVoteSchema);
  await extras.voteIdea(c.env.DB, t.tripId, c.req.param('id'), currentUser(c).id, on);
  return c.json({ ideas: await extras.listIdeas(c.env.DB, t.tripId) });
});

r.delete('/:tripId/plan-ideas/:id', async (c) => {
  const t = c.get('trip');
  if (!(await extras.deleteIdea(c.env.DB, t.tripId, c.req.param('id'), currentUser(c).id, t.role === 'owner'))) throw new ApiError('not_found', 'Idee nicht gefunden');
  return c.json({ ideas: await extras.listIdeas(c.env.DB, t.tripId) });
});

r.put('/:tripId/availability', async (c) => {
  const t = c.get('trip');
  const { ranges } = await parseJson(c, availabilitySchema);
  await extras.saveAvailability(c.env.DB, t.tripId, currentUser(c).id, ranges);
  return c.json({ availability: await extras.listAvailability(c.env.DB, t.tripId) });
});

// ---------------------------------------------------------------------------
// Photos (resized on the device) and diary
// ---------------------------------------------------------------------------

r.post('/:tripId/photos', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const mime = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const q = (k: string) => c.req.query(k)?.trim() || null;
  const date = q('date');
  const photo = await extras.addPhoto(c.env.DB, t.tripId, currentUser(c).id, {
    mime,
    bytes: new Uint8Array(await c.req.arrayBuffer()),
    destinationId: q('destinationId'),
    caption: q('caption')?.slice(0, 200) ?? null,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
  });
  return c.json({ photo }, 201);
});

r.get('/:tripId/photos/:id/file', async (c) => {
  const f = await extras.getPhotoFile(c.env.DB, c.get('trip').tripId, c.req.param('id'));
  return new Response(f.bytes, {
    headers: { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
});

r.patch('/:tripId/photos/:id', async (c) => {
  requireRole(c, 'editor');
  await extras.updatePhoto(c.env.DB, c.get('trip').tripId, c.req.param('id'), await parseJson(c, photoUpdateSchema));
  return c.json({ ok: true });
});

r.delete('/:tripId/photos/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  if (!(await extras.deletePhoto(c.env.DB, t.tripId, c.req.param('id'), currentUser(c).id, t.role === 'owner'))) throw new ApiError('not_found', 'Foto nicht gefunden');
  return c.json({ ok: true });
});

r.put('/:tripId/diary', async (c) => {
  const t = c.get('trip');
  const { date, text } = await parseJson(c, diarySchema);
  await extras.saveDiary(c.env.DB, t.tripId, currentUser(c).id, date, text);
  return c.json({ diary: await extras.listDiary(c.env.DB, t.tripId) });
});

/** Own comments only (owners may remove any). */
r.delete('/:tripId/comments/:id', async (c) => {
  const t = c.get('trip');
  const res = await c.env.DB.prepare(`DELETE FROM comments WHERE id = ? AND trip_id = ? AND (user_id = ? OR ? = 'owner')`)
    .bind(c.req.param('id'), t.tripId, currentUser(c).id, t.role)
    .run();
  if (!res.meta.changes) throw new ApiError('not_found', 'Kommentar nicht gefunden');
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Saved places
// ---------------------------------------------------------------------------

r.post('/:tripId/places', async (c) => {
  requireRole(c, 'editor');
  const place = await plan.createPlace(c.env.DB, c.get('trip').tripId, currentUser(c).id, await parseJson(c, placeCreateSchema));
  return c.json({ place }, 201);
});

r.patch('/:tripId/places/:id', async (c) => {
  requireRole(c, 'editor');
  const { version, ...patch } = await parseJson(c, placeUpdateSchema);
  const res = await plan.updatePlace(c.env.DB, c.get('trip').tripId, c.req.param('id'), version, patch);
  return c.json({ place: unwrapUpdate(res, 'Ort') });
});

/** 👍 vote – any member (also viewers) may vote with their own traveler. */
r.put('/:tripId/places/:id/vote', async (c) => {
  const { vote } = await parseJson(c, z.object({ vote: z.boolean() }));
  const votes = await setVote(c.env.DB, c.get('trip').tripId, currentUser(c).id, c.req.param('id'), vote);
  return c.json({ votes });
});

r.delete('/:tripId/places/:id', async (c) => {
  requireRole(c, 'editor');
  return c.json(deleted(await plan.deletePlace(c.env.DB, c.get('trip').tripId, c.req.param('id'), versionQuery(c)), 'Ort'));
});

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

function checkBookingDates(b: { startDate?: string | null; endDate?: string | null; startTime?: string | null; endTime?: string | null }) {
  if (b.startDate && b.endDate && b.endDate < b.startDate) {
    throw new ApiError('validation_failed', 'Ende liegt vor dem Beginn', [{ path: 'endDate' }]);
  }
}

r.post('/:tripId/bookings', async (c) => {
  requireRole(c, 'editor');
  const tripId = c.get('trip').tripId;
  const { travelerIds, ...input } = await parseJson(c, bookingCreateSchema);
  checkBookingDates(input);
  const booking = await insertEntity<BookingDto>(c.env.DB, bookingSpec, tripId, input, { created_by: currentUser(c).id });
  if (travelerIds?.length) await setBookingTravelers(c.env.DB, tripId, booking.id, travelerIds);
  return c.json({ booking: await attachTravelersOne(c.env.DB, tripId, booking) }, 201);
});

r.patch('/:tripId/bookings/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const { version, travelerIds, ...patch } = await parseJson(c, bookingUpdateSchema);
  const cur = await getEntity<BookingDto>(c.env.DB, bookingSpec, t.tripId, c.req.param('id'));
  if (!cur) throw new ApiError('not_found', 'Buchung nicht gefunden');
  const merged = { ...cur, ...patch };
  checkBookingDates(merged);
  if ((merged.priceMinor != null || merged.unitPriceMinor != null) && !merged.currency) {
    throw new ApiError('validation_failed', 'Währung fehlt', [{ path: 'currency' }]);
  }
  const res: UpdateResult<BookingDto> = await updateEntity(c.env.DB, bookingSpec, t.tripId, cur.id, version, patch);
  const booking = unwrapUpdate(res, 'Buchung');
  if (travelerIds) await setBookingTravelers(c.env.DB, t.tripId, booking.id, travelerIds);
  return c.json({ booking: await attachTravelersOne(c.env.DB, t.tripId, booking) });
});

r.delete('/:tripId/bookings/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const res = deleted(await deleteEntity(c.env.DB, bookingSpec, t.tripId, c.req.param('id'), versionQuery(c)), 'Buchung');
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'booking', entityId: c.req.param('id'), action: 'delete' });
  return c.json(res);
});

const BOOKING_TO_EXPENSE_CATEGORY: Record<BookingDto['type'], ExpenseCategory> = {
  flight: 'transportation',
  ferry: 'transportation',
  train: 'transportation',
  bus: 'transportation',
  car: 'transportation',
  hotel: 'accommodation',
  activity: 'activities',
  other: 'other',
};

/**
 * Transfers a booking's actual, paid price into the group wallet exactly
 * once. Estimates/budget caps and unpaid bookings are refused so that planned
 * amounts never appear as spent money.
 */
r.post('/:tripId/bookings/:id/expense', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const input = await parseJson(c, bookingToExpenseSchema);
  const b = await getEntity<BookingDto>(c.env.DB, bookingSpec, t.tripId, c.req.param('id'));
  if (!b) throw new ApiError('not_found', 'Buchung nicht gefunden');
  if (b.expenseId) throw new ApiError('conflict', 'Diese Buchung ist bereits in der Reisekasse erfasst');
  if (b.priceMinor == null || !b.currency) throw new ApiError('validation_failed', 'Die Buchung hat keinen Preis');
  if (b.costKind !== 'actual') {
    throw new ApiError('validation_failed', 'Schätzungen und Budgetgrenzen können nicht als Ausgabe erfasst werden');
  }
  if (b.bookingStatus === 'cancelled') throw new ApiError('validation_failed', 'Stornierte Buchungen können nicht erfasst werden');
  if (b.paymentStatus !== 'paid') {
    throw new ApiError('validation_failed', 'Bitte die Buchung zuerst als „bezahlt“ markieren');
  }
  const rest = remainingMinor(b);
  if (rest <= 0) throw new ApiError('validation_failed', 'Die Anzahlung deckt bereits den ganzen Preis.');
  const expense = await wallet.createExpense(
    c.env.DB,
    t.tripId,
    t.baseCurrency,
    currentUser(c).id,
    {
      // With a recorded down payment only the rest goes to the wallet now.
      title: b.depositMinor ? `${b.title} – Restzahlung` : b.title,
      amountMinor: rest,
      currency: b.currency,
      date: input.date ?? b.startDate ?? new Date().toISOString().slice(0, 10),
      category: BOOKING_TO_EXPENSE_CATEGORY[b.type],
      paidByTravelerId: input.eachPaidOwn ? input.participantIds[0] : input.paidByTravelerId,
      // "Jede:r hat selbst bezahlt": every participant paid exactly their equal share.
      payers: input.eachPaidOwn
        ? allocate(rest, input.participantIds.map(() => 1)).map((amountMinor, i) => ({ travelerId: input.participantIds[i], amountMinor }))
        : undefined,
      splitMethod: 'equal',
      splits: input.participantIds.map((travelerId) => ({ travelerId })),
      fxRate: input.fxRate,
      fxSource: 'manual',
      notes: 'Aus Buchung übernommen',
    },
    b.id,
  );
  return c.json({ expense }, 201);
});

/**
 * Anzahlung: records a down payment as its own wallet expense (who paid, for
 * whom) and links it to the booking. The rest stays open until the booking is
 * marked as paid – then only the remaining amount goes to the wallet.
 */
r.post('/:tripId/bookings/:id/deposit', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const input = await parseJson(c, bookingDepositSchema);
  const b = await getEntity<BookingDto>(c.env.DB, bookingSpec, t.tripId, c.req.param('id'));
  if (!b) throw new ApiError('not_found', 'Buchung nicht gefunden');
  if (b.expenseId) throw new ApiError('conflict', 'Diese Buchung ist bereits vollständig in der Reisekasse.');
  if (b.depositExpenseId) throw new ApiError('conflict', 'Für diese Buchung ist schon eine Anzahlung erfasst.');
  if (b.priceMinor == null || !b.currency) throw new ApiError('validation_failed', 'Bitte zuerst den Gesamtpreis eintragen.');
  if (input.amountMinor >= b.priceMinor) throw new ApiError('validation_failed', 'Die Anzahlung muss kleiner als der Gesamtpreis sein.');
  const expense = await wallet.createExpense(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, {
    title: `${b.title} – Anzahlung`,
    amountMinor: input.amountMinor,
    currency: b.currency,
    date: input.date,
    category: BOOKING_TO_EXPENSE_CATEGORY[b.type],
    paidByTravelerId: input.paidByTravelerId,
    splitMethod: 'equal',
    splits: input.participantIds.map((travelerId) => ({ travelerId })),
    fxRate: input.fxRate,
    fxSource: 'manual',
    notes: 'Anzahlung zur Buchung',
  });
  await c.env.DB.prepare(
    "UPDATE bookings SET deposit_expense_id = ?, payment_status = CASE WHEN payment_status = 'paid' THEN 'paid' ELSE 'partial' END, version = version + 1, updated_at = ? WHERE id = ? AND trip_id = ?",
  )
    .bind(expense.id, nowIso(), b.id, t.tripId)
    .run();
  return c.json({ expense }, 201);
});

/** Removes a recorded down payment (and its wallet expense). */
r.delete('/:tripId/bookings/:id/deposit', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const b = await getEntity<BookingDto>(c.env.DB, bookingSpec, t.tripId, c.req.param('id'));
  if (!b?.depositExpenseId) throw new ApiError('not_found', 'Keine Anzahlung erfasst');
  await c.env.DB.prepare(
    "UPDATE bookings SET deposit_expense_id = NULL, payment_status = CASE WHEN payment_status = 'partial' THEN 'unpaid' ELSE payment_status END, version = version + 1, updated_at = ? WHERE id = ? AND trip_id = ?",
  )
    .bind(nowIso(), b.id, t.tripId)
    .run();
  await wallet.deleteExpense(c.env.DB, t.tripId, b.depositExpenseId);
  return c.json({ ok: true });
});

/** Booking price changed after it was transferred: update the linked expense to match. */
r.post('/:tripId/bookings/:id/sync-expense', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const input = await parseJson(c, bookingSyncExpenseSchema);
  const b = await getEntity<BookingDto>(c.env.DB, bookingSpec, t.tripId, c.req.param('id'));
  if (!b) throw new ApiError('not_found', 'Buchung nicht gefunden');
  if (!b.expenseId) throw new ApiError('validation_failed', 'Die Buchung ist nicht in der Reisekasse erfasst');
  if (b.priceMinor == null || !b.currency) throw new ApiError('validation_failed', 'Die Buchung hat keinen Preis');
  const expense = await wallet.syncExpenseAmount(c.env.DB, t.tripId, t.baseCurrency, b.expenseId, remainingMinor(b), b.currency, input.fxRate);
  return c.json({ expense });
});

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------

r.post('/:tripId/expenses', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const expense = await wallet.createExpense(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, await parseJson(c, expenseCreateSchema));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'expense', entityId: expense.id, action: 'create' });
  // Push to the others who have a share ("Lilli: Inas Restaurant – dein Anteil 755 ฿"); never blocks the answer.
  c.executionCtx?.waitUntil?.(notifyExpense(c.env, t.tripId, currentUser(c).id, expense).catch(() => undefined));
  return c.json({ expense }, 201);
});

r.put('/:tripId/expenses/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const { version, ...input } = await parseJson(c, expenseUpdateSchema);
  const expense = await wallet.updateExpense(c.env.DB, t.tripId, t.baseCurrency, c.req.param('id'), version, input);
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'expense', entityId: expense.id, action: 'update' });
  return c.json({ expense });
});

r.delete('/:tripId/expenses/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const e = await wallet.deleteExpense(c.env.DB, t.tripId, c.req.param('id'), versionQuery(c));
  await audit(c.env.DB, {
    tripId: t.tripId,
    userId: currentUser(c).id,
    entity: 'expense',
    entityId: e.id,
    action: 'delete',
    summary: `${e.title}: ${e.amountMinor} ${e.currency}`,
  });
  return c.json({ ok: true });
});

r.post('/:tripId/settlements', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const settlement = await wallet.createSettlement(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, await parseJson(c, settlementCreateSchema));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'settlement', entityId: settlement.id, action: 'create' });
  return c.json({ settlement }, 201);
});

// ---------------------------------------------------------------------------
// Deposits (Kautionen)
// ---------------------------------------------------------------------------

r.post('/:tripId/deposits', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const deposit = await deposits.createDeposit(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, await parseJson(c, depositCreateSchema));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'deposit', entityId: deposit.id, action: 'create' });
  return c.json({ deposit }, 201);
});

// ---------------------------------------------------------------------------
// Documents (receipts / confirmations)
// ---------------------------------------------------------------------------

/**
 * Analyse a receipt / confirmation – in memory only. Returns the recognised
 * fields; the file is not stored. Saving happens via the normal booking /
 * expense endpoints after the user confirmed the data.
 */
r.post('/:tripId/documents/analyze', async (c) => {
  requireRole(c, 'editor');
  const mime = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const name = decodeURIComponent(c.req.header('x-filename') ?? 'Beleg');
  const extracted = await docs.analyzeOnly(c.env.AI, { name, mime, bytes: new Uint8Array(await c.req.arrayBuffer()) });
  return c.json({ extracted });
});

// ---------------------------------------------------------------------------
// "Frag TRAVIO" – answers from the trip's own data; proposals are executed
// by the client through the regular endpoints above after confirmation.
// Nothing of the conversation is stored.
// ---------------------------------------------------------------------------

r.post('/:tripId/assistant', async (c) => {
  const t = c.get('trip');
  const user = currentUser(c);
  const request = await parseJson(c, assistantRequestSchema);
  const snap = await buildSnapshot(c.env.DB, t.tripId, t.role, user.id);
  if (!snap) throw new ApiError('not_found', 'Reise nicht gefunden');
  return c.json(await assistant.askAssistant(c.env, { snap, userId: user.id, role: t.role, request }));
});

r.get('/:tripId/assistant/preferences', async (c) => {
  return c.json({ preferences: await assistant.getPreferences(c.env.DB, currentUser(c).id) });
});

r.put('/:tripId/assistant/preferences', async (c) => {
  const prefs = await parseJson(c, assistantPreferencesSchema);
  return c.json({ preferences: await assistant.setPreferences(c.env.DB, currentUser(c).id, prefs) });
});

// ---------------------------------------------------------------------------
// Google Maps Platform – live data, nothing of it is stored (only place IDs
// the user explicitly saves via the normal place/activity endpoints).
// ---------------------------------------------------------------------------

async function originFor(c: AppContext, location: { lat: number; lng: number } | null | undefined) {
  if (location) return { ...location, label: 'deinem Standort' };
  const t = c.get('trip');
  const snap = await buildSnapshot(c.env.DB, t.tripId, t.role, currentUser(c).id);
  if (!snap) throw new ApiError('not_found', 'Reise nicht gefunden');
  return maps.travelOrigin(snap, null);
}

r.get('/:tripId/maps/config', async (c) => {
  const g = google.googleConfig(c.env);
  const provider = maps.provider(c.env);
  c.header('Cache-Control', 'no-store');
  return c.json({
    enabled: !!provider,
    provider,
    // Browser key only needed (and only sent) for Google's Places UI Kit.
    browserKey: provider === 'google' ? g.browserKey : null,
    routing: !!provider,
  });
});

r.get('/:tripId/maps/usage', async (c) => {
  requireRole(c, 'owner');
  return c.json({
    provider: maps.provider(c.env),
    geoapify: { day: geoapify.day(), used: await geoapify.creditsUsedToday(c.env.DB), limit: geoapify.geoapifyConfig(c.env).dailyCredits },
    google: { month: google.month(), usage: await google.usage(c.env.DB, c.env) },
  });
});

r.post('/:tripId/maps/nearby', async (c) => {
  const input = await parseJson(c, googleNearbySchema);
  const origin = await originFor(c, input.location);
  c.header('Cache-Control', 'no-store');
  return c.json(
    await maps.nearby(c.env, { category: input.category ?? null, query: input.query ?? null, origin, mode: input.mode, maxMinutes: input.maxMinutes ?? null, limit: input.limit }),
  );
});

/** Map point suggestions for a saved place without coordinates (OpenStreetMap). */
r.post('/:tripId/maps/geocode', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const { placeId } = await parseJson(c, z.object({ placeId: z.string().uuid() }));
  const place = await c.env.DB.prepare(
    `SELECT p.name, p.address, d.name AS dest, d.lat, d.lng FROM saved_places p LEFT JOIN destinations d ON d.id = p.destination_id WHERE p.id = ? AND p.trip_id = ?`,
  )
    .bind(placeId, t.tripId)
    .first<{ name: string; address: string | null; dest: string | null; lat: number | null; lng: number | null }>();
  if (!place) throw new ApiError('not_found', 'Ort nicht gefunden');
  const near = place.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : null;
  // Strip list notes like "(Tour)" or "Railay / Phra Nang Beach (Longtail …)" to the searchable part.
  const text = [place.name.replace(/\(.*?\)/g, '').split(/·|\//)[0].trim(), place.address && place.address !== place.dest ? place.address : place.dest].filter(Boolean).join(', ');
  c.header('Cache-Control', 'no-store');
  return c.json({ candidates: await geoapify.geocode(c.env, text, near), attribution: '© OpenStreetMap contributors · Powered by Geoapify' });
});

r.post('/:tripId/maps/distance', async (c) => {
  const input = await parseJson(c, googleDistanceSchema);
  const origin = await originFor(c, input.location);
  let to: { lat: number; lng: number } | { placeId: string };
  if (input.googlePlaceId) to = { placeId: input.googlePlaceId };
  else {
    const place = input.placeId ? await getEntity<{ lat: number | null; lng: number | null; googlePlaceId?: string | null }>(c.env.DB, placeSpec, c.get('trip').tripId, input.placeId) : null;
    if (!place) throw new ApiError('not_found', 'Ort nicht gefunden');
    if (place.lat != null && place.lng != null) to = { lat: place.lat, lng: place.lng };
    else if (place.googlePlaceId) to = { placeId: place.googlePlaceId };
    else throw new ApiError('validation_failed', 'Für diesen Ort sind keine Koordinaten hinterlegt.');
  }
  const res = await maps.distance(c.env, origin, to, input.mode);
  c.header('Cache-Control', 'no-store');
  return c.json({ origin, mode: input.mode, provider: maps.provider(c.env), ...(res === 'no_route' ? { noRoute: true } : { noRoute: false, ...res }) });
});

/**
 * "Spätestens losfahren": travel time from the stay at the departure stop to
 * the booking's departure point (geocoded, 2 map credits). OSM/Geoapify only.
 */
r.post('/:tripId/maps/departure', async (c) => {
  const t = c.get('trip');
  const { bookingId } = await parseJson(c, z.object({ bookingId: z.string().uuid() }));
  c.header('Cache-Control', 'no-store');
  const b = await getEntity<BookingDto>(c.env.DB, bookingSpec, t.tripId, bookingId);
  if (!b) throw new ApiError('not_found', 'Buchung nicht gefunden');
  const text = (b.fromLocation ?? '').trim();
  if (!text || maps.provider(c.env) !== 'geoapify') return c.json({ available: false });
  const snap = await buildSnapshot(c.env.DB, t.tripId, t.role, currentUser(c).id);
  if (!snap) throw new ApiError('not_found', 'Reise nicht gefunden');
  const dest = snap.destinations.find((d) => d.id === b.fromDestinationId);
  const stay = dest && snap.places.find((p) => p.destinationId === dest.id && p.category === 'accommodation' && p.lat != null && p.lng != null);
  let origin: { lat: number; lng: number; label: string };
  if (stay) origin = { lat: stay.lat!, lng: stay.lng!, label: stay.name };
  else if (dest?.lat != null && dest.lng != null) origin = { lat: dest.lat, lng: dest.lng, label: dest.name };
  else {
    try {
      origin = maps.travelOrigin(snap, null);
    } catch {
      return c.json({ available: false });
    }
  }
  const [target] = await geoapify.geocode(c.env, text.replace(/\(.*?\)/g, ' ').trim() || text, origin);
  if (!target) return c.json({ available: false });
  const res = await maps.distance(c.env, origin, target, 'DRIVE');
  if (res === 'no_route') return c.json({ available: false });
  return c.json({ available: true, from: origin.label, to: target.name, ...res, attribution: '© OpenStreetMap contributors · Powered by Geoapify' });
});

/** The browser asks before rendering Places UI Kit elements (internal monthly limit). */
r.post('/:tripId/google/ui-loads', async (c) => {
  const { count } = await parseJson(c, googleUiLoadsSchema);
  const cfg = google.googleConfig(c.env);
  if (!cfg.browserKey) throw new ApiError('service_unavailable', 'Google Maps ist noch nicht eingerichtet.');
  const ok = await google.reserve(c.env.DB, google.SKU.uiKit, count, cfg.limits[google.SKU.uiKit]);
  if (!ok) throw new ApiError('rate_limited', 'Das Monatslimit für Google-Ortsinfos ist erreicht.');
  return c.json({ ok: true });
});

/** Finds the Google place for a saved TRAVIO place (own name + coordinates) – returns only an ID. */
r.post('/:tripId/google/match/:placeId', async (c) => {
  requireRole(c, 'editor');
  const place = await getEntity<{ name: string; lat: number | null; lng: number | null }>(c.env.DB, placeSpec, c.get('trip').tripId, c.req.param('placeId'));
  if (!place) throw new ApiError('not_found', 'Ort nicht gefunden');
  if (place.lat == null || place.lng == null) throw new ApiError('validation_failed', 'Für diesen Ort sind keine Koordinaten hinterlegt.');
  const ids = await google.searchPlaceIds(c.env, { query: place.name, type: null, center: { lat: place.lat, lng: place.lng }, radiusM: 2000, max: 1 });
  return c.json({ googlePlaceId: ids[0] ?? null });
});

/** Links an existing expense to the booking it pays for (prevents double counting). */
r.post('/:tripId/expenses/:id/link-booking', async (c) => {
  requireRole(c, 'editor');
  const { bookingId } = await parseJson(c, z.object({ bookingId: z.string().uuid() }));
  const expense = await wallet.linkExpenseToBooking(c.env.DB, c.get('trip').tripId, c.req.param('id'), bookingId);
  return c.json({ expense });
});

/** Pasted e-mail / confirmation text – analysed in memory, never stored. */
/** Receipt photo → line items for splitting (in memory, nothing stored). */
r.post('/:tripId/documents/receipt-items', async (c) => {
  requireRole(c, 'editor');
  const mime = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  c.header('Cache-Control', 'no-store');
  return c.json({ receipt: await docs.analyzeReceiptOnly(c.env.AI, { mime, bytes: new Uint8Array(await c.req.arrayBuffer()) }) });
});

r.post('/:tripId/documents/analyze-text', async (c) => {
  requireRole(c, 'editor');
  const { text } = await parseJson(c, z.object({ text: z.string().max(docs.TEXT_MAX_CHARS, 'Der Text ist zu lang.') }));
  c.header('Cache-Control', 'no-store');
  return c.json({ extracted: await docs.analyzeTextOnly(c.env.AI, text) });
});

/* Documents stored by an earlier app version: view, re-link or delete only. */
r.get('/:tripId/documents/:id/file', async (c) => {
  const f = await docs.getDocumentFile(c.env.DB, c.get('trip').tripId, c.req.param('id'));
  return new Response(f.bytes, {
    headers: {
      'Content-Type': f.mime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

r.patch('/:tripId/documents/:id', async (c) => {
  requireRole(c, 'editor');
  const links = await parseJson(c, z.object({ bookingId: z.string().uuid().nullable().optional(), expenseId: z.string().uuid().nullable().optional() }));
  return c.json({ document: await docs.linkDocument(c.env.DB, c.get('trip').tripId, c.req.param('id'), links) });
});

/** Owner, after the trip: delete all stored receipts/confirmations at once. */
r.delete('/:tripId/documents', async (c) => {
  requireRole(c, 'owner');
  const t = c.get('trip');
  const trip = await c.env.DB.prepare('SELECT end_date FROM trips WHERE id = ?').bind(t.tripId).first<{ end_date: string }>();
  if (!trip || trip.end_date >= new Date().toISOString().slice(0, 10)) throw new ApiError('validation_failed', 'Belege können erst nach dem Reiseende gesammelt gelöscht werden.');
  const n = await docs.deleteAllDocuments(c.env.DB, t.tripId);
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'document', entityId: t.tripId, action: 'delete', summary: `${n} Belege nach Reiseende gelöscht` });
  return c.json({ deleted: n });
});

r.delete('/:tripId/documents/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  await docs.deleteDocument(c.env.DB, t.tripId, c.req.param('id'));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'document', entityId: c.req.param('id'), action: 'delete' });
  return c.json({ ok: true });
});

/** Rent + deposit paid together on the spot (several contributors). */
r.post('/:tripId/joint-payments', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const result = await deposits.createJointPayment(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, await parseJson(c, jointPaymentSchema));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'joint_payment', entityId: result.expense?.id ?? result.deposit!.id, action: 'create' });
  return c.json(result, 201);
});

r.put('/:tripId/deposits/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const { version, ...input } = await parseJson(c, depositUpdateSchema);
  const deposit = await deposits.updateDeposit(c.env.DB, t.tripId, t.baseCurrency, c.req.param('id'), version, input);
  return c.json({ deposit });
});

r.post('/:tripId/deposits/:id/resolve', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const deposit = await deposits.resolveDeposit(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, c.req.param('id'), await parseJson(c, depositResolveSchema));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'deposit', entityId: deposit.id, action: 'update', summary: deposit.status });
  return c.json({ deposit });
});

r.post('/:tripId/deposits/:id/reopen', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const { version } = await parseJson(c, z.object({ version: z.number().int().min(1) }));
  return c.json({ deposit: await deposits.reopenDeposit(c.env.DB, t.tripId, c.req.param('id'), version) });
});

r.delete('/:tripId/deposits/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  await deposits.deleteDeposit(c.env.DB, t.tripId, c.req.param('id'));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'deposit', entityId: c.req.param('id'), action: 'delete' });
  return c.json({ ok: true });
});

r.delete('/:tripId/settlements/:id', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  await wallet.deleteSettlement(c.env.DB, t.tripId, c.req.param('id'));
  await audit(c.env.DB, { tripId: t.tripId, userId: currentUser(c).id, entity: 'settlement', entityId: c.req.param('id'), action: 'delete' });
  return c.json({ ok: true });
});

r.get('/:tripId/balances', async (c) => {
  const t = c.get('trip');
  const [expenses, settlements, travelers] = await Promise.all([
    wallet.listExpenses(c.env.DB, t.tripId),
    wallet.listSettlements(c.env.DB, t.tripId),
    c.env.DB.prepare('SELECT id FROM travelers WHERE trip_id = ? ORDER BY sort_order').bind(t.tripId).all<{ id: string }>(),
  ]);
  const balances = computeBalances(
    travelers.results.map((x) => x.id),
    expenses.map((e) => ({ payers: e.payers, baseAmountMinor: e.baseAmountMinor, shares: e.shares })),
    settlements.map((s) => ({ fromTravelerId: s.fromTravelerId, toTravelerId: s.toTravelerId, baseAmountMinor: s.baseAmountMinor })),
  );
  return c.json({ baseCurrency: t.baseCurrency, balances, suggestions: suggestSettlements(balances) });
});

r.post('/:tripId/exchange-rates', async (c) => {
  requireRole(c, 'editor');
  const t = c.get('trip');
  const rate = await wallet.createExchangeRate(c.env.DB, t.tripId, t.baseCurrency, currentUser(c).id, await parseJson(c, exchangeRateCreateSchema));
  return c.json({ exchangeRate: rate }, 201);
});

/** "Lage vor Ort": travel-relevant news and alerts for this trip (last 10 days). */
r.get('/:tripId/news', async (c) => {
  c.header('Cache-Control', 'private, max-age=300');
  return c.json({ items: await news.listNews(c.env.DB, c.get('trip').tripId) });
});

/** Loads missing ECB reference rates for this trip (also runs daily via cron). */
r.post('/:tripId/exchange-rates/refresh', async (c) => {
  const t = c.get('trip');
  try {
    const res = await fx.refreshTripRates(c.env.DB, t.tripId, new Date().toISOString().slice(0, 10));
    return c.json(res);
  } catch {
    throw new ApiError('service_unavailable', 'Wechselkurse konnten gerade nicht geladen werden. Es gelten weiter die gespeicherten Kurse.');
  }
});

r.delete('/:tripId/exchange-rates/:id', async (c) => {
  requireRole(c, 'editor');
  await wallet.deleteExchangeRate(c.env.DB, c.get('trip').tripId, c.req.param('id'));
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Packing
// ---------------------------------------------------------------------------

function packingResult<T>(res: packing.PackingWrite<T>, label: string): T {
  if (res.status === 'not_found') throw new ApiError('not_found', `${label} nicht gefunden`);
  if (res.status === 'conflict') throw new ApiError('version_conflict', `${label} wurde inzwischen geändert.`, { current: res.entity });
  return res.entity;
}

r.post('/:tripId/packing/lists', async (c) => {
  const t = c.get('trip');
  const out = await packing.createList(c.env.DB, t.tripId, currentUser(c).id, t.role, await parseJson(c, packingListCreateSchema));
  return c.json(out, 201);
});

r.patch('/:tripId/packing/lists/:id', async (c) => {
  const t = c.get('trip');
  const { version, ...patch } = await parseJson(c, packingListUpdateSchema);
  const res = await packing.updateList(c.env.DB, t.tripId, currentUser(c).id, t.role, c.req.param('id'), version, patch);
  return c.json({ list: packingResult(res, 'Packliste') });
});

r.delete('/:tripId/packing/lists/:id', async (c) => {
  const t = c.get('trip');
  packingResult(await packing.deleteList(c.env.DB, t.tripId, currentUser(c).id, t.role, c.req.param('id'), versionQuery(c)), 'Packliste');
  return c.json({ ok: true });
});

r.post('/:tripId/packing/items', async (c) => {
  const t = c.get('trip');
  const item = await packing.createItem(c.env.DB, t.tripId, currentUser(c).id, t.role, await parseJson(c, packingItemCreateSchema));
  return c.json({ item }, 201);
});

r.patch('/:tripId/packing/items/:id', async (c) => {
  const t = c.get('trip');
  const { version, ...patch } = await parseJson(c, packingItemUpdateSchema);
  const res = await packing.updateItem(c.env.DB, t.tripId, currentUser(c).id, t.role, c.req.param('id'), version, patch);
  return c.json({ item: packingResult(res, 'Eintrag') });
});

r.delete('/:tripId/packing/items/:id', async (c) => {
  const t = c.get('trip');
  packingResult(await packing.deleteItem(c.env.DB, t.tripId, currentUser(c).id, t.role, c.req.param('id'), versionQuery(c)), 'Eintrag');
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Offline sync
// ---------------------------------------------------------------------------

r.post('/:tripId/sync', async (c) => {
  const t = c.get('trip');
  const { ops } = await parseJson(c, syncRequestSchema);
  const userId = currentUser(c).id;
  const results = await processSyncOps({ db: c.env.DB, tripId: t.tripId, userId, role: t.role, baseCurrency: t.baseCurrency }, ops);
  // Expenses entered offline: same audit entry and push as an online entry.
  for (const r of results) {
    const op = ops.find((o) => o.opId === r.opId);
    if (op?.entity !== 'expense' || r.status !== 'applied' || !r.entity) continue;
    const expense = r.entity as ExpenseDto;
    await audit(c.env.DB, { tripId: t.tripId, userId, entity: 'expense', entityId: expense.id, action: 'create' });
    c.executionCtx?.waitUntil?.(notifyExpense(c.env, t.tripId, userId, expense).catch(() => undefined));
  }
  return c.json({ results });
});

export default r;
