import type { RuleContext, NameRule, PrimitiveTarget } from "./types.js";
import type { Rng } from "../rng.js";
import {
  address,
  city,
  color,
  company,
  country,
  creditCardNumber,
  currencyCode,
  dateISO,
  dateOnly,
  email,
  fileExtension,
  firstName,
  fullName,
  hexColor,
  ipv4,
  ipv6,
  jobTitle,
  language,
  lastName,
  latitude,
  longitude,
  password,
  phone,
  price,
  productName,
  sentence,
  ssn,
  state,
  street,
  timeOnly,
  timezone,
  url,
  userAgent,
  username,
  uuid,
  word,
  zip,
} from "../primitives.js";

const STRING: readonly PrimitiveTarget[] = ["string", "any"];
const NUMBER: readonly PrimitiveTarget[] = ["number", "integer", "string", "any"];
const DATE: readonly PrimitiveTarget[] = ["date", "string", "any"];
const BOOL: readonly PrimitiveTarget[] = ["boolean", "any"];

function numeric(ctx: RuleContext, value: number): number | string {
  if (ctx.type === "string") return String(value);
  if (ctx.type === "integer") return Math.round(value);
  return value;
}

function dateValue(
  ctx: RuleContext,
  rng: Rng,
  style: "date" | "time" = "date",
): string {
  if (style === "time") return timeOnly(rng);
  return ctx.type === "date" || ctx.type === "any" ? dateISO(rng) : dateOnly(rng);
}

