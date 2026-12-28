// รัน: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');

const tx = (date, price = 50000, usd = 100) => {
    const [y, m, d] = date.split('-').map(Number);
    return { date, price, amountUSD: usd, amountBTC: usd / price, _ts: new Date(y, m - 1, d).getTime() };
};
const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const months = (n, y = 2024, m = 1) => Array.from({ length: n }, (_, i) => {
    const d = new Date(y, m - 1 + i, 15);
    return tx(`${d.getFullYear()}-${d.getMonth() + 1}-15`);
});
const got = (g, id) => g.achievements.find(a => a.id === id);

test('พอร์ตว่างไม่พัง และเริ่มที่เลเวล 1', () => {
    const g = G.compute([], { now: at('2025-06-10') });
    assert.equal(g.xp, 0);
    assert.equal(g.level.level, 1);
    assert.equal(g.streak.current, 0);
    assert.equal(g.unlocked, 0);
    assert.equal(g.quests.items.length, 3);
    assert.equal(g.calendar.length, 12);
});

test('streak ยังอยู่ถ้าเดือนนี้ยังไม่ซื้อแต่เดือนที่แล้วซื้อ', () => {
    const list = months(4);                                   // ม.ค.–เม.ย. 2024
    const pending = G.compute(list, { now: at('2024-05-20') }).streak;
    assert.deepEqual([pending.current, pending.doneThisMonth, pending.daysLeft], [4, false, 12]);
    assert.equal(G.compute(list, { now: at('2024-04-30') }).streak.doneThisMonth, true);
    const broken = G.compute(list, { now: at('2024-06-01') }).streak;
    assert.deepEqual([broken.current, broken.best], [0, 4]);
});

test('streak ต่อเนื่องข้ามปี และซื้อหลายไม้ในเดือนเดียวนับครั้งเดียว', () => {
    const g = G.compute([tx('2024-11-01'), tx('2024-12-31'), tx('2024-12-01'), tx('2025-01-01')], { now: at('2025-01-02') });
    assert.equal(g.streak.current, 3);
});

test('ลำดับข้อมูลเข้าไม่มีผลต่อผลลัพธ์ และไม่แก้ไข array เดิม', () => {
    const list = months(8), rev = list.slice().reverse(), copy = rev.slice();
    const opt = { now: at('2024-08-20') };
    assert.deepEqual(G.compute(list, opt), G.compute(rev, opt));
    assert.deepEqual(rev, copy);
});

test('XP ไม่ขึ้นกับจำนวนเงิน และซอยไม้ถี่ๆ ไม่ช่วยปั๊ม XP', () => {
    const now = at('2024-01-31');
    const small = G.compute([tx('2024-01-10', 5e7, 10)], { now }), big = G.compute([tx('2024-01-10', 5e7, 90)], { now });
    assert.equal(small.xp, big.xp);
    const spam = n => G.compute(Array.from({ length: n }, () => tx('2024-01-10', 5e7, 1)), { now }).xp;
    assert.equal(spam(5), spam(9));
});

test('เลเวลเพิ่มตาม XP และ progress อยู่ในช่วง 0–1', () => {
    assert.equal(G.levelFromXp(0).level, 1);
    assert.equal(G.levelFromXp(199).level, 1);
    assert.equal(G.levelFromXp(200).level, 2);
    assert.equal(G.levelFromXp(499).level, 2);
    assert.equal(G.levelFromXp(500).level, 3);
    for (let x = 0; x < 60000; x += 137) {
        const l = G.levelFromXp(x);
        assert.ok(l.progress >= 0 && l.progress < 1);
        assert.ok(l.title);
    }
});

test('เควสต์: ซื้อ 2 วันต่างกัน และครบงวดปกติของตัวเอง', () => {
    const past = months(3);                                   // งวดละ $100
    const q = (list) => G.compute([...past, ...list], { now: at('2024-04-20') }).quests.items.map(i => i.done);
    assert.deepEqual(q([]), [false, false, false]);
    assert.deepEqual(q([tx('2024-04-02', 50000, 40)]), [true, false, false]);
    assert.deepEqual(q([tx('2024-04-02', 50000, 60), tx('2024-04-02', 50000, 60)]), [true, false, true]);
    assert.deepEqual(q([tx('2024-04-02', 50000, 40), tx('2024-04-09', 50000, 60)]), [true, true, true]);
});

