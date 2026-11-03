/**
 * A minimal BSON reader for the checkout's model units (`mprcontents/**\/*.mxunit`) — one BSON
 * document per unit, the model as of the LAST SAVE (M5 plan §3f). Read-only, Node only.
 *
 * Erasable-only TypeScript with `node:` builtins only, so plain `node` can import it.
 *
 * Two readers, because a full parse of all 2,118 units at once needs more than a gigabyte of heap
 * (measured: it OOMs a 1 GB heap):
 *   - `readDocument` — the whole document, values as plain JS.
 *   - `readTopLevelStrings` — the top-level string fields only, skipping every nested document.
 *     That is what the unit index needs (`$Type`, `Name`), and it is what keeps indexing 2,118
 *     units cheap.
 *
 * Mendix's own encoding on top of BSON, both reproduced here:
 *   - a **collection** is a BSON array whose FIRST element is an integer kind tag (1 = strings,
 *     2 = elements, 3 = another element list); the items follow. `readDocument` returns
 *     `[tag, ...items]` verbatim — `items()` below drops the tag.
 *   - an **element** is a document with `$ID` (a 16-byte binary) and `$Type`.
 */

export type BsonBinary = { $binary: string };
export type BsonValue = null | boolean | number | string | BsonBinary | BsonValue[] | { [k: string]: BsonValue };
export type BsonDocument = Record<string, BsonValue>;

/** The items of a Mendix collection (a BSON array whose first element is the kind tag). */
export function items(v: BsonValue | undefined): BsonValue[] {
  return Array.isArray(v) ? v.slice(1) : [];
}

/** True for a `{ $binary }` placeholder (a `$ID` or a pointer). */
export function isBinary(v: BsonValue | undefined): v is BsonBinary {
  return typeof v === "object" && v !== null && !Array.isArray(v) && typeof (v as BsonBinary).$binary === "string";
}

/** True for an element: an object with a `$Type`. */
export function isElement(v: BsonValue | undefined): v is BsonDocument & { $Type: string } {
  return typeof v === "object" && v !== null && !Array.isArray(v) && typeof (v as BsonDocument).$Type === "string";
}

/** Reads the BSON document (or array) at `pos`. */
export function readDocument(buf: Buffer, pos = 0, isArray = false): BsonValue {
  const size = buf.readInt32LE(pos);
  const end = pos + size - 1;
  let p = pos + 4;
  const obj: BsonDocument = {};
  const arr: BsonValue[] = [];
  while (p < end) {
    const type = buf[p++]!;
    const nameEnd = buf.indexOf(0, p);
    const name = buf.toString("utf8", p, nameEnd);
    p = nameEnd + 1;
    let v: BsonValue;
    switch (type) {
      case 0x01: // double
        v = buf.readDoubleLE(p);
        p += 8;
        break;
      case 0x02: {
        // string
        const len = buf.readInt32LE(p);
        v = buf.toString("utf8", p + 4, p + 4 + len - 1);
        p += 4 + len;
        break;
      }
      case 0x03: // document
      case 0x04: {
        // array
        const len = buf.readInt32LE(p);
        v = readDocument(buf, p, type === 0x04);
        p += len;
        break;
      }
      case 0x05: {
        // binary — a $ID or a pointer; base64 so two pointers compare as strings
        const len = buf.readInt32LE(p);
        v = { $binary: buf.toString("base64", p + 5, p + 5 + len) };
        p += 5 + len;
        break;
      }
      case 0x07: // ObjectId
        v = { $binary: buf.toString("base64", p, p + 12) };
        p += 12;
        break;
      case 0x08: // boolean
        v = buf[p] === 1;
        p += 1;
        break;
      case 0x09: // UTC datetime
      case 0x11: // timestamp
      case 0x12: // int64
        v = Number(buf.readBigInt64LE(p));
        p += 8;
        break;
      case 0x0a: // null
        v = null;
        break;
      case 0x10: // int32
        v = buf.readInt32LE(p);
        p += 4;
        break;
      case 0x13: // decimal128
        v = { $binary: buf.toString("base64", p, p + 16) };
        p += 16;
        break;
      default:
        throw new Error(`.mxunit: BSON type 0x${type.toString(16)} at byte ${p} is not read by this reader`);
    }
    if (isArray) arr.push(v);
    else obj[name] = v;
  }
  return isArray ? arr : obj;
}

/** The top-level string fields of a BSON document, skipping every nested document (cheap). */
export function readTopLevelStrings(buf: Buffer): Record<string, string> {
  const end = buf.readInt32LE(0) - 1;
  let p = 4;
  const out: Record<string, string> = {};
  while (p < end) {
    const type = buf[p++]!;
    const nameEnd = buf.indexOf(0, p);
    const name = buf.toString("utf8", p, nameEnd);
    p = nameEnd + 1;
    switch (type) {
      case 0x01:
        p += 8;
        break;
      case 0x02: {
        const len = buf.readInt32LE(p);
        out[name] = buf.toString("utf8", p + 4, p + 4 + len - 1);
        p += 4 + len;
        break;
      }
      case 0x03:
      case 0x04:
        p += buf.readInt32LE(p);
        break;
      case 0x05:
        p += 5 + buf.readInt32LE(p);
        break;
      case 0x07:
        p += 12;
        break;
      case 0x08:
        p += 1;
        break;
      case 0x09:
      case 0x11:
      case 0x12:
        p += 8;
        break;
      case 0x0a:
        break;
      case 0x10:
        p += 4;
        break;
      case 0x13:
        p += 16;
        break;
      default:
        throw new Error(`.mxunit: BSON type 0x${type.toString(16)} at byte ${p} is not read by this reader`);
    }
  }
  return out;
}