export const NAME_RULES: readonly NameRule[] = [
  // Personal information
  {
    id: "first-name",
    targets: STRING,
    all: ["first", "name"],
    compact: ["firstname", "fname", "givenname"],
    priority: 5,
    generate: (_ctx, rng) => firstName(rng),
  },
  {
    id: "last-name",
    targets: STRING,
    all: ["last", "name"],
    compact: ["lastname", "lname", "surname", "familyname"],
    priority: 5,
    generate: (_ctx, rng) => lastName(rng),
  },
  {
    id: "full-name",
    targets: STRING,
    all: ["full", "name"],
    compact: ["fullname", "displayname"],
    priority: 5,
    generate: (_ctx, rng) => fullName(rng),
  },
  {
    id: "name",
    targets: STRING,
    last: "name",
    priority: -20,
    generate: (_ctx, rng) => fullName(rng),
  },
  {
    id: "username",
    targets: STRING,
    all: ["user", "name"],
    compact: ["username", "userhandle", "handle"],
    generate: (_ctx, rng) => username(rng),
  },
  {
    id: "email",
    targets: STRING,
    all: ["email"],
    compact: ["email", "emailaddress", "mail"],
    priority: 10,
    generate: (_ctx, rng) => email(rng),
  },
  {
    id: "password",
    targets: STRING,
    all: ["password"],
    compact: ["password", "passwd", "pwd"],
    generate: (_ctx, rng) => password(rng),
  },
  {
    id: "gender",
    targets: STRING,
    compact: ["gender", "sex"],
    generate: (_ctx, rng) => rng.pick(["female", "male", "non-binary"] as const),
  },
  {
    id: "age",
    targets: NUMBER,
    all: ["age"],
    compact: ["age"],
    generate: (ctx, rng) => numeric(ctx, rng.int(18, 80)),
  },

  // Identification
  {
    id: "uuid",
    targets: STRING,
    compact: ["uuid", "guid"],
    priority: 10,
    generate: (_ctx, rng) => uuid(rng),
  },
  {
    id: "id",
    targets: STRING,
    all: ["id"],
    compact: ["id"],
    generate: (_ctx, rng) => uuid(rng),
  },
  {
    id: "ssn",
    targets: STRING,
    compact: ["ssn", "socialsecuritynumber"],
    generate: (_ctx, rng) => ssn(rng),
  },

  // Contact
  {
    id: "phone",
    targets: STRING,
    all: ["phone"],
    compact: ["phone", "telephone", "mobile", "phonenumber", "cellphone"],
    priority: 10,
    generate: (_ctx, rng) => phone(rng),
  },

  // Location
  {
    id: "country-code",
    targets: STRING,
    all: ["country", "code"],
    compact: ["countrycode"],
    priority: 10,
    generate: (_ctx, rng) =>
      rng.pick(["US", "GB", "DE", "FR", "PT", "JP", "BR", "IN", "CA", "AU"] as const),
  },
  {
    id: "country",
    targets: STRING,
    all: ["country"],
    compact: ["country"],
    generate: (_ctx, rng) => country(rng),
  },
  {
    id: "city",
    targets: STRING,
    all: ["city"],
    compact: ["city", "town"],
    generate: (_ctx, rng) => city(rng),
  },
  {
    id: "state",
    targets: STRING,
    all: ["state"],
    compact: ["state", "province", "region"],
    generate: (_ctx, rng) => state(rng),
  },
  {
    id: "street",
    targets: STRING,
    all: ["street"],
    compact: ["street", "streetname"],
    priority: 5,
    generate: (_ctx, rng) => street(rng),
  },
  {
    id: "address",
    targets: STRING,
    all: ["address"],
    compact: ["address", "streetaddress", "fulladdress"],
    priority: 5,
    generate: (_ctx, rng) => address(rng),
  },
  {
    id: "zip",
    targets: STRING,
    compact: ["zip", "zipcode", "postalcode", "postcode"],
    last: "zip",
    priority: 10,
    generate: (_ctx, rng) => zip(rng),
  },
  {
    id: "latitude",
    targets: NUMBER,
    all: ["latitude"],
    compact: ["latitude", "lat"],
    priority: 10,
    generate: (ctx, rng) => numeric(ctx, latitude(rng)),
  },
  {
    id: "longitude",
    targets: NUMBER,
    all: ["longitude"],
    compact: ["longitude", "lng", "lon"],
    priority: 10,
    generate: (ctx, rng) => numeric(ctx, longitude(rng)),
  },

  // Internet
  {
    id: "url",
    targets: STRING,
    all: ["url"],
    compact: ["url", "website", "homepage", "link"],
    generate: (_ctx, rng) => url(rng),
  },
  {
    id: "image-url",
    targets: STRING,
    any: ["image", "images", "photo", "photos", "picture", "pictures", "avatar", "thumbnail"],
    generate: (_ctx, rng) => url(rng),
  },
  {
    id: "ipv4",
    targets: STRING,
    compact: ["ipv4", "ipv4address"],
    priority: 10,
    generate: (_ctx, rng) => ipv4(rng),
  },
  {
    id: "ipv6",
    targets: STRING,
    compact: ["ipv6", "ipv6address"],
    priority: 10,
    generate: (_ctx, rng) => ipv6(rng),
  },
  {
    id: "user-agent",
    targets: STRING,
    compact: ["useragent", "useragentstring"],
    generate: (_ctx, rng) => userAgent(rng),
  },
  {
    id: "hostname",
    targets: STRING,
    compact: ["hostname", "host"],
    generate: (_ctx, rng) => `${word(rng)}.example.com`,
  },

  // Business
  {
    id: "company",
    targets: STRING,
    all: ["company"],
    compact: ["company", "business", "organization", "organisation"],
    generate: (_ctx, rng) => company(rng),
  },
  {
    id: "company-name",
    targets: STRING,
    all: ["company", "name"],
    compact: ["companyname"],
    priority: 15,
    generate: (_ctx, rng) => company(rng),
  },
  {
    id: "job-title",
    targets: STRING,
    all: ["job"],
    compact: ["jobtitle", "job", "position", "occupation", "role"],
    generate: (_ctx, rng) => jobTitle(rng),
  },
  {
    id: "product-name",
    targets: STRING,
    all: ["product", "name"],
    compact: ["productname", "product"],
    priority: 15,
    generate: (_ctx, rng) => productName(rng),
  },
  {
    id: "brand",
    targets: STRING,
    all: ["brand"],
    compact: ["brand", "brandname"],
    generate: (_ctx, rng) => company(rng),
  },
  {
    id: "price",
    targets: NUMBER,
    all: ["price"],
    compact: ["price", "cost"],
    generate: (ctx, rng) => numeric(ctx, price(rng)),
  },
  {
    id: "currency",
    targets: STRING,
    all: ["currency"],
    compact: ["currency", "currencycode"],
    generate: (_ctx, rng) => currencyCode(rng),
  },
  {
    id: "sku",
    targets: STRING,
    compact: ["sku", "productcode"],
    last: "sku",
    generate: (_ctx, rng) => `SKU-${rng.digits(6)}`,
  },
  {
    id: "credit-card",
    targets: STRING,
    all: ["credit", "card"],
    compact: ["creditcard", "creditcardnumber", "cardnumber"],
    priority: 10,
    generate: (_ctx, rng) => creditCardNumber(rng),
  },
  {
    id: "rating",
    targets: NUMBER,
    all: ["rating"],
    compact: ["rating", "score"],
    generate: (ctx, rng) => numeric(ctx, rng.float(1, 5, 1)),
  },
  {
    id: "count",
    targets: NUMBER,
    all: ["count"],
    compact: ["count", "quantity", "qty"],
    generate: (ctx, rng) => numeric(ctx, rng.int(1, 100)),
  },
  {
    id: "percentage",
    targets: NUMBER,
    all: ["percentage"],
    compact: ["percentage", "percent"],
    generate: (ctx, rng) => numeric(ctx, rng.int(0, 100)),
  },
  {
    id: "year",
    targets: NUMBER,
    all: ["year"],
    compact: ["year"],
    generate: (ctx, rng) => numeric(ctx, rng.int(1950, 2030)),
  },
  {
    id: "month",
    targets: NUMBER,
    all: ["month"],
    compact: ["month"],
    generate: (ctx, rng) => numeric(ctx, rng.int(1, 12)),
  },
  {
    id: "day",
    targets: NUMBER,
    all: ["day"],
    compact: ["day"],
    generate: (ctx, rng) => numeric(ctx, rng.int(1, 28)),
  },
  {
    id: "number",
    targets: NUMBER,
    all: ["number"],
    compact: ["number", "num"],
    generate: (ctx, rng) => numeric(ctx, rng.int(1, 1000)),
  },
  {
    id: "version",
    targets: STRING,
    all: ["version"],
    compact: ["version", "versionnumber"],
    generate: (_ctx, rng) =>
      `${rng.int(1, 9)}.${rng.int(0, 20)}.${rng.int(0, 20)}`,
  },
  {
    id: "model",
    targets: STRING,
    all: ["model"],
    compact: ["model", "modelnumber"],
    generate: (_ctx, rng) => `Model-${rng.digits(4)}`,
  },

  // Dates
  {
    id: "birth-date",
    targets: DATE,
    compact: ["dob", "birthdate", "birthday", "dateofbirth"],
    priority: 10,
    generate: (ctx, rng) => dateValue(ctx, rng),
  },
  {
    id: "created-at",
    targets: DATE,
    all: ["created", "at"],
    compact: ["createdat", "createdon", "creationdate", "created"],
    priority: 10,
    generate: (ctx, rng) => dateValue(ctx, rng),
  },
  {
    id: "updated-at",
    targets: DATE,
    all: ["updated", "at"],
    compact: ["updatedat", "updatedon", "lastmodified"],
    priority: 10,
    generate: (ctx, rng) => dateValue(ctx, rng),
  },
  {
    id: "at-date",
    targets: DATE,
    last: "at",
    generate: (ctx, rng) => dateValue(ctx, rng),
  },
  {
    id: "date",
    targets: DATE,
    all: ["date"],
    compact: ["date"],
    generate: (ctx, rng) => dateValue(ctx, rng),
  },
  {
    id: "time",
    targets: STRING,
    all: ["time"],
    compact: ["time"],
    generate: (ctx, rng) => dateValue(ctx, rng, "time"),
  },
  {
    id: "timestamp",
    targets: ["number", "integer", "string", "date", "any"],
    compact: ["timestamp", "unixtimestamp"],
    last: "timestamp",
    generate: (ctx, rng) => {
      if (ctx.type === "date") return dateISO(rng);
      return numeric(ctx, rng.int(1_600_000_000, 1_800_000_000));
    },
  },

  // Content
  {
    id: "description",
    targets: STRING,
    all: ["description"],
    compact: ["description", "desc", "summary", "bio"],
    generate: (_ctx, rng) => sentence(rng, 12),
  },
  {
    id: "title",
    targets: STRING,
    all: ["title"],
    compact: ["title", "headline"],
    generate: (_ctx, rng) => sentence(rng, 4),
  },
  {
    id: "comment",
    targets: STRING,
    all: ["comment"],
    compact: ["comment", "note", "remark"],
    generate: (_ctx, rng) => sentence(rng, 6),
  },
  {
    id: "tag",
    targets: STRING,
    compact: ["tag", "tags", "label"],
    generate: (_ctx, rng) => word(rng),
  },
  {
    id: "status",
    targets: STRING,
    compact: ["status", "phase", "stage"],
    generate: (_ctx, rng) =>
      rng.pick(["active", "pending", "inactive", "archived"] as const),
  },

  // Colors and files
  {
    id: "hex-color",
    targets: STRING,
    all: ["hex", "color"],
    compact: ["hexcolor", "hexcolour", "hex"],
    priority: 10,
    generate: (_ctx, rng) => hexColor(rng),
  },
  {
    id: "color",
    targets: STRING,
    all: ["color"],
    compact: ["color", "colour"],
    generate: (_ctx, rng) => color(rng),
  },
  {
    id: "file-extension",
    targets: STRING,
    all: ["file", "extension"],
    compact: ["extension", "ext", "fileextension", "fileext"],
    generate: (_ctx, rng) => fileExtension(rng),
  },
  {
    id: "file-name",
    targets: STRING,
    all: ["file", "name"],
    compact: ["filename"],
    generate: (_ctx, rng) => `${word(rng)}.${fileExtension(rng)}`,
  },
  {
    id: "file-path",
    targets: STRING,
    compact: ["path", "filepath"],
    generate: (_ctx, rng) => `/files/${word(rng)}.${fileExtension(rng)}`,
  },

  // Misc
  {
    id: "language",
    targets: STRING,
    all: ["language"],
    compact: ["language", "lang", "locale"],
    generate: (_ctx, rng) => language(rng),
  },
  {
    id: "timezone",
    targets: STRING,
    all: ["timezone"],
    compact: ["timezone", "tz"],
    generate: (_ctx, rng) => timezone(rng),
  },
  {
    id: "slug",
    targets: STRING,
    compact: ["slug"],
    generate: (_ctx, rng) => `${word(rng)}-${word(rng)}-${rng.int(1, 99)}`,
  },
  {
    id: "code",
    targets: STRING,
    compact: ["code"],
    generate: (_ctx, rng) =>
      `${word(rng).slice(0, 3).toUpperCase()}-${rng.digits(3)}`,
  },
  {
    id: "boolean-flag",
    targets: BOOL,
    compact: [
      "isactive",
      "isenabled",
      "isverified",
      "ispublished",
      "isdeleted",
      "active",
      "enabled",
      "verified",
      "published",
      "deleted",
    ],
    generate: (_ctx, rng) => rng.bool(),
  },
];