test('งวดปกติใช้ค่ากลาง งวดใหญ่ผิดปกติครั้งเดียวไม่ดันเป้าสูงขึ้น', () => {
    const list = [...months(4), tx('2024-05-15', 50000, 5000)];
    assert.equal(G.compute(list, { now: at('2024-06-10') }).quests.typicalUSD, 100);
});

test('เหรียญตราสะสม: ปลดล็อกตรงเกณฑ์พอดีแม้ทศนิยมคลาดเคลื่อน', () => {
    // 0.0001 x 10 = 0.0009999999999999998 ใน floating point
    const list = Array.from({ length: 10 }, (_, i) => ({ ...tx(`2024-01-${i + 1}`), amountBTC: 0.0001 }));
    const a = got(G.compute(list, { now: at('2024-02-01') }), 'sats_100k');
    assert.equal(a.unlockedAt, list[9]._ts);
});

test('เหรียญตราใจนิ่ง: ซื้อต่ำกว่าทุนเฉลี่ย ไม่นับไม้แรก', () => {
    const now = at('2024-03-01');
    assert.equal(got(G.compute([tx('2024-01-01', 50000)], { now }), 'dip_1').unlockedAt, null);
    const g = G.compute([tx('2024-01-01', 50000), tx('2024-02-01', 34000)], { now });
    assert.ok(got(g, 'dip_1').unlockedAt);
    assert.ok(got(g, 'brave_30').unlockedAt);
});

test('HODL นับจากไม้แรก และไม่ปลดล็อกก่อนครบปี', () => {
    const list = [tx('2024-03-10')];
    assert.equal(got(G.compute(list, { now: at('2025-03-09') }), 'hodl_1y').unlockedAt, null);
    assert.ok(got(G.compute(list, { now: at('2025-03-10') }), 'hodl_1y').unlockedAt);
});

test('เหรียญลับ: Pizza Day', () => {
    const g = G.compute([tx('2024-05-22')], { now: at('2024-06-01') });
    assert.ok(got(g, 'pizza').unlockedAt);
    assert.equal(got(g, 'genesis').unlockedAt, null);
});

test('ข้อมูลเพี้ยนไม่ทำให้พัง: วันที่ว่าง วันที่อนาคต ยอดเป็น 0', () => {
    const g = G.compute([
        { date: '???', price: 50000, amountUSD: 100, amountBTC: 0, _ts: 0 },
        tx('2030-01-01'),
        { date: 'x', price: 0, amountUSD: 0, amountBTC: 'abc', _ts: NaN },
        tx('2024-01-05')
    ], { now: at('2024-01-20') });
    assert.equal(g.streak.current, 1);
    assert.equal(g.streak.best, 1);
    assert.equal(g.totalSats, 400000); // 2 รายการที่ใช้ได้ (วันที่ว่าง + 5 ม.ค.)
    assert.ok(Number.isFinite(g.xp));
});

test('nextTier: หาชั้นถัดไปและเวลาโดยประมาณจากความเร็ว 6 เดือนล่าสุด', () => {
    const tiers = [{ name: 'B', min: 0.05 }, { name: 'A', min: 0.01 }, { name: 'egg', min: 0 }];
    const g = G.compute(months(6), { now: at('2024-06-20') }); // 0.002/เดือน รวม 0.012
    const n = G.nextTier(g, tiers);
    assert.equal(n.current.name, 'A');
    assert.equal(n.next.name, 'B');
    assert.equal(n.satsLeft, 3800000);
    assert.equal(n.monthsLeft, 19);
    assert.equal(G.nextTier(G.compute([{ ...tx('2024-01-01'), amountBTC: 2 }], { now: at('2024-01-02') }), tiers).next, null);
});

test('dream: มูลค่าพอร์ตและของที่แลกได้', () => {
    const d = G.dream({ totalBTC: 0.1, invested: 5000, price: 100000, thbRate: 35 });
    assert.equal(d.value, 10000);
    assert.equal(d.profit, 5000);
    assert.equal(d.multiple, 2);
    assert.ok(d.items.length && d.items.every(i => i.count >= 1 && i.count * i.thb <= 350000));
    assert.deepEqual(G.dream({ totalBTC: 0, invested: 0, price: 1, thbRate: 35 }).items, []);
});
