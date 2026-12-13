import {
  CITIES,
  COLORS,
  COMPANY_PREFIXES,
  COMPANY_SUFFIXES,
  COUNTRIES,
  CURRENCY_CODES,
  FILE_EXTENSIONS,
  FIRST_NAMES,
  JOB_TITLES,
  LANGUAGES,
  LAST_NAMES,
  LOREM_WORDS,
  PRODUCT_ADJECTIVES,
  PRODUCT_NOUNS,
  STREET_NAMES,
  STREET_SUFFIXES,
  TIMEZONES,
  US_STATES,
  USER_AGENT_PLATFORMS,
} from "./data.js";
import type { Rng } from "./rng.js";

const DATE_MIN = Date.UTC(2015, 0, 1);
const DATE_MAX = Date.UTC(2030, 0, 1);
const HEX = "0123456789abcdef";

export function firstName(rng: Rng): string {
  return rng.pick(FIRST_NAMES);
}

export function lastName(rng: Rng): string {
  return rng.pick(LAST_NAMES);
}

export function fullName(rng: Rng): string {
  return `${firstName(rng)} ${lastName(rng)}`;
}

export function username(rng: Rng): string {
  const first = firstName(rng).toLowerCase();
  const last = lastName(rng).toLowerCase();
  const suffix = rng.int(1, 99);
  return `${first}.${last}${suffix}`;
}

export function email(rng: Rng): string {
  const first = firstName(rng).toLowerCase();
  const last = lastName(rng).toLowerCase();
  const domain = rng.pick([
    "example.com",
    "example.org",
    "mail.example.com",
    "inbox.example.com",
  ]);
  return `${first}.${last}${rng.int(1, 99)}@${domain}`;
}

export function password(rng: Rng, length = 12): string {
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const special = "!@#$%^&*";
  const all = lower + upper + digits + special;
  const chars = [
    rng.pick([...lower]),
    rng.pick([...upper]),
    rng.pick([...digits]),
    rng.pick([...special]),
  ];
  while (chars.length < length) chars.push(rng.pick([...all]));
  return rng.sample(chars, chars.length).join("");
}

export function phone(rng: Rng): string {
  return `+1 (555) ${rng.digits(3)}-${rng.digits(4)}`;
}

export function uuid(rng: Rng): string {
  const bytes = Array.from({ length: 16 }, () => rng.int(0, 255));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function ssn(rng: Rng): string {
  return `${rng.digits(3)}-${rng.digits(2)}-${rng.digits(4)}`;
}

export function date(rng: Rng): Date {
  return new Date(rng.int(DATE_MIN, DATE_MAX));
}

export function dateISO(rng: Rng): string {
  return date(rng).toISOString();
}

export function dateOnly(rng: Rng): string {
  return date(rng).toISOString().slice(0, 10);
}

export function timeOnly(rng: Rng): string {
  return date(rng).toISOString().slice(11, 19);
}

export function country(rng: Rng): string {
  return rng.pick(COUNTRIES);
}

export function city(rng: Rng): string {
  return rng.pick(CITIES);
}

export function state(rng: Rng): string {
  return rng.pick(US_STATES);
}

export function street(rng: Rng): string {
  return rng.pick(STREET_NAMES);
}

export function address(rng: Rng): string {
  return `${rng.int(1, 9999)} ${rng.pick(STREET_NAMES)} ${rng.pick(STREET_SUFFIXES)}`;
}

export function zip(rng: Rng): string {
  return rng.digits(5);
}

export function latitude(rng: Rng): number {
  return rng.float(-90, 90, 6);
}

export function longitude(rng: Rng): number {
  return rng.float(-180, 180, 6);
}

export function company(rng: Rng): string {
  return `${rng.pick(COMPANY_PREFIXES)} ${rng.pick(COMPANY_SUFFIXES)}`;
}

export function jobTitle(rng: Rng): string {
  return rng.pick(JOB_TITLES);
}

export function productName(rng: Rng): string {
  return `${rng.pick(PRODUCT_ADJECTIVES)} ${rng.pick(PRODUCT_NOUNS)}`;
}

export function currencyCode(rng: Rng): string {
  return rng.pick(CURRENCY_CODES);
}

export function language(rng: Rng): string {
  return rng.pick(LANGUAGES);
}

export function timezone(rng: Rng): string {
  return rng.pick(TIMEZONES);
}

export function color(rng: Rng): string {
  return rng.pick(COLORS);
}

export function hexColor(rng: Rng): string {
  let out = "#";
  for (let i = 0; i < 6; i++) out += HEX[rng.int(0, 15)];
  return out;
}

export function fileExtension(rng: Rng): string {
  return rng.pick(FILE_EXTENSIONS);
}

export function price(rng: Rng): number {
  return rng.float(1, 999, 2);
}

export function url(rng: Rng): string {
  return `https://www.${word(rng)}-${word(rng)}.example.com/${word(rng)}`;
}

export function ipv4(rng: Rng): string {
  return Array.from({ length: 4 }, () => rng.int(1, 254)).join(".");
}

export function ipv6(rng: Rng): string {
  return Array.from({ length: 8 }, () =>
    rng.int(0, 0xffff).toString(16).padStart(4, "0"),
  ).join(":");
}

export function userAgent(rng: Rng): string {
  return `Mozilla/5.0 (${rng.pick(USER_AGENT_PLATFORMS)}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${rng.int(110, 140)}.0.0.0 Safari/537.36`;
}

export function creditCardNumber(rng: Rng): string {
  const digits = [4, ...Array.from({ length: 14 }, () => rng.int(0, 9))];
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let value = digits[i]!;
    if (i % 2 === 0) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
  }
  digits.push((10 - (sum % 10)) % 10);
  return digits.join("");
}

export function word(rng: Rng): string {
  return rng.pick(LOREM_WORDS);
}

export function words(rng: Rng, count: number): string {
  return Array.from({ length: count }, () => word(rng)).join(" ");
}

export function sentence(rng: Rng, wordCount = 6): string {
  const text = words(rng, wordCount);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export function paragraph(rng: Rng, sentenceCount = 3): string {
  return Array.from({ length: sentenceCount }, () => sentence(rng, rng.int(5, 12))).join(
    " ",
  );
}
