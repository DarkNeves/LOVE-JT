import supabase, { getServiceRoleSupabaseClient } from "../../utils/supabase";
import {
  CalendarEvent,
  DEFAULT_EVENT_CATEGORY_ID,
  DEFAULT_EVENT_SCOPE,
  DEFAULT_EVENT_STATUS,
  EventRecurrence,
  EventScope,
  EventStatus,
  normalizeCalendarEventRow,
} from "../domain/calendarEvent";

export async function checkRefreshToken(attrs: { user_id: string }) {
  const { data, error } = await getServiceRoleSupabaseClient()
    .from("access_tokens")
    .select("refresh_token")
    .eq("user_id", attrs.user_id)
    .single(); // Get exactly one row

  if (error) throw error;
  if (!data.refresh_token) {
    return false;
  }
  return data.refresh_token != null;
}

export async function checkUserIdInTokenTable(attrs: { user_id: string }) {
  const { data, error } = await getServiceRoleSupabaseClient()
    .from("access_tokens")
    .select("user_id")
    .eq("user_id", attrs.user_id)
    .single();
  if (error && error.code !== "PGRST116") throw error; // PGRST116: No rows found
  return !!data;
}

export async function updateToken(attrs: {
  user_id: string;
  refresh_token: string;
}) {
  // Check if user_id exists
  const exists = await checkUserIdInTokenTable({ user_id: attrs.user_id });
  let data, error;
  if (exists) {
    // Update existing entry
    ({ data, error } = await getServiceRoleSupabaseClient()
      .from("access_tokens")
      .update({ refresh_token: attrs.refresh_token })
      .eq("user_id", attrs.user_id)
      .select("user_id")
      .single());
  } else {
    // Insert new entry
    ({ data, error } = await getServiceRoleSupabaseClient()
      .from("access_tokens")
      .insert({ user_id: attrs.user_id, refresh_token: attrs.refresh_token })
      .select("user_id")
      .single());
  }
  if (error) throw error;
  return data;
}

interface CreateEventRow {
  room_id: string;
  user_1: string | null;
  user_2: string | null;
  owner_user_id: string | null;
  scope: EventScope;
  title: string;
  start_time: string;
  start_timezone: string;
  end_time: string | null;
  end_timezone: string | null;
  all_day: boolean;
  category_id: string;
  status: EventStatus;
  recurrence: EventRecurrence | null;
}

export type UpdateEventRow = Partial<Omit<CreateEventRow, "room_id" | "user_1" | "user_2">>;

function isMissingEventDomainSchema(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; message?: unknown; details?: unknown };
  const code = typeof candidate.code === "string" ? candidate.code : "";
  const text = [candidate.message, candidate.details]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  return code === "42703" || code === "PGRST204" || /schema cache|column .* does not exist/i.test(text);
}

function canCreateAgainstLegacySchema(attrs: CreateEventRow) {
  return attrs.scope === DEFAULT_EVENT_SCOPE
    && attrs.owner_user_id === null
    && attrs.all_day === false
    && attrs.category_id === DEFAULT_EVENT_CATEGORY_ID
    && attrs.status === DEFAULT_EVENT_STATUS
    && attrs.recurrence === null
    && attrs.end_time !== null
    && attrs.end_timezone !== null;
}

export async function createEvent(attrs: CreateEventRow): Promise<CalendarEvent> {
  let result = await supabase.from("events").insert(attrs).select("*").single();

  // The legacy couple-event payload remains usable while the additive migration
  // is awaiting manual application. New domain features never silently degrade.
  if (result.error && isMissingEventDomainSchema(result.error) && canCreateAgainstLegacySchema(attrs)) {
    result = await supabase
      .from("events")
      .insert({
        room_id: attrs.room_id,
        user_1: attrs.user_1,
        user_2: attrs.user_2,
        start_timezone: attrs.start_timezone,
        end_timezone: attrs.end_timezone,
        start_time: attrs.start_time,
        end_time: attrs.end_time,
        title: attrs.title,
      })
      .select("*")
      .single();
  }

  if (result.error) throw result.error;
  return normalizeCalendarEventRow(result.data);
}

export async function getEvent(eventId: string, roomId: string): Promise<CalendarEvent | null> {
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .eq("room_id", roomId)
    .maybeSingle();
  if (error) throw error;
  return data ? normalizeCalendarEventRow(data) : null;
}

