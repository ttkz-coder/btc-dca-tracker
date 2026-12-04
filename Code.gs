const SHEET_NAME = "BTCTransactions";
const SETTINGS_SHEET_NAME = "Settings";

// [FAST LOADING] รวมการเรียก Spreadsheet ไว้ที่เดียว เพื่อลดภาระการดึงข้อมูลจาก Server
function getSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let txSheet = ss.getSheetByName(SHEET_NAME);
  let setSheet = ss.getSheetByName(SETTINGS_SHEET_NAME);

  // เช็คและสร้าง Sheet แบบรวบรัด (ถ้ามี Sheet อยู่แล้วโค้ดส่วนนี้จะข้ามไปเลย ทำให้ไวขึ้น)
  if (!txSheet) {
    txSheet = ss.insertSheet(SHEET_NAME);
    txSheet.appendRow(["Timestamp", "Date", "Price (USD)", "Amount (USD)", "Amount (BTC)"]);
    txSheet.setColumnWidths(1, 5, 150);
  }
  if (!setSheet) {
    setSheet = ss.insertSheet(SETTINGS_SHEET_NAME);
    setSheet.appendRow(["Key", "Value"]);
    setSheet.appendRow(["BTC_GOAL", 1.0]);
  }

  return { ss, txSheet, setSheet };
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// แปลงวันที่เป็น "yyyy-MM-dd" ตาม Timezone ของชีต เพื่อไม่ให้วันที่เลื่อนเมื่อเปิดจากเครื่องที่ Timezone ต่างกัน
function formatDateCell(value, tz) {
  if (value instanceof Date) return Utilities.formatDate(value, tz, "yyyy-MM-dd");
  return String(value);
}

// อ่านข้อมูลทั้งหมด (ใช้ทั้ง doGet และตอบกลับหลังบันทึก เพื่อให้ Client ไม่ต้องยิง request ซ้ำ)
function readAll(sheets) {
  const sheet = sheets.txSheet;
  const tz = sheets.ss.getSpreadsheetTimeZone();
  const lastRow = sheet.getLastRow();
  const transactions = [];

  // Bulk Read ครั้งเดียว ระบุ 5 คอลัมน์ชัดเจน
  if (lastRow > 1) {
    const data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      if (row[1] && row[2]) { // เช็คว่ามี Date และ Price
        transactions.push({
          rowNumber: i + 2,
          id: row[0] instanceof Date ? row[0].getTime() : null, // Timestamp ใช้ยืนยันว่าเป็นแถวเดิม
          date: formatDateCell(row[1], tz),
          price: Number(row[2]),
          amountUSD: Number(row[3]),
          amountBTC: btcOf(row)
        });
      }
    }
  }

  let btcGoal = 1.0;
  const settingsData = sheets.setSheet.getDataRange().getValues();
  for (let i = 0; i < settingsData.length; i++) {
    if (settingsData[i][0] === "BTC_GOAL") {
      btcGoal = Number(settingsData[i][1]) || 1.0;
      break;
    }
  }

  return { transactions: transactions, btcGoal: btcGoal };
}

// หาแถวที่ต้องการแก้/ลบ โดยยืนยันด้วย Timestamp (id) หรือ ราคา+ยอดเงิน
// ป้องกันการลบผิดแถวเมื่อเลขแถวเลื่อน (เช่น มีการลบจากอีกเครื่อง หรือแก้ในชีตโดยตรง)
function findRow(sheet, rowNumber, key) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
  const matches = (r) => {
    if (key.id) return r[0] instanceof Date && r[0].getTime() === Number(key.id);
    return Math.abs(Number(r[2]) - Number(key.price)) < 1e-6 && Math.abs(Number(r[3]) - Number(key.amountUSD)) < 1e-6;
  };
  const idx = Number(rowNumber) - 2;
  if (idx >= 0 && idx < data.length && matches(data[idx])) return idx + 2;
  for (let i = 0; i < data.length; i++) {
    if (matches(data[i])) return i + 2;
  }
  return -1;
}

