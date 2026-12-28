// ===== Stacker Quest: ส่วนแสดงผล =====
// ใช้ state/ฟังก์ชันร่วมกับ index.html (transactions, btcPriceData, isPrivacyMode, formatCurrency ฯลฯ)
// ถ้าไฟล์นี้โหลดไม่ได้ หน้าเว็บหลักยังใช้งานได้ปกติ (การ์ดเกมจะซ่อนอยู่)
window.StackQuest = (function () {
    const $ = id => document.getElementById(id);
    const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const CATS = { stack: 'สายสะสม', habit: 'สายวินัย', nerve: 'สายใจนิ่ง', secret: 'เหรียญลับ' };
    const SEEN_KEY = 'stackQuestSeen_v1';
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const num = v => Math.round(v).toLocaleString('en-US');
    const secret = v => isPrivacyMode ? '***' : v;
    const pct = v => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(1)}%`;

    let game = null, showAll = false, dreamPrice = null;

    // เขียน DOM เฉพาะเมื่อเนื้อหาเปลี่ยน (ราคาอัปเดตทุกนาที ไม่ควรล้างปุ่มที่กำลังกดอยู่)
    function setHTML(el, html) { if (el._html !== html) { el._html = html; el.innerHTML = html; } }

    const snapshot = () => StackGame.compute(transactions, { now: new Date() });

    function render() {
        game = snapshot();
        $('questCard').classList.remove('hidden');
        $('badgeCard').classList.remove('hidden');
        $('dreamCard').classList.remove('hidden');
        renderLevel(); renderStreak(); renderQuests(); renderTier(); renderAchievements(); renderDream();
    }

    // ---------- เลเวล ----------
    function renderLevel() {
        const l = game.level, C = 2 * Math.PI * 42;
        $('lvNumber').textContent = l.level;
        $('lvTitle').textContent = l.title;
        $('lvNext').textContent = `อีก ${num(l.need - l.into)} XP ถึง Lv.${l.level + 1}`;
        $('lvRing').style.strokeDasharray = C;
        $('lvRing').style.strokeDashoffset = C * (1 - l.progress);
        $('xpTotal').textContent = `${num(game.xp)} XP`;
    }

    // ---------- ความต่อเนื่อง ----------
    function renderStreak() {
        const s = game.streak;
        $('streakNow').textContent = s.current;
        $('streakFlame').style.filter = s.current ? '' : 'grayscale(1) opacity(.4)';
        $('streakBest').textContent = `สถิติ ${s.best} เดือน`;

        setHTML($('streakCalendar'), game.calendar.map(m => {
            const label = `${MONTHS[m.month]} ${m.year + 543}`;
            let cls = 'bg-white/5 border border-white/10 text-gray-600', inner = '', tip = 'ไม่ได้ซื้อ';
            if (m.tx) { cls = 'bg-gradient-to-br from-gold-400 to-gold-600 text-dark shadow-[0_0_8px_rgba(226,192,99,0.35)]'; inner = '<i class="fa-brands fa-bitcoin"></i>'; tip = `${m.tx} ไม้ · ${secret(num(m.sats))} sats`; }
            else if (m.current) { cls = 'border-2 border-dashed border-gold-500/70 text-gold-400'; inner = '<i class="fas fa-plus text-[9px]"></i>'; tip = 'รอเก็บงวดนี้'; }
            else if (m.beforeStart) { cls = 'bg-white/[0.02] border border-white/5'; tip = 'ก่อนเริ่มเก็บ'; }
            else inner = '<i class="fas fa-times text-[9px]"></i>';
            return `<div class="flex flex-col items-center gap-1 min-w-0" title="${label}: ${tip}">
                <div class="w-full max-w-[30px] aspect-square rounded-full flex items-center justify-center text-xs md:text-sm ${cls}" role="img" aria-label="${label}: ${tip}">${inner}</div>
                <span class="text-[9px] md:text-[10px] whitespace-nowrap ${m.current ? 'text-gold-400 font-bold' : 'text-gray-500'}" aria-hidden="true">${MONTHS[m.month].replace(/\.$/, '')}</span>
            </div>`;
        }).join(''));

        let msg;
        if (!game.totalSats) msg = 'ยังไม่มีไม้แรกเลยค่ะ เริ่มกี่บาทก็ได้ XP เท่ากัน ไม่ต้องอาย';
        else if (s.doneThisMonth) msg = s.current >= 2 ? `งวดเดือนนี้เรียบร้อย ไฟติดมา ${s.current} เดือนแล้ว ไปใช้ชีวิตต่อได้ค่ะ` : 'งวดเดือนนี้เรียบร้อย เดือนหน้ากลับมาจุดไฟต่อนะคะ';
        else if (s.current) msg = `เดือนนี้ยังไม่ได้เก็บค่ะ เหลือ ${s.daysLeft} วันก่อนไฟ ${s.current} เดือนจะดับ`;
        else msg = 'ไฟดับไปแล้วค่ะ ไม่เป็นไร เก็บเดือนนี้ไม้เดียวก็จุดใหม่ได้';
        $('streakMsg').textContent = msg;
        $('streakCta').classList.toggle('hidden', s.doneThisMonth);
    }

    // ---------- เควสต์ประจำเดือน ----------
    function renderQuests() {
        const q = game.quests;
        $('questDays').textContent = `เหลือ ${q.daysLeft} วัน`;
        setHTML($('questList'), q.items.map(i => {
            let detail = `${i.value}/${i.goal}`;
            if (i.money) detail = i.goal > 0 ? `${secret(formatCurrency(i.value))} / ${secret(formatCurrency(i.goal))}` : 'งวดแรกตั้งมาตรฐานเองได้เลย';
            const p = i.done ? 1 : i.goal > 0 ? i.value / i.goal : 0;
            return `<li class="flex items-center gap-3 rounded-xl px-3 py-2.5 border ${i.done ? 'bg-success/10 border-success/25' : 'bg-black/30 border-white/5'}">
                <span class="text-xl w-7 text-center shrink-0" aria-hidden="true">${i.icon}</span>
                <div class="flex-1 min-w-0">
                    <p class="text-sm ${i.done ? 'text-gray-300' : 'text-white'}">${i.name}</p>
                    <div class="flex items-center gap-2 mt-1">
                        <div class="flex-1 h-1 bg-black/50 rounded-full overflow-hidden"><div class="h-full rounded-full ${i.done ? 'bg-success' : 'bg-gold-500'}" style="width:${pct(p)}"></div></div>
                        <span class="text-[10px] text-gray-400 font-num shrink-0">${detail}</span>
                    </div>
                </div>
                ${i.done ? '<i class="fas fa-check-circle text-success text-lg shrink-0" role="img" aria-label="สำเร็จ"></i>' : `<span class="text-[11px] font-num font-bold text-gold-400 shrink-0">+${i.xp} XP</span>`}
            </li>`;
        }).join(''));
    }

    // ---------- วิวัฒนาการ (Shrimp → Crab → ...) ----------
    function renderTier() {
        const t = StackGame.nextTier(game, badgesConfig);
        $('tierNow').textContent = isPrivacyMode ? '🔒' : t.current.icon;
        $('tierNext').textContent = isPrivacyMode ? '🔒' : t.next ? t.next.icon : '🏆';
        $('tierBar').style.width = isPrivacyMode ? '0%' : pct(t.progress);
        let text = 'ซ่อนยอดอยู่ค่ะ';
        if (!isPrivacyMode) {
            if (!t.next) text = 'ใหญ่สุดในมหาสมุทรแล้วค่ะ ขอยืมเงินหน่อย';
            else {
                text = `อีก ${num(t.satsLeft)} sats จะกลายเป็น ${t.next.name}`;
                if (t.monthsLeft !== null) {
                    const y = Math.floor(t.monthsLeft / 12), m = t.monthsLeft % 12;
                    text += y >= 50 ? ' · ความเร็วนี้คงต้องฝากลูกหลานเก็บต่อ' : ` · ความเร็วนี้ราว ${y ? y + ' ปี ' : ''}${m || !y ? m + ' เดือน' : ''}`;
                }
            }
        }
        $('tierText').textContent = text;
    }

    // ---------- เหรียญตรา ----------
    const hiddenByPrivacy = a => isPrivacyMode && a.cat === 'stack';   // เหรียญสายสะสมบอกใบ้ยอดที่ถืออยู่
    const RARITY_STYLE = { common: '#9ca3af', rare: '#60a5fa', epic: '#c084fc', legend: '#F5D061' };

    function badgeHTML(a) {
        const priv = hiddenByPrivacy(a), on = a.unlockedAt !== null && !priv, mystery = a.cat === 'secret' && !on;
        const c = RARITY_STYLE[a.rarity], name = mystery ? '???' : a.name;
        const state = priv ? 'ซ่อนอยู่' : on ? 'ปลดล็อกแล้ว' : 'ยังไม่ปลดล็อก';
        return `<button type="button" data-badge="${a.id}" aria-label="${mystery ? 'เหรียญลับ' : name} ${state}" class="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/5 transition-colors min-w-0">
            <span class="relative w-12 h-12 md:w-14 md:h-14 rounded-full flex items-center justify-center text-2xl border-2" style="${on ? `border-color:${c};background:${c}22;box-shadow:0 0 14px ${c}44` : 'border-color:rgba(255,255,255,.08);background:rgba(0,0,0,.3)'}">
                <span style="${on ? '' : 'filter:grayscale(1);opacity:.35'}">${priv ? '🔒' : mystery ? '❔' : a.icon}</span>
            </span>
            <span class="text-[11px] leading-tight text-center w-full ${on ? 'text-gray-200' : 'text-gray-500'}">${name}</span>
            ${on || mystery || priv ? '' : `<span class="w-10 h-1 bg-black/50 rounded-full overflow-hidden"><span class="block h-full bg-gray-400 rounded-full" style="width:${pct(a.progress)}"></span></span>`}
        </button>`;
    }

    function renderAchievements() {
        const all = game.achievements;
        $('badgeCount').textContent = `${game.unlocked}/${all.length}`;
        const grid = list => `<div class="grid grid-cols-4 md:grid-cols-8 gap-1">${list.map(badgeHTML).join('')}</div>`;
        let html;
        if (showAll) {
            html = Object.keys(CATS).map(c => `<div><p class="text-xs text-gray-400 mb-1.5">${CATS[c]}</p>${grid(all.filter(a => a.cat === c))}</div>`).join('');
        } else {
            // ย่อ: ที่เพิ่งได้ล่าสุด + ที่ใกล้ได้ที่สุด
            const won = all.filter(a => a.unlockedAt !== null).sort((a, b) => b.unlockedAt - a.unlockedAt);
            const near = all.filter(a => a.unlockedAt === null && a.cat !== 'secret').sort((a, b) => b.progress - a.progress);
            const nearN = Math.min(near.length, Math.max(4, 8 - won.length));
            html = grid([...won.slice(0, 8 - nearN), ...near.slice(0, nearN)]);
        }
        setHTML($('badgeGrid'), html);
        $('badgeToggle').textContent = showAll ? 'ย่อ' : 'ดูทั้งหมด';
        $('badgeToggle').setAttribute('aria-expanded', showAll);
    }

    function showBadge(id) {
        const a = game.achievements.find(x => x.id === id);
        if (!a) return;
        const priv = hiddenByPrivacy(a), on = a.unlockedAt !== null && !priv, mystery = a.cat === 'secret' && !on;
        const c = RARITY_STYLE[a.rarity], r = StackGame.RARITY[a.rarity];
        let status;
        if (priv) status = 'ปิดโหมดซ่อนยอดก่อนถึงจะดูได้ค่ะ';
        else if (on) status = a.unlockedAt ? `ปลดล็อกเมื่อ ${new Date(a.unlockedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'ปลดล็อกแล้ว';
        else if (mystery) status = 'ยังไม่ปลดล็อก';
        else status = `ความคืบหน้า ${num(a.value)} / ${num(a.goal)}${a.unit === '%' ? '%' : a.unit ? ' ' + a.unit : ''}`;
        Swal.fire({
            html: `<div class="text-6xl mb-3" style="${on ? '' : 'filter:grayscale(1);opacity:.5'}">${priv ? '🔒' : mystery ? '❔' : a.icon}</div>
                <p class="text-xl font-bold">${mystery ? 'เหรียญลับ' : a.name}</p>
                <p class="text-xs font-bold mt-1" style="color:${c}">${r.th} · +${num(r.xp)} XP</p>
                <p class="text-sm text-gray-300 mt-3">${mystery ? `คำใบ้: ${a.hint}` : a.desc}</p>
                <p class="text-xs text-gray-400 mt-3 font-num">${status}</p>`,
            customClass: { popup: 'dark-swal', confirmButton: 'dark-swal-confirm' }, confirmButtonText: 'ปิด'
        });
    }

    // ---------- เครื่องฝันกลางวัน ----------
    const LO = Math.log(10000), HI = Math.log(2000000);            // สเกล log: เลื่อนช่วงราคาต่ำได้ละเอียดพอๆ กับช่วงสูง
    const toPrice = v => Number(Math.exp(LO + (HI - LO) * v / 1000).toPrecision(3));
    const toSlider = p => Math.max(0, Math.min(1000, (Math.log(p) - LO) / (HI - LO) * 1000));

    function renderDream() {
        const s = calculateSummary(), today = btcPriceData.price;
        const price = dreamPrice || (today > 0 ? today * 2 : 200000);
        const d = StackGame.dream({ totalBTC: s.totalBTC, invested: s.totalInvested, price, thbRate });
        const slider = $('dreamSlider');
        slider.value = toSlider(price);
        slider.setAttribute('aria-valuetext', formatCurrency(price, 'USD'));
        $('dreamPrice').textContent = '$' + num(price);
        $('dreamVsToday').textContent = today > 0 ? `${(price / today).toFixed(2)} เท่าของราคาวันนี้` : '';
        $('dreamValue').textContent = secret(formatCurrency(d.value));
        const pEl = $('dreamProfit'), up = d.profit >= 0;
        pEl.textContent = s.totalBTC > 0 ? `${up ? 'กำไร' : 'ขาดทุน'} ${secret(formatCurrency(Math.abs(d.profit)))} · ${d.multiple.toFixed(2)} เท่าของทุน` : 'ยังไม่มีเหรียญ ฝันได้แต่ยังไม่มีผลค่ะ';
        pEl.className = `text-xs font-num mt-1 ${s.totalBTC > 0 ? (up ? 'text-success' : 'text-danger') : 'text-gray-400'}`;

        let html;
        if (isPrivacyMode) html = '<p class="text-xs text-gray-400">ซ่อนยอดอยู่ ฝันในใจไปก่อนค่ะ</p>';
        else if (!d.items.length) html = '<p class="text-xs text-gray-400">ยังแลกก๋วยเตี๋ยวไม่ได้สักชามค่ะ เก็บต่อไป</p>';
        else html = d.items.map(i => `<div class="flex items-center gap-3 bg-black/30 border border-white/5 rounded-xl px-3 py-2">
                <span class="text-xl" aria-hidden="true">${i.icon}</span><span class="text-sm text-gray-300 flex-1">${i.name}</span>
                <span class="font-num font-bold text-gold-400">×${num(i.count)}</span></div>`).join('');
        setHTML($('dreamItems'), html);

        const r = today > 0 ? price / today : 1;
        $('dreamMsg').textContent = r <= 0.6 ? 'ซ้อมใจไว้ค่ะ บิตคอยน์เคยร่วงแรงกว่านี้มาแล้วหลายรอบ ถ้าดูเลขนี้แล้วนอนไม่หลับ แปลว่าลงเยอะไป'
            : r < 0.98 ? 'ถูกลงนิดหน่อย มือ DCA เรียกว่าลดราคาค่ะ'
            : r <= 1.05 ? 'นี่คือความจริงค่ะ ลองเลื่อนดูทั้งสองฝั่ง'
            : r <= 3 ? 'ฝันแบบพอประมาณ แต่อย่าเพิ่งไปดาวน์อะไรนะคะ'
            : r <= 8 ? 'เริ่มฝันไกลแล้วค่ะ ตื่นมาก็ยังต้องไปทำงานอยู่ดี'
            : 'ฝันระดับนี้ต้องห่มผ้าด้วยค่ะ';
    }

    function dreamPreset(kind) {
        const today = btcPriceData.price;
        const p = { half: today * 0.5, now: today, x2: today * 2, '250k': 250000, '1m': 1000000 }[kind];
        if (!(p > 0)) return Toast.fire({ icon: 'warning', title: 'รอราคาแป๊บค่ะ' });
        dreamPrice = p; renderDream();
    }

    // ---------- ฉลอง ----------
    function burst() {
        if (reduceMotion) return;
        const cv = document.createElement('canvas'), g = cv.getContext('2d');
        cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2000;pointer-events:none';
        cv.setAttribute('aria-hidden', 'true');
        const W = cv.width = innerWidth, H = cv.height = innerHeight;
        document.body.appendChild(cv);
        const ps = Array.from({ length: 70 }, () => {
            const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9, v = 500 + Math.random() * 700;
            return { x: W / 2, y: H * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 6 + Math.random() * 8, ph: Math.random() * 6, sp: 5 + Math.random() * 8 };
        });
        let last = performance.now(), t = 0;
        (function frame(now) {
            const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now; t += dt;
            g.clearRect(0, 0, W, H);
            g.globalAlpha = Math.max(0, Math.min(1, (2.6 - t) / 0.6));
            for (const p of ps) {
                p.vy += 1300 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
                const sq = Math.cos(t * p.sp + p.ph);           // บีบแกน x ให้เหมือนเหรียญหมุน
                g.save(); g.translate(p.x, p.y); g.scale(Math.max(0.12, Math.abs(sq)), 1);
                g.fillStyle = '#C8A145'; g.beginPath(); g.arc(0, 0, p.r, 0, 7); g.fill();
                g.fillStyle = sq > 0 ? '#F5D061' : '#E2C063'; g.beginPath(); g.arc(0, 0, p.r * 0.78, 0, 7); g.fill();
                g.restore();
            }
            if (t < 2.6) requestAnimationFrame(frame); else cv.remove();
        })(last);
    }

    const badgeRow = a => `<div class="flex items-center gap-3 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-left">
        <span class="text-2xl">${hiddenByPrivacy(a) ? '🔒' : a.icon}</span>
        <div class="flex-1 min-w-0"><p class="text-sm font-bold">${hiddenByPrivacy(a) ? 'เหรียญสายสะสม' : a.name}</p><p class="text-xs text-gray-400">${hiddenByPrivacy(a) ? 'ซ่อนยอดอยู่' : a.desc}</p></div>
        <span class="text-xs font-num font-bold text-gold-400">+${a.xp}</span></div>`;

    function party({ title, sub, badges = [], levelUp, button }) {
        const shown = badges.slice().sort((a, b) => b.xp - a.xp).slice(0, 4);
        Swal.fire({
            title, confirmButtonText: button,
            html: `<p class="text-sm text-gray-300">${sub}</p>
                ${levelUp ? `<p class="mt-3 text-lg font-bold text-gold-400">เลเวลอัป! Lv.${game.level.level} ${game.level.title}</p>` : ''}
                ${shown.length ? `<div class="flex flex-col gap-2 mt-4">${shown.map(badgeRow).join('')}</div>` : ''}
                ${badges.length > shown.length ? `<p class="text-xs text-gray-400 mt-2">และอีก ${badges.length - shown.length} เหรียญ</p>` : ''}`,
            customClass: { popup: 'dark-swal', title: 'text-gold-400', confirmButton: 'dark-swal-confirm' }
        });
        burst();
    }

    // จำว่าเคยฉลองอะไรไปแล้ว (ต่อเครื่อง) — ตัวเลเวล/เหรียญตราเองไม่ได้เก็บที่นี่
    // undefined = อ่าน localStorage ไม่ได้, null = ยังไม่เคยเปิด
    function readSeen() {
        try {
            const s = JSON.parse(localStorage.getItem(SEEN_KEY));
            return s && Array.isArray(s.ids) ? s : null;
        } catch (e) { return undefined; }
    }
    function markSeen(prev, g) {
        const ids = new Set(prev ? prev.ids : []);
        g.achievements.forEach(a => { if (a.unlockedAt !== null) ids.add(a.id); });
        const seen = { ids: [...ids], level: Math.max(prev ? prev.level : 1, g.level.level) };
        try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
    }
    const newBadges = seen => game.achievements.filter(a => a.unlockedAt !== null && !seen.ids.includes(a.id));

    // เรียกหลังโหลดข้อมูลจากชีตสำเร็จ
    function afterSync() {
        const seen = readSeen();
        if (!game || !game.totalSats || seen === undefined) return;
        if (Swal.isVisible() || !modalEl.classList.contains('hidden')) return; // กำลังทำอย่างอื่นอยู่ ไว้ฉลองรอบหน้า
        if (!seen) {
            party({ title: 'เปิดตัว Stacker Quest', sub: `ประวัติเก่าของคุณไม่สูญเปล่าค่ะ แปลงเป็น ${num(game.xp)} XP ให้แล้ว เริ่มที่ <b>Lv.${game.level.level} ${game.level.title}</b>`, badges: newBadges({ ids: [] }), button: 'ไปดูกัน' });
        } else {
            const fresh = newBadges(seen), levelUp = game.level.level > seen.level;
            if (fresh.length || levelUp) party({ title: fresh.length ? 'ได้เหรียญตราใหม่' : 'เลเวลอัป', sub: 'ระหว่างที่ไม่อยู่ มีของรออยู่ค่ะ', badges: fresh, levelUp, button: 'รับทราบ' });
        }
        markSeen(seen, game);
    }

    // เรียกหลังบันทึกรายการสำเร็จ คืน true ถ้าฉลองไปแล้ว (จะได้ไม่ต้องขึ้น toast ซ้ำ)
    function onSaved({ before, btc, date, isEdit }) {
        const stored = readSeen();
        const seen = stored || { ids: before.achievements.filter(a => a.unlockedAt !== null).map(a => a.id), level: before.level.level };
        const badges = newBadges(seen), levelUp = game.level.level > seen.level;
        markSeen(seen, game);
        const d = parseDate(date), now = new Date();
        const thisMonth = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
        // ย้อนบันทึกของเก่าหรือแก้ไขรายการ ไม่ต้องเด้งฉลองทุกครั้ง ยกเว้นได้เหรียญ/เลเวลใหม่
        if (!badges.length && !levelUp && (isEdit || !thisMonth)) return false;
        const gain = game.xp - before.xp, parts = [];
        if (gain > 0) parts.push(`+${num(gain)} XP`);
        if (game.streak.current >= 2) parts.push(`ไฟติด ${game.streak.current} เดือน 🔥`);
        party({ title: isEdit ? 'แก้ไขแล้ว แถมได้ของ' : `+${secret(num(btc * 1e8))} sats`, sub: parts.join(' · ') || 'บันทึกเรียบร้อยค่ะ', badges, levelUp, button: 'เก็บต่อไป' });
        return true;
    }

    function showRules() {
        const X = StackGame.XP;
        Swal.fire({
            title: 'Stacker Quest เล่นยังไง?',
            html: `<div class="text-left text-sm leading-relaxed text-gray-300">
                <p>แค่ DCA ตามปกติค่ะ ระบบคิดให้จากประวัติใน Google Sheet ทั้งหมด</p>
                <ul class="mt-3 space-y-1.5">
                    <li>🪙 บันทึก 1 ไม้ <b>+${X.perTx} XP</b> (นับสูงสุด ${X.txCapPerMonth} ไม้ต่อเดือน)</li>
                    <li>📋 เควสต์ประจำเดือน <b>+${X.quest.typical} ถึง +${X.quest.stack} XP</b></li>
                    <li>🔥 ซื้อต่อเนื่องหลายเดือน <b>+${X.streakStep} XP</b> คูณจำนวนเดือน (สูงสุด ${X.streakCap * X.streakStep})</li>
                    <li>🏅 เหรียญตรา <b>+100 ถึง +1,000 XP</b></li>
                </ul>
                <p class="mt-3">ซื้อมากซื้อน้อยได้ XP ต่อไม้เท่ากัน เพราะเกมนี้วัดวินัย ไม่ได้วัดกระเป๋าเงิน อย่ากู้มาปั๊มเลเวลนะคะ</p>
            </div>`,
            customClass: { popup: 'dark-swal', confirmButton: 'dark-swal-confirm' }, confirmButtonText: 'เข้าใจแล้ว'
        });
    }

    $('questInfoBtn').addEventListener('click', showRules);
    $('badgeToggle').addEventListener('click', () => { showAll = !showAll; renderAchievements(); });
    $('badgeGrid').addEventListener('click', e => { const b = e.target.closest('[data-badge]'); if (b) showBadge(b.dataset.badge); });
    $('dreamSlider').addEventListener('input', e => { dreamPrice = toPrice(+e.target.value); renderDream(); });
    $('dreamPresets').addEventListener('click', e => { const b = e.target.closest('[data-dream]'); if (b) dreamPreset(b.dataset.dream); });

    return { render, snapshot, afterSync, onSaved };
})();