export async function getUpcomingEvents(
  roomId: string,
  from: string,
  to: string | undefined,
  limit: number,
  includeRecurringSources = false
) {
  const rangeQuery = supabase
    .from("events")
    .select("*")
    .eq("room_id", roomId)
    .gte("start_time", from);
  const upcomingQuery = (to ? rangeQuery.lt("start_time", to) : rangeQuery)
    .order("start_time", { ascending: true })
    .limit(limit);

  if (!includeRecurringSources) {
    const { data, error } = await upcomingQuery;
    if (error) throw error;
    return (data ?? []).map(normalizeCalendarEventRow);
  }

  const recurringQuery = supabase
    .from("events")
    .select("*")
    .eq("room_id", roomId)
    .not("recurrence", "is", null)
    .lt("start_time", from)
    .order("start_time", { ascending: false })
    .limit(limit);
  const [upcomingResult, recurringResult] = await Promise.all([upcomingQuery, recurringQuery]);
  if (upcomingResult.error) throw upcomingResult.error;
  if (recurringResult.error && isMissingEventDomainSchema(recurringResult.error)) {
    return (upcomingResult.data ?? []).map(normalizeCalendarEventRow);
  }
  if (recurringResult.error) throw recurringResult.error;

  const uniqueRows = new Map<string, unknown>();
  for (const row of [...(upcomingResult.data ?? []), ...(recurringResult.data ?? [])]) {
    const candidate = row as { id?: unknown };
    uniqueRows.set(String(candidate.id ?? ""), row);
  }
  return [...uniqueRows.values()]
    .map(normalizeCalendarEventRow)
    .sort((left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime());
}

const AVAILABILITY_EVENT_COLUMNS = [
  "id",
  "room_id",
  "start_time",
  "start_timezone",
  "end_time",
  "end_timezone",
  "all_day",
  "status",
  "recurrence",
].join(",");

/**
 * Privileged read used only after the service has authenticated room membership.
 * It deliberately excludes event content, ownership and category columns.
 */
export async function getAvailabilityBlockingEvents(
  roomId: string,
  rangeStart: string,
  rangeEnd: string
) {
  const serviceClient = getServiceRoleSupabaseClient();
  const start = new Date(rangeStart);
  const noEndLookback = new Date(start.getTime() - 45 * 60_000).toISOString();
  const allDayLookback = new Date(start.getTime() - 24 * 60 * 60_000).toISOString();

  const overlappingQuery = serviceClient
    .from("events")
    .select(AVAILABILITY_EVENT_COLUMNS)
    .eq("room_id", roomId)
    .lt("start_time", rangeEnd)
    .or([
      `end_time.gt.${rangeStart}`,
      `start_time.gte.${noEndLookback}`,
      `and(all_day.eq.true,start_time.gte.${allDayLookback})`,
    ].join(","))
    .order("start_time", { ascending: true })
    .limit(500);
  const recurringSourceQuery = serviceClient
    .from("events")
    .select(AVAILABILITY_EVENT_COLUMNS)
    .eq("room_id", roomId)
    .not("recurrence", "is", null)
    .lt("start_time", rangeEnd)
    .order("start_time", { ascending: false })
    .limit(500);

  const [overlappingResult, recurringResult] = await Promise.all([
    overlappingQuery,
    recurringSourceQuery,
  ]);
  if (overlappingResult.error) throw overlappingResult.error;
  if (recurringResult.error) throw recurringResult.error;

  const uniqueRows = new Map<string, unknown>();
  for (const row of [...(overlappingResult.data ?? []), ...(recurringResult.data ?? [])]) {
    const candidate = row as { id?: unknown };
    uniqueRows.set(String(candidate.id ?? ""), row);
  }
  return [...uniqueRows.values()].map(normalizeCalendarEventRow);
}

export async function updateEvent(eventId: string, roomId: string, updates: UpdateEventRow) {
  let result = await supabase
    .from("events")
    .update(updates)
    .eq("id", eventId)
    .eq("room_id", roomId)
    .select("*")
    .maybeSingle();

  if (result.error && isMissingEventDomainSchema(result.error)) {
    const legacyKeys = new Set(["title", "start_time", "start_timezone", "end_time", "end_timezone"]);
    const requestedKeys = Object.keys(updates);
    if (requestedKeys.every((key) => legacyKeys.has(key)) && updates.end_time !== null && updates.end_timezone !== null) {
      result = await supabase
        .from("events")
        .update(updates)
        .eq("id", eventId)
        .eq("room_id", roomId)
        .select("*")
        .maybeSingle();
    }
  }

  if (result.error) throw result.error;
  return result.data ? normalizeCalendarEventRow(result.data) : null;
}

export async function deleteEvent(eventId: string, roomId: string) {
  const { data, error } = await supabase
    .from("events")
    .delete()
    .eq("id", eventId)
    .eq("room_id", roomId)
    .select("id")
    .maybeSingle();

  if (error) throw error;
  return data ? { id: String(data.id) } : null;
}