// จำนวน BTC ของแถว: ถ้าช่อง BTC ว่าง/เป็น 0/เป็นข้อความ ให้คำนวณจาก ยอดเงิน ÷ ราคา แทน
function btcOf(row) {
  const btc = Number(String(row[4]).replace(/,/g, ''));
  if (btc > 0 && isFinite(btc)) return btc;
  const price = Number(row[2]), usd = Number(row[3]);
  return price > 0 && usd > 0 ? usd / price : 0;
}

// ตั้งรูปแบบตัวเลขช่อง BTC ให้เห็นทศนิยม 8 ตำแหน่ง (ไม่งั้นชีตปัด 0.00012 เป็น 0 ให้ดู)
function formatBtcCell(sheet, row) {
  sheet.getRange(row, 5).setNumberFormat("0.00000000");
}

function validateTx(d) {
  const price = Number(d.price), amountUSD = Number(d.amountUSD);
  let amountBTC = Number(d.amountBTC);
  if (!(amountBTC > 0) && price > 0) amountBTC = amountUSD / price;   // กันกรณี client ส่งค่า BTC มาไม่ครบ
  if (!d.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(d.date))) throw new Error("Invalid date.");
  if (!(price > 0) || !(amountUSD > 0) || !(amountBTC > 0) || !isFinite(amountBTC)) throw new Error("Invalid numbers.");
  return [d.date, price, amountUSD, amountBTC];
}

// --- Relative Unrealized Profit (on-chain) ---
// bitcoin-data.com ไม่ส่ง CORS header ให้เบราว์เซอร์ จึงให้ GAS ดึงแทน และ cache ไว้ 6 ชม. เพราะ API ฟรีจำกัดจำนวนครั้ง
// BGeometrics เรียก RUP ว่า NUP (Net Unrealized Profit) — ตัวชี้วัดเดียวกัน
// แผนฟรีจำกัด 10 ครั้ง/ชม. และ 15 ครั้ง/วัน และไม่ให้ข้อมูล 7 วันล่าสุด
const RUP_URLS = [
  'https://bitcoin-data.com/v1/nup'
];
const RUP_CACHE_KEY = 'rup_v1';
const RUP_CACHE_SEC = 6 * 60 * 60;
const RUP_ERROR_CACHE_SEC = 30 * 60; // พักไว้ 30 นาทีเมื่อดึงไม่ได้ จะได้ไม่เผาโควต้า

// แปลงแต่ละแถวเป็น [เวลา ms, ค่า] โดยไม่ผูกกับชื่อ field ตายตัว
function parseRupRow(r) {
  if (!r || typeof r !== 'object') return null;
  let t = NaN;
  if (r.unixTs) { t = Number(r.unixTs); if (t < 1e12) t *= 1000; }
  else t = Date.parse(r.d || r.date || r.theDay || '');
  const keys = Object.keys(r);
  const key = keys.find(k => /^(nup|rup)$|relative/i.test(k)) ||
              keys.find(k => !/^(d|date|theDay|unixTs|timestamp|t)$/i.test(k) && isFinite(parseFloat(r[k])));
  const v = key ? parseFloat(r[key]) : NaN;
  return isFinite(t) && isFinite(v) ? [t, Math.round(v * 10000) / 10000] : null;
}

function getRup(force) {
  const cache = CacheService.getScriptCache();
  if (!force) {
    const hit = cache.get(RUP_CACHE_KEY);
    if (hit) return JSON.parse(hit);
  }
  const tried = [];
  for (const url of RUP_URLS) {
    try {
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
      const code = res.getResponseCode(), body = res.getContentText();
      tried.push({ url: url, code: code, sample: body.slice(0, 160) });
      if (code !== 200) continue;
      const data = JSON.parse(body);
      const rows = (Array.isArray(data) ? data : [data]).map(parseRupRow).filter(Boolean).sort((a, b) => a[0] - b[0]);
      if (!rows.length) continue;
      const out = { status: 'success', source: url, series: rows.slice(-400), fetchedAt: Date.now() };
      cache.put(RUP_CACHE_KEY, JSON.stringify(out), RUP_CACHE_SEC);
      return out;
    } catch (err) {
      tried.push({ url: url, error: String(err && err.message || err) });
    }
  }
  const detail = tried.map(x => x.url.split('/').pop() + ' → ' + (x.code || x.error)).join(', ');
  const fail = { status: 'error', message: 'RUP source unavailable (' + detail + ')', tried: tried };
  cache.put(RUP_CACHE_KEY, JSON.stringify(fail), RUP_ERROR_CACHE_SEC);
  return fail;
}

