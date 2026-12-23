import { z } from 'zod';
import { validDay } from './calendar';

const id = z.number().int().positive();
const name = z.string().refine((s) => !!s.trim(), 'Enter a name.');
const day = z.string().refine(validDay, 'Use a real date in YYYY-MM-DD format.');
const maybeDay = day.nullable();
const flag = z.union([z.literal(0), z.literal(1)]);
export const icons = [
  'wallet',
  'bank',
  'cash',
  'cart',
  'food',
  'home',
  'bus',
  'heart',
  'school',
  'gift',
  'briefcase',
  'coffee',
  'car',
  'airplane',
  'star',
  'piggy-bank',
  'phone',
  'paw',
  'basket',
  'credit-card',
] as const;
export const colors = [
  '#AC4866',
  '#78518F',
  '#356C91',
  '#327565',
  '#94601E',
  '#A14637',
  '#555FA2',
  '#55673C',
] as const;
const appearance = { name, icon: z.enum(icons), color: z.enum(colors), archived: flag };
const flow = z.enum(['income', 'expense']);
const item = { id };
const details = { account_id: id, category_id: id.nullable(), note: z.string(), tags: z.string() };
export const tables = {
  accounts: z.strictObject({
    ...item,
    ...appearance,
    type: z.enum(['Cash', 'Bank', 'Savings', 'E-wallet']),
  }),
  categories: z.strictObject({
    ...item,
    ...appearance,
    type: flow,
    parent_id: id.nullable(),
    position: z.int().nonnegative(),
  }),
  budgets: z.strictObject({
    ...item,
    name,
    limit_amount: id,
    period: z.enum(['week', 'month', 'custom']),
    start: maybeDay,
    end: maybeDay,
    category_id: id.nullable(),
  }),
  goals: z.strictObject({ ...item, name, target: id, deadline: maybeDay, closed: maybeDay.optional() }),
  allocations: z.strictObject({
    ...item,
    goal_id: id,
    account_id: id,
    centavos: z.int().refine((n) => n !== 0),
    day,
  }),
  savings_log: z.strictObject({ ...item, day, account_id: id.nullable(), label: name, centavos: z.int() }),
  corrections: z.strictObject({
    ...item,
    day,
    account_id: id.nullable(),
    destination_id: id.nullable(),
    label: name,
    centavos: z.int(),
    updated: z.int().nullable(),
  }),
  debts: z.strictObject({
    ...item,
    name,
    provider: name.nullable().optional(),
    side: z.enum(['borrow', 'lend']),
    due: maybeDay,
  }),
  rules: z.strictObject({
    ...item,
    ...details,
    kind: flow,
    centavos: id,
    start: day,
    unit: z.enum(['day', 'week', 'month', 'year']),
    step: id,
    paused: flag,
  }),
  occurrences: z.strictObject({ ...item, rule_id: id, scheduled: day }),
  parcels: z.strictObject({
    ...item,
    name,
    platform: name,
    centavos: id,
    expected: day,
    status: z.enum(['Ordered', 'Shipped', 'Out for delivery', 'Delivered']),
    debt_id: id.nullable(),
    prepaid: flag,
  }),
  carts: z.strictObject({ ...item, ledger_id: id.nullable(), day }),
  items: z.strictObject({ ...item, cart_id: id, name, quantity: id, centavos: id, removed: flag }),
  ledger: z.strictObject({
    ...item,
    parcel_id: id.nullable(),
    ...details,
    account_id: id.nullable(),
    day,
    kind: z.enum([
      'income',
      'expense',
      'opening',
      'adjustment',
      'transfer',
      'purchase',
      'borrow',
      'lend',
      'repay',
      'collect',
    ]),
    centavos: z.int().refine((n) => n !== 0),
    destination_id: id.nullable(),
    debt_id: id.nullable(),
    occurrence_id: id.nullable(),
  }),
};
export const widgets = ['Balance', 'Cash flow', 'Budgets', 'Savings', 'Upcoming', 'Recent'] as const;
export const tabs = ['Home', 'History', 'Accounts', 'Plans', 'More'] as const;
export const fontPresets = ['Default', 'Modern', 'Elegant', 'Formal', 'Soft'] as const;
export const dateFormats = ['System', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MMM D, YYYY'] as const;
export const timeFormats = ['System', '12-hour', '24-hour'] as const;
const permutation = <T extends readonly [string, ...string[]]>(values: T) =>
  z.array(z.enum(values)).refine((xs) => xs.length === values.length && new Set(xs).size === values.length);
export const preferences = z.strictObject({
  theme: z.enum(['Light', 'Dark', 'System']),
  accent: z.enum(['Rose', 'Lilac', 'Mint', 'Sky', 'Peach']),
  compact: z.boolean(),
  font: z.enum(fontPresets).optional(),
  dateFormat: z.enum(dateFormats).optional(),
  timeFormat: z.enum(timeFormats).optional(),
  launchPage: z.enum(tabs).optional(),
  hidden: z.boolean(),
  accountsHidden: z.boolean().optional(),
  // Overrides for All (-1), Uncategorized (0) and custom category IDs.
  libraryMasks: z.record(z.string().regex(/^(?:-1|0|[1-9]\d*)$/), z.boolean()).optional(),
  libraries: z.array(z.strictObject({ id, name, hidden: z.boolean().optional(), members: z.array(id) })).default([]),
  excluded: z.array(id).default([]),
  auto: z.boolean(),
  lock: z.boolean(),
  widgets: permutation(widgets),
  disabled: z.array(z.enum(widgets)),
  tabs: permutation(tabs),
});
export type Prefs = z.infer<typeof preferences>;
export type Table = keyof typeof tables;
export type Rows = { [K in Table]: z.infer<(typeof tables)[K]>[] };
export type Data = Rows & { prefs: Prefs };
export type Entry = Data['ledger'][number];
export type Rule = Data['rules'][number];
export const keys = Object.keys(tables) as Table[];
export const defaults: Prefs = {
  theme: 'Light',
  accent: 'Rose',
  compact: false,
  hidden: false,
  accountsHidden: false,
  libraries: [],
  excluded: [],
  auto: false,
  lock: false,
  widgets: [...widgets],
  disabled: [],
  tabs: [...tabs],
};
export function empty(): Data {
  return {
    accounts: [],
    categories: [],
    budgets: [],
    goals: [],
    allocations: [],
    savings_log: [],
    corrections: [],
    debts: [],
    rules: [],
    occurrences: [],
    parcels: [],
    carts: [],
    items: [],
    ledger: [],
    prefs: JSON.parse(JSON.stringify(defaults)),
  };
}

export function nextId(rows: { id: number }[]) {
  return rows.reduce((n, r) => Math.max(n, r.id), 0) + 1;
}

export function entry(
  fields: Pick<Entry, 'id' | 'account_id' | 'centavos' | 'day' | 'kind'> & Partial<Entry>,
): Entry {
  return {
    category_id: null,
    destination_id: null,
    debt_id: null,
    occurrence_id: null,
    parcel_id: null,
    note: '',
    tags: '',
    ...fields,
  };
}

export function requireThat(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}

export function decode(value: unknown): Data {
  requireThat(!!value && typeof value === 'object', 'Missing backup data.');
  const source = value as Record<string, unknown>;
  requireThat(Object.keys(source).length === keys.length + 1, 'Unrecognized backup fields.');
  const data = empty();
  for (const key of keys) {
    const result = tables[key].array().safeParse(source[key]);
    requireThat(result.success, 'Invalid ' + key + ' record. Check fields, dates and amounts.');
    Object.assign(data, { [key]: result.data });
  }
  const prefs = preferences.safeParse(source.prefs);
  requireThat(prefs.success, 'Invalid preferences.');
  data.prefs = prefs.data;
  data.prefs.accountsHidden ??= data.prefs.hidden;
  return data;
}
