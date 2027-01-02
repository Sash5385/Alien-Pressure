// E2E-перевірка основного керування в реальному браузері: `npm run test:e2e` (потрібні playwright і запущений dev/preview-сервер).
// Використання: BASE=http://localhost:5173/ node tests/e2e.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let failed = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  for (const [name, w, h] of [['телефон', 390, 844], ['ПК', 1200, 800]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(BASE);
    await p.evaluate(() => { localStorage.setItem('alien-pressure:gfx', 'low'); localStorage.setItem('ap_tut_done', '1'); localStorage.removeItem('ap_autoreact'); });
    await p.reload(); await p.waitForTimeout(1200);
    await p.getByText('ЗВИЧАЙНА').first().click(); await p.waitForTimeout(2000);
    await p.getByText(/До місії/).first().click(); await p.waitForTimeout(6000);
    await p.getByText('До бою').click(); await p.waitForTimeout(800);
    // брифінг закрито, центр верху вільний від панелей
    const topCenter = await p.evaluate(() => { const els = document.elementsFromPoint(innerWidth / 2, 20).filter(e => { const r = e.getBoundingClientRect(); return e.tagName !== 'CANVAS' && e.tagName !== 'HTML' && e.tagName !== 'BODY' && r.width < innerWidth * 0.8; }); return els.map(e => e.tagName + ':' + (e.textContent || '').slice(0, 30)); });
    ok(topCenter.length === 0, `${name}: верх по центру вільний ${JSON.stringify(topCenter)}`);
    // вибір бійця → кнопки дій видно
    await p.locator('button[data-card]').or(p.locator('button', { hasText: /\d+\/\d+/ })).first().click(); await p.waitForTimeout(500);
    // коло дій не вискакує одразу — лише подвійним тапом
    ok(await p.locator('[data-testid=radial] button').count() === 0, `${name}: коло дій не відкривається при виборі`);
    await p.locator('button[data-card]').or(p.locator('button', { hasText: /\d+\/\d+/ })).first().dblclick(); await p.waitForTimeout(500); // подвійний тап — коло відкрито (одинарний по вибраному знімає вибір)
    const fire = p.locator('button[data-dk="fire"]');
    ok(await fire.count() === 1, `${name}: кнопка ВОГОНЬ є`);
    const ACT = '[data-testid=radial] button:not([title^="стійк"]), button:has-text("Засідка"), button:has-text("Граната"), button:has-text("Огляд")';
    const nBtn = await p.locator(ACT).count();
    // пауза: кнопки дій лишаються
    await p.locator('button[title^="Пауза"]').click(); await p.waitForTimeout(500);
    const nPaused = await p.locator(ACT).count();
    ok(nPaused >= nBtn && nPaused >= 1, `${name}: на паузі кнопки дій не зникли (${nBtn} → ${nPaused})`);
    // ВОГОНЬ без вибраної цілі: або активна (авто-ціль), або підпис «нема цілі»
    const lab = (await fire.innerText()).replace(/\s+/g, ' ');
    const dis = await fire.isDisabled();
    ok(!dis || /нема цілі/.test(lab), `${name}: ВОГОНЬ ${dis ? 'вимкнено лише коли нема цілі' : 'активний'} («${lab}»)`);
    // інтерфейс на карті: коло дій біля вибраного бійця (на паузі кнопки лишаються)
    if (name === 'телефон') { // телефон: панель дій унизу з підписами замість кола
      const bar = p.locator('[data-testid=actbar] button');
      ok(await bar.count() >= 4, `${name}: панель дій унизу (${await bar.count()} кнопок)`);
      await p.locator('button[title="Інші дії бійця"]').click(); await p.waitForTimeout(300);
      ok(await p.locator('[data-testid=actmore] button').count() >= 1, `${name}: «Ще» відкриває решту дій`);
      await p.locator('button[title="Інші дії бійця"]').click(); await p.waitForTimeout(200);
    } else ok(await p.locator('[data-testid=radial] button').count() >= 1, `${name}: на карті є коло дій навколо бійця`);
    // повзунки гучності
    await p.locator('button[title="Налаштування"]').click(); await p.waitForTimeout(300);
    ok(await p.locator('input[type=range]').count() === 2, `${name}: два повзунки гучності`);
    await p.close();
  }
  ok(errs.length === 0, `без помилок JS ${errs.join('; ').slice(0, 200)}`);
  await b.close();
  console.log(failed ? `\nПровалено: ${failed}` : '\nУсе гаразд');
  process.exit(failed ? 1 : 0);
})();