// รันจากตัวแก้ไข Apps Script: ขอสิทธิ์ที่ขาด (เช่น "เชื่อมต่อบริการภายนอก") แล้วดึง RUP ใหม่ ดูผลใน "บันทึกการดำเนินการ"
function testRup() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  console.log(JSON.stringify(getRup(true)).slice(0, 500));
}

function doGet(e) {
  try {
    const action = e && e.parameter && e.parameter.action;
    if (action === 'rup') return jsonOut(getRup(e.parameter.force === '1'));
    return jsonOut(readAll(getSheets()));
  } catch (error) {
    return jsonOut({ status: "error", error: error.message, message: error.message });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    if (!e || !e.postData) throw new Error("Missing request body.");
    const requestData = JSON.parse(e.postData.contents);

    // Lock ป้องกันการเขียนชนกัน (เช่น กดบันทึกจาก 2 เครื่องพร้อมกัน)
    lock.waitLock(20000);

    const sheets = getSheets();
    const sheet = sheets.txSheet;

    // กันบันทึกซ้ำ: ถ้า request เดิมถูก retry (เน็ตหลุดตอนรอผลตอบกลับ) จะไม่บันทึกซ้ำ
    const cache = CacheService.getScriptCache();
    const reqKey = requestData.reqId ? "req_" + String(requestData.reqId).slice(0, 200) : null;
    if (reqKey && cache.get(reqKey)) {
      const fresh = readAll(sheets);
      fresh.status = "success"; fresh.action = requestData.action; fresh.duplicate = true;
      return jsonOut(fresh);
    }

    if (requestData.action === 'add') {
      const values = validateTx(requestData);
      sheet.appendRow([new Date()].concat(values));
      formatBtcCell(sheet, sheet.getLastRow());

    } else if (requestData.action === 'update') {
      const values = validateTx(requestData);
      const row = findRow(sheet, requestData.row, requestData.key || {});
      if (row < 2) throw new Error("Record not found. Please reload.");
      // แก้ไขในแถวเดิมครั้งเดียว (เดิมใช้ ลบ+เพิ่ม ถ้าเพิ่มล้มเหลวข้อมูลจะหาย)
      sheet.getRange(row, 2, 1, 4).setValues([values]);
      formatBtcCell(sheet, row);

    } else if (requestData.action === 'delete') {
      const row = requestData.key ? findRow(sheet, requestData.row, requestData.key) : Number(requestData.row);
      if (!(row > 1) || row > sheet.getLastRow()) throw new Error("Record not found. Please reload.");
      sheet.deleteRow(row);

    } else if (requestData.action === 'setGoal') {
      const newGoal = Number(requestData.goal);
      if (!(newGoal > 0)) throw new Error("Invalid goal.");
      const settingsSheet = sheets.setSheet;
      const settingsData = settingsSheet.getDataRange().getValues();
      let found = false;

      for (let i = 0; i < settingsData.length; i++) {
        if (settingsData[i][0] === "BTC_GOAL") {
          settingsSheet.getRange(i + 1, 2).setValue(newGoal);
          found = true;
          break;
        }
      }

      if (!found) {
        settingsSheet.appendRow(["BTC_GOAL", newGoal]);
      }

    } else {
      throw new Error("Invalid action parameter: " + requestData.action);
    }

    SpreadsheetApp.flush();
    if (reqKey) cache.put(reqKey, "1", 600);

    // ส่งข้อมูลล่าสุดกลับไปเลย Client ไม่ต้องโหลดใหม่อีกรอบ (ลดจาก 2-3 request เหลือ 1)
    const result = readAll(sheets);
    result.status = "success"; result.action = requestData.action;
    return jsonOut(result);
  } catch (error) {
    return jsonOut({ status: "error", message: error.message });
  } finally {
    lock.releaseLock();
  }
}
