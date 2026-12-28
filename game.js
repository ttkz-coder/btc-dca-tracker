// ===== Stacker Quest: กติกาเกมทั้งหมด (ไม่ยุ่งกับ DOM) =====
// ทุกอย่างคำนวณจากประวัติการซื้อใน Google Sheet จึงไม่ต้องแก้ฝั่ง Apps Script และทุกเครื่องเห็นเลเวลตรงกัน
// หลักการ: ให้รางวัล "วินัย" ไม่ใช่ "จำนวนเงิน" — ซื้อ 100 บาทหรือแสนบาทได้ XP ต่อไม้เท่ากัน
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StackGame = api;
})(typeof self !== 'undefined' ? self : this, function () {
    const SATS = 1e8;

    const XP = {
        perTx: 20, txCapPerMonth: 5,              // เกิน 5 ไม้/เดือนไม่ได้ XP เพิ่ม กันการซอยไม้ปั๊มเลเวล
        quest: { stack: 100, split: 50, typical: 50 },
        streakStep: 10, streakCap: 12             // โบนัสต่อเนื่อง +10 ต่อเดือน สูงสุด +120
    };

    const RARITY = {
        common: { th: 'ทั่วไป', xp: 100 },
        rare: { th: 'หายาก', xp: 250 },
        epic: { th: 'มหากาพย์', xp: 500 },
        legend: { th: 'ตำนาน', xp: 1000 }
    };

    const TITLES = [
        [30, 'ตำนาน Satoshi'], [20, 'เจ้าสำนัก HODL'], [15, 'นักรบตลาดหมี'],
        [10, 'มือเพชร'], [6, 'จอมยุทธ์ DCA'], [3, 'นักเก็บเศษ Sats'], [1, 'มือใหม่หัดเก็บ']
    ];

    // stat: ค่าที่ใช้เทียบ, goal: เป้า — ปลดล็อกเมื่อ stat >= goal
    const ACHIEVEMENTS = [
        { id: 'first', cat: 'stack', icon: '🐣', name: 'ก้าวแรก', desc: 'บันทึกการซื้อครั้งแรก', rarity: 'common', stat: 'txCount', goal: 1 },
        { id: 'sats_100k', cat: 'stack', icon: '🪙', name: 'แสนแรก', desc: 'สะสมครบ 100,000 sats', rarity: 'common', stat: 'sats', goal: 1e5 },
        { id: 'sats_1m', cat: 'stack', icon: '💰', name: 'เศรษฐีล้าน Sats', desc: 'สะสมครบ 1,000,000 sats', rarity: 'rare', stat: 'sats', goal: 1e6 },
        { id: 'sats_5m', cat: 'stack', icon: '🏦', name: 'คลังส่วนตัว', desc: 'สะสมครบ 0.05 BTC', rarity: 'epic', stat: 'sats', goal: 5e6 },
        { id: 'sats_10m', cat: 'stack', icon: '💎', name: 'ชมรม 0.1', desc: 'สะสมครบ 0.1 BTC', rarity: 'epic', stat: 'sats', goal: 1e7 },
        { id: 'sats_100m', cat: 'stack', icon: '👑', name: 'Wholecoiner', desc: 'สะสมครบ 1 BTC เต็มเหรียญ', rarity: 'legend', stat: 'sats', goal: 1e8 },

        { id: 'streak_3', cat: 'habit', icon: '🔥', name: 'ไฟติดแล้ว', desc: 'ซื้อต่อเนื่อง 3 เดือน', rarity: 'common', stat: 'bestStreak', goal: 3 },
        { id: 'streak_6', cat: 'habit', icon: '⚡', name: 'ครึ่งปีไม่มีแผ่ว', desc: 'ซื้อต่อเนื่อง 6 เดือน', rarity: 'rare', stat: 'bestStreak', goal: 6 },
        { id: 'streak_12', cat: 'habit', icon: '🌋', name: 'วินัยเหล็ก', desc: 'ซื้อต่อเนื่อง 12 เดือน', rarity: 'epic', stat: 'bestStreak', goal: 12 },
        { id: 'streak_24', cat: 'habit', icon: '☄️', name: 'เครื่องจักร DCA', desc: 'ซื้อต่อเนื่อง 24 เดือน', rarity: 'legend', stat: 'bestStreak', goal: 24 },
        { id: 'tx_10', cat: 'habit', icon: '🧱', name: 'ก่ออิฐ 10 ก้อน', desc: 'บันทึกครบ 10 ไม้', rarity: 'common', stat: 'txCount', goal: 10 },
        { id: 'tx_50', cat: 'habit', icon: '🏗️', name: 'ผู้รับเหมา', desc: 'บันทึกครบ 50 ไม้', rarity: 'rare', stat: 'txCount', goal: 50 },
        { id: 'tx_100', cat: 'habit', icon: '🏰', name: 'ปราสาท 100 ไม้', desc: 'บันทึกครบ 100 ไม้', rarity: 'epic', stat: 'txCount', goal: 100 },
        { id: 'seasons', cat: 'habit', icon: '📅', name: 'ครบทุกเดือน', desc: 'เคยซื้อครบทั้ง 12 เดือนของปฏิทิน (คนละปีได้)', rarity: 'rare', stat: 'calendarMonths', goal: 12 },

        { id: 'dip_1', cat: 'nerve', icon: '🎣', name: 'ช้อนใต้ทุน', desc: 'ซื้อตอนราคาต่ำกว่าทุนเฉลี่ยของตัวเอง', rarity: 'common', stat: 'dips', goal: 1 },
        { id: 'dip_10', cat: 'nerve', icon: '🥄', name: 'ช้อนสิบคัน', desc: 'ซื้อต่ำกว่าทุนเฉลี่ยครบ 10 ไม้', rarity: 'rare', stat: 'dips', goal: 10 },
        { id: 'brave_30', cat: 'nerve', icon: '🧊', name: 'เลือดเย็น', desc: 'ซื้อตอนราคาต่ำกว่าไม้แพงสุดของตัวเอง 30%', rarity: 'epic', stat: 'deepestDrop', goal: 30, unit: '%' },
        { id: 'hodl_1y', cat: 'nerve', icon: '💪', name: 'HODL 1 ปี', desc: 'ครบ 1 ปีนับจากไม้แรก', rarity: 'rare', years: 1 },
        { id: 'hodl_4y', cat: 'nerve', icon: '🗿', name: 'ผ่านหนึ่งวัฏจักร', desc: 'ครบ 4 ปีนับจากไม้แรก', rarity: 'legend', years: 4 },

        { id: 'pizza', cat: 'secret', icon: '🍕', name: 'Pizza Day', desc: 'ซื้อวันที่ 22 พ.ค. วันที่มีคนจ่าย 10,000 BTC แลกพิซซ่า 2 ถาด', hint: 'วันที่พิซซ่าแพงที่สุดในโลก', rarity: 'rare', md: '5-22' },
        { id: 'genesis', cat: 'secret', icon: '⛓️', name: 'Genesis Block', desc: 'ซื้อวันที่ 3 ม.ค. วันเกิดบล็อกแรกของ Bitcoin', hint: 'วันที่ทุกอย่างเริ่มต้น', rarity: 'rare', md: '1-3' },
        { id: 'whitepaper', cat: 'secret', icon: '📜', name: 'White Paper', desc: 'ซื้อวันที่ 31 ต.ค. วันที่ Satoshi ปล่อยเอกสารต้นฉบับ', hint: 'คืนปล่อยผี ที่มีเอกสารหลุดออกมา 9 หน้า', rarity: 'rare', md: '10-31' }
    ];

    // ราคาโดยประมาณ (บาท) ไว้เทียบเล่นๆ ในเครื่องฝันกลางวัน เรียงจากแพงไปถูก
    const WISHES = [
        { icon: '🏝️', name: 'พูลวิลล่า', thb: 15000000 },
        { icon: '🏢', name: 'คอนโดในเมือง', thb: 3500000 },
        { icon: '🚗', name: 'รถ EV', thb: 900000 },
        { icon: '📷', name: 'กล้องฟูลเฟรมตัวท็อป', thb: 220000 },
        { icon: '🔭', name: 'เลนส์ 70-200 f/2.8', thb: 90000 },
        { icon: '🗾', name: 'ทริปญี่ปุ่น', thb: 45000 },
        { icon: '📱', name: 'มือถือเครื่องใหม่', thb: 30000 },
        { icon: '🍣', name: 'โอมากาเสะ', thb: 3500 },
        { icon: '🍲', name: 'บุฟเฟต์ชาบู', thb: 499 },
        { icon: '🍜', name: 'ก๋วยเตี๋ยว', thb: 60 }
    ];

    const monthIdx = d => d.getFullYear() * 12 + d.getMonth();

    function satsOf(t) {
        const b = parseFloat(t.amountBTC), p = parseFloat(t.price), u = parseFloat(t.amountUSD);
        const btc = b > 0 && isFinite(b) ? b : (p > 0 && u > 0 ? u / p : 0);
        return Math.round(btc * SATS); // ใช้จำนวนเต็ม กันทศนิยมสะสมคลาดเคลื่อนจนปลดล็อกไม่ตรงเกณฑ์
    }

    function median(arr) {
        if (!arr.length) return 0;
        const s = arr.slice().sort((a, b) => a - b), m = s.length >> 1;
        return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    }

    // XP สะสมที่ต้องมีเพื่อถึงเลเวล n: 200, 300, 400, ... ต่อเลเวล
    const xpForLevel = n => 200 * (n - 1) + 50 * (n - 1) * (n - 2);

    function levelFromXp(xp) {
        let level = 1;
        while (xp >= xpForLevel(level + 1)) level++;
        const base = xpForLevel(level), next = xpForLevel(level + 1);
        return { level, title: TITLES.find(t => level >= t[0])[1], into: xp - base, need: next - base, progress: (xp - base) / (next - base) };
    }

    function questStatus(month, typicalUSD) {
        return {
            stack: !!month,
            split: !!month && month.days.size >= 2,
            // เผื่อ 10% เพราะยอดบาทแปลงเป็นดอลลาร์แล้วแกว่งตามเรท
            typical: !!month && month.usd > 0 && month.usd >= typicalUSD * 0.9
        };
    }

    // งวดปกติ = ค่ากลางของ 6 เดือนล่าสุด (ที่มีการซื้อ) ก่อนเดือนที่กำหนด
    function typicalBefore(months, idx) {
        const past = [...months.keys()].filter(k => k < idx).sort((a, b) => a - b).slice(-6);
        return median(past.map(k => months.get(k).usd));
    }

    function compute(transactions, { now = new Date() } = {}) {
        const nowIdx = monthIdx(now);
        const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
        const list = (transactions || []).map(t => {
            const ts = Number(t._ts), price = parseFloat(t.price), usd = parseFloat(t.amountUSD);
            return { ts: ts > 0 ? ts : 0, sats: satsOf(t), price: price > 0 ? price : 0, usd: usd > 0 ? usd : 0 };
        }).filter(t => t.sats > 0 && t.ts < endOfToday)
            .sort((a, b) => a.ts - b.ts || a.price - b.price || a.usd - b.usd);

        const stats = { txCount: 0, sats: 0, bestStreak: 0, calendarMonths: 0, dips: 0, deepestDrop: 0 };
        const months = new Map(), calMonths = new Set(), unlockedAt = {};
        let paidUSD = 0, peak = 0, run = 0, lastIdx = null, firstTs = 0, xp = 0;

        for (const t of list) {
            const avg = stats.sats > 0 ? paidUSD / (stats.sats / SATS) : 0;
            if (avg > 0 && t.price > 0 && t.price < avg) stats.dips++;
            if (peak > 0 && t.price > 0) stats.deepestDrop = Math.max(stats.deepestDrop, Math.round((1 - t.price / peak) * 1000) / 10);
            peak = Math.max(peak, t.price);
            stats.txCount++; stats.sats += t.sats; paidUSD += t.usd;

            let md = '';
            if (t.ts) { // รายการที่วันที่อ่านไม่ออกนับยอดให้ แต่ไม่นับเรื่องเดือน/ความต่อเนื่อง
                const d = new Date(t.ts), idx = monthIdx(d);
                if (!firstTs) firstTs = t.ts;
                if (idx !== lastIdx) {
                    run = lastIdx !== null && idx === lastIdx + 1 ? run + 1 : 1;
                    lastIdx = idx;
                    months.set(idx, { tx: 0, sats: 0, usd: 0, days: new Set(), run });
                }
                const m = months.get(idx);
                m.tx++; m.sats += t.sats; m.usd += t.usd; m.days.add(d.getDate());
                stats.bestStreak = Math.max(stats.bestStreak, run);
                calMonths.add(d.getMonth()); stats.calendarMonths = calMonths.size;
                md = `${d.getMonth() + 1}-${d.getDate()}`;
            }
            for (const a of ACHIEVEMENTS) {
                if (a.id in unlockedAt) continue;
                if (a.md ? a.md === md : a.stat && stats[a.stat] >= a.goal) unlockedAt[a.id] = t.ts;
            }
        }

        const first = firstTs ? new Date(firstTs) : null;
        const achievements = ACHIEVEMENTS.map(a => {
            let at = a.id in unlockedAt ? unlockedAt[a.id] : null, value = 0, goal = 1;
            if (a.years) {
                goal = a.years * 12;
                if (first) {
                    const due = new Date(first.getFullYear() + a.years, first.getMonth(), first.getDate()).getTime();
                    if (now.getTime() >= due) at = due;
                    value = Math.min(goal, nowIdx - monthIdx(first) - (now.getDate() < first.getDate() ? 1 : 0));
                }
            } else if (a.stat) { goal = a.goal; value = Math.min(goal, stats[a.stat]); }
            else value = at !== null ? 1 : 0;
            return { ...a, xp: RARITY[a.rarity].xp, unit: a.years ? 'เดือน' : a.unit || '', unlockedAt: at, value, goal, progress: at !== null ? 1 : Math.max(0, value / goal) };
        });

        for (const [idx, m] of months) {
            xp += Math.min(m.tx, XP.txCapPerMonth) * XP.perTx;
            const q = questStatus(m, typicalBefore(months, idx));
            for (const k in q) if (q[k]) xp += XP.quest[k];
            if (m.run >= 2) xp += Math.min(m.run, XP.streakCap) * XP.streakStep;
        }
        achievements.forEach(a => { if (a.unlockedAt !== null) xp += a.xp; });

        const thisMonth = months.get(nowIdx) || null, prev = months.get(nowIdx - 1);
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const typicalUSD = typicalBefore(months, nowIdx), q = questStatus(thisMonth, typicalUSD);
        const daysLeft = daysInMonth - now.getDate() + 1; // นับวันนี้ด้วย

        const calendar = Array.from({ length: 12 }, (_, i) => {
            const idx = nowIdx - 11 + i, m = months.get(idx);
            return { year: Math.floor(idx / 12), month: idx % 12, sats: m ? m.sats : 0, tx: m ? m.tx : 0, usd: m ? m.usd : 0, current: idx === nowIdx, beforeStart: !first || idx < monthIdx(first) };
        });

        // ความเร็วสะสม: เฉลี่ย 6 เดือนล่าสุด (หรือเท่าที่เริ่มเก็บมา) รวมเดือนที่ไม่ได้ซื้อ
        const span = first ? Math.min(6, nowIdx - monthIdx(first) + 1) : 0;
        const paceSats = span ? calendar.slice(-span).reduce((s, m) => s + m.sats, 0) / span : 0;

        return {
            xp, level: levelFromXp(xp), totalSats: stats.sats, paceSats, calendar, achievements,
            unlocked: achievements.filter(a => a.unlockedAt !== null).length,
            streak: { current: thisMonth ? thisMonth.run : prev ? prev.run : 0, best: stats.bestStreak, doneThisMonth: !!thisMonth, daysLeft },
            quests: {
                daysLeft, typicalUSD,
                items: [
                    { id: 'stack', icon: '🪙', name: 'เก็บงวดเดือนนี้', value: q.stack ? 1 : 0, goal: 1, done: q.stack, xp: XP.quest.stack },
                    { id: 'split', icon: '✂️', name: 'แบ่งซื้อ 2 วันต่างกัน', value: thisMonth ? Math.min(2, thisMonth.days.size) : 0, goal: 2, done: q.split, xp: XP.quest.split },
                    { id: 'typical', icon: '⚖️', name: 'เก็บให้เท่างวดปกติของตัวเอง', value: thisMonth ? thisMonth.usd : 0, goal: typicalUSD, done: q.typical, xp: XP.quest.typical, money: true }
                ]
            }
        };
    }

    // tiers: [{ name, icon, min (BTC) }] เรียงจากมากไปน้อย
    function nextTier(game, tiers) {
        const min = t => Math.round(t.min * SATS), s = game.totalSats;
        const i = tiers.findIndex(t => s >= min(t));
        const current = tiers[i], next = i > 0 ? tiers[i - 1] : null;
        if (!next) return { current, next: null, satsLeft: 0, monthsLeft: 0, progress: 1 };
        const satsLeft = min(next) - s, base = min(current);
        return { current, next, satsLeft, monthsLeft: game.paceSats > 0 ? Math.ceil(satsLeft / game.paceSats) : null, progress: (s - base) / (min(next) - base) };
    }

    function dream({ totalBTC, invested, price, thbRate }) {
        const value = totalBTC * price, thb = value * thbRate;
        return {
            value, profit: value - invested, multiple: invested > 0 ? value / invested : 0,
            items: WISHES.filter(w => thb >= w.thb).slice(0, 3).map(w => ({ ...w, count: Math.floor(thb / w.thb) }))
        };
    }

    return { compute, nextTier, dream, levelFromXp, RARITY, XP };
});
