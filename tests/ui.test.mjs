/**
 * Test d'interface mobile : agenda « Tous », calendrier (choix du mois puis
 * du jour), cartes compactes et ciel animé.
 *
 *   npm run test:ui        (nécessite : npm install)
 *
 * Le test est ignoré si jsdom n'est pas installé.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let JSDOM;
let VirtualConsole;
try {
  ({ JSDOM, VirtualConsole } = await import("jsdom"));
} catch {
  console.log("⚠️  jsdom n'est pas installé — test d'interface ignoré (npm install).");
  process.exit(0);
}

const html = await readFile(path.join(ROOT, "index.html"), "utf8");
const data = JSON.parse(await readFile(path.join(ROOT, "data", "edt.json"), "utf8"));

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (error) => errors.push(`jsdomError: ${error.message}`));
virtualConsole.on("error", (...args) => errors.push(`console.error: ${args.join(" ")}`));
virtualConsole.on("warn", () => {});

const dom = new JSDOM(html, {
  url: "https://physiquepv.github.io/",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  virtualConsole,
  beforeParse(window) {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true, writable: true });
    Object.defineProperty(window, "innerHeight", { value: 844, configurable: true, writable: true });
    const RealDate = window.Date;
    class TestDate extends RealDate {
      constructor(...args) { super(...(args.length ? args : [2026, 9, 9, 17, 30, 0])); }
      static now() { return new RealDate(2026, 9, 9, 17, 30, 0).getTime(); }
    }
    window.Date = TestDate;
    window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    window.Element.prototype.animate = function animate() { return { finished: Promise.resolve(), cancel() {} }; };
    window.scrollTo = () => {};
    window.fetch = async (url) => {
      const target = String(url);
      if (target.includes("data/edt.json")) return { ok: true, status: 200, json: async () => data };
      if (target.includes("api.github.com")) return { ok: true, status: 200, json: async () => ({ workflow_runs: [{ updated_at: new Date().toISOString() }] }) };
      throw new Error(`réseau bloqué dans le test : ${target}`);
    };
  },
});

const { window } = dom;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await new Promise((resolve) => window.addEventListener("load", resolve));
await wait(400);

const $ = (selector) => window.document.querySelector(selector);
const $$ = (selector) => [...window.document.querySelectorAll(selector)];
const failures = [];
const check = (condition, label) => {
  console.log(`${condition ? "  ✓" : "  ✗"} ${label}`);
  if (!condition) failures.push(label);
};
const visibleDays = () => $$("#grid .day").filter((day) => !day.classList.contains("hidden"));

console.log("\n— ouverture sur téléphone —");
check($("#grid .day") !== null, "la grille affiche des journées");
check(window.document.body.dataset.view === "day", "sur téléphone, l'app ouvre un seul jour (vue « jour »)");
check(visibleDays().length === 1, `une seule colonne visible à l'ouverture (${visibleDays().length})`);

console.log("\n— en-tête : mois abrégés —");
const longTitle = $("#weekTitle .title-long")?.textContent ?? "";
const shortTitle = $("#weekTitle .title-short")?.textContent ?? "";
console.log(`      titre long : ${longTitle}`);
console.log(`      titre court : ${shortTitle}`);
check(Boolean(longTitle) && Boolean(shortTitle), "le titre existe en version longue et en version courte");
check(/Semaine \d+/.test(longTitle), "la version longue indique le numéro de semaine");
check(/(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\./.test(longTitle), "les mois sont abrégés dans le titre");
check(/^S\d+ · /.test(shortTitle), `la version téléphone est compacte (${shortTitle})`);
check($("#weekTitleBtn") !== null, "le titre est un bouton qui ouvre le calendrier");

console.log("\n— vue « Tous » sur téléphone —");
$('.tab[data-day="all"]').click();
await wait(30);
check(window.document.body.dataset.view === "all", "l'onglet « Tous » active la vue semaine");
check(visibleDays().length === 5, `les 5 jours sont affichés (${visibleDays().length})`);
check($$("#grid .day-head[data-day-head]").length === 5, "chaque en-tête de jour est actif (appui pour isoler un jour)");
check($$("#grid .card").every((card) => card.querySelector(".card-main")), "chaque carte a un contenu structuré (ligne d'agenda)");
const foot = $("#grid .day-foot")?.textContent ?? "";
check(/\d+ h( \d{2})? de cours · fin à \d{2}:\d{2}/.test(foot), `chaque journée annonce son volume horaire (${foot})`);
const firstTime = $("#grid .card-time");
check(Boolean(firstTime.querySelector(".ct-start")?.textContent) && Boolean(firstTime.querySelector(".ct-end")?.textContent), "l'heure est découpée début / fin pour la colonne mobile");
check(firstTime.querySelector(".ct-sep")?.textContent.trim() === "-", "le séparateur d'heure est conservé pour le texte");
check(/^[\d:]{5}\s+-\s+[\d:]{5}/.test((firstTime.textContent ?? "").replace(/[A-Za-zÉÈ]+$/, "").trim()) || / - /.test(firstTime.textContent), "le texte de l'heure reste lisible (« 09:40 - 11:10 »)");

const wednesday = $('#grid .day[data-day="2"] .day-head');
wednesday.click();
await wait(30);
check(window.document.body.dataset.view === "day", "un appui sur l'en-tête isole le jour");
check(visibleDays().length === 1 && visibleDays()[0].dataset.day === "2", "seul le mercredi reste affiché");
check($('.tab[data-day="2"]').classList.contains("active"), "l'onglet du jour suit la sélection");

console.log("\n— calendrier : choisir un mois précis —");
$('.tab[data-day="all"]').click();
$("#weekTitleBtn").click();
await wait(30);
check(!$("#calendarDialog").hidden, "le bouton du titre ouvre le calendrier");
check($("#calTitle").textContent === "Octobre 2026", `le mois affiché est celui de la semaine ouverte (${$("#calTitle").textContent})`);
check($$("#calMonths .cal-month").length === 12, "les 12 mois sont proposés");
check($$("#calGrid .cal-day").length === 42, "la grille couvre 6 semaines (42 jours)");
check($$("#calGrid .cal-day:not(:disabled)").length > 10, "les jours du semestre sont sélectionnables");
check($$("#calGrid .cal-day.weekend:disabled").length > 0, "les week-ends sans cours officiel ne sont pas sélectionnables");
check($$("#calGrid .cal-day .cal-dot.has").length > 0, "les journées avec cours portent un point");
check($("#calGrid .cal-day.week-selected") !== null, "la semaine ouverte est mise en évidence");
check($$("#calGrid .cal-day.selected").length === 1, "le jour de référence est cerclé dans le calendrier");
check($(".cal-month.active")?.textContent === "Oct.", "le mois courant est actif dans la barre des mois");
const summary = $("#calSummary").textContent;
check(/\d+ séances? sur \d+ jours?/.test(summary), `le mois annonce son nombre de séances (${summary})`);

console.log("\n— calendrier : sauter à un jour précis —");
$('#calGrid .cal-day[data-date="2026-10-21"]').click();
await wait(60);
check($("#calendarDialog").hidden, "le calendrier se referme après le choix");
check(/19–23 oct\./.test($("#weekTitle .title-long").textContent), `la semaine du 19 octobre est affichée (${$("#weekTitle .title-long").textContent})`);
check(visibleDays().length === 1 && visibleDays()[0].dataset.day === "2", "sur téléphone, le jour choisi (mercredi) est isolé");
check($('#grid .day[data-day="2"] .day-date time')?.dateTime === "2026-10-21", "la date ouverte est bien le 21 octobre");

console.log("\n— calendrier : navigation par mois et par année —");
$("#weekTitleBtn").click();
await wait(20);
$('#calMonths [data-month="11"]').click();
await wait(20);
check($("#calTitle").textContent === "Décembre 2026", `le mois choisi s'affiche (${$("#calTitle").textContent})`);
check($(".cal-month.active")?.textContent === "Déc.", "le mois sélectionné est actif");
const decDays = $$('#calGrid .cal-day:not(:disabled):not(.outside)').length;
check(decDays > 10, `décembre propose ses journées de cours (${decDays})`);

$("#calNextMonth").click();
$("#calNextMonth").click();
await wait(20);
check($("#calTitle").textContent === "Janvier 2027", `on atteint janvier, publié par la synchro (${$("#calTitle").textContent})`);
check($("#calNextMonth").disabled === true && $("#calNextYear").disabled === true, "la navigation s'arrête à la dernière semaine publiée");
$("#calPrevYear").click();
await wait(20);
check($("#calTitle").textContent === "Août 2026", `le recul d'un an reste borné au premier mois publié (${$("#calTitle").textContent})`);
check($("#calPrevMonth").disabled === true, "le mois le plus ancien disponible est borné");

console.log("\n— calendrier : jours d'examen en rouge —");
$("#calNextYear").click();
await wait(20);
check($("#calTitle").textContent === "Janvier 2027", `le calendrier atteint le mois des examens (${$("#calTitle").textContent})`);
const examDays = $$("#calGrid .cal-day.exam:not(.outside)").map((cell) => cell.dataset.date);
check(examDays.join(",") === "2027-01-07,2027-01-08,2027-01-14", `les trois jours d'examen sont marqués (${examDays.join(", ")})`);
check($$("#calGrid .cal-day.exam:not(:disabled)").length === 3, "les jours d'examen restent sélectionnables");
check($('#calGrid .cal-day.exam[data-date="2027-01-07"] .cal-tag')?.textContent === "EXAM", "une pastille « EXAM » accompagne la couleur");
check(/2 examens/.test($('#calGrid .cal-day.exam[data-date="2027-01-07"]').getAttribute("aria-label")), "le jour annonce ses deux examens aux lecteurs d'écran");
check(/Examen — Initiation aux bases de données \(09:30 – 12:10\)/.test($('#calGrid .cal-day.exam[data-date="2027-01-07"]').getAttribute("title")), "l'info-bulle détaille la matière et l'horaire");
check($('#calMonths [data-month="0"]').classList.contains("has-exam"), "janvier porte une pastille rouge sur la barre des mois");
check(!$('#calMonths [data-month="9"]').classList.contains("has-exam"), "octobre, sans examen, n'en porte pas");
check(/3 jours d'examen/.test($("#calSummary").textContent), `le résumé du mois annonce les jours d'examen (${$("#calSummary").textContent})`);
check(/\.cal-day\.exam\{[^}]*background:var\(--exam\)/.test(html), "les jours d'examen sont peints en rouge");
check(/--exam:#dc2626/.test(html), "le rouge des examens est déclaré une seule fois (jeton)");

console.log("\n— calendrier : retour à aujourd'hui et clavier —");
$("#calToday").click();
await wait(60);
check($("#calendarDialog").hidden, "« Aujourd'hui » referme le calendrier");
check(/5–9 oct\.|12–16 oct\./.test($("#weekTitle .title-long").textContent), `la semaine du jour est ouverte (${$("#weekTitle .title-long").textContent})`);

$("#weekTitleBtn").click();
await wait(20);
const focused = window.document.activeElement;
check(focused?.classList.contains("cal-day"), "l'ouverture place le focus sur un jour du calendrier");
window.document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await wait(20);
check($("#calendarDialog").hidden, "Échap referme le calendrier");

console.log("\n— en-tête accessible —");
check($("#weekTitleBtn").getAttribute("aria-haspopup") === "dialog", "le bouton du titre annonce un dialogue");
check($("#weekTitleBtn").getAttribute("aria-controls") === "calendarDialog", "le bouton du titre pointe vers le calendrier");
check($("#calTitle").getAttribute("id") === "calTitle" && $(".cal-panel").getAttribute("role") === "dialog", "le panneau est un dialogue accessible");

console.log("\n— bouton « Examens » : les dates précises —");
check($("#examsBtn") !== null, "la barre d'outils propose un bouton « Examens »");
check($("#examsBtn").textContent.includes("Examens"), "le bouton est libellé « Examens »");
check($("#examsCount").textContent === "5" && !$("#examsCount").hidden && !$("#examsBtn").classList.contains("empty"), "le bouton annonce les 5 examens à venir");
$("#examsBtn").click();
await wait(30);
check(!$("#examsDialog").hidden, "le bouton ouvre la liste des examens");
const examItems = $$("#examsList .exam-item");
check(examItems.length === 5, `les 5 épreuves sont listées (${examItems.length})`);
check(examItems.map((item) => item.dataset.date).join(",") === "2027-01-07,2027-01-07,2027-01-08,2027-01-08,2027-01-14", "les épreuves sont triées par date");
check(/Initiation aux bases de données/.test(examItems[0].textContent), "la matière réelle est affichée (pas le module générique)");
check(/09:30 – 12:10/.test(examItems[0].textContent) && /AMPHI BERTIN/.test(examItems[0].textContent), "l'horaire et la salle sont affichés");
check(examItems[0].querySelector(".exam-when")?.textContent === "Dans 90 jours", "le compte à rebours est affiché");
check(!$("#examsNext").hidden && /Jeudi 7 Janvier 2027/.test($("#examsNext").textContent), "le prochain examen est mis en avant");
check(/5 examens à venir sur 3 jours/.test($("#examsSummary").textContent), `le résumé annonce le nombre d'examens (${$("#examsSummary").textContent})`);
check(window.document.activeElement === examItems[0], "le focus est placé sur le premier examen");
$("#examsClose").click();
await wait(20);
check($("#examsDialog").hidden, "la croix referme la liste");
check(window.document.activeElement === $("#examsBtn"), "le focus revient au bouton « Examens »");
$("#examsBtn").click();
await wait(20);
$('#examsList .exam-item[data-date="2027-01-08"]').click();
await wait(60);
check($("#examsDialog").hidden, "le choix d'un examen referme la liste");
check(visibleDays().length === 1 && visibleDays()[0].dataset.day === "4", "sur téléphone, le jour de l'examen (vendredi) est isolé");
check($('#grid .day[data-day="4"] .day-date time')?.dateTime === "2027-01-08", "la date ouverte est bien le 8 janvier 2027");
check(/Examen Session 1/.test($('#grid .day[data-day="4"]').textContent), "les cartes de l'examen sont affichées");
$("#examsBtn").click();
await wait(20);
window.document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await wait(20);
check($("#examsDialog").hidden, "Échap referme la liste des examens");
$("#examsBtn").click();
await wait(20);
$("#examsCalendar").click();
await wait(30);
check($("#examsDialog").hidden && !$("#calendarDialog").hidden && $("#calTitle").textContent === "Janvier 2027", `« Dans le calendrier » ouvre le mois du prochain examen (${$("#calTitle").textContent})`);
$("#calToday").click();
await wait(60);
check($("#calendarDialog").hidden, "le retour à aujourd'hui referme le calendrier");

console.log("\n— cartes annulées sur téléphone —");
const cancelled = $("#grid .card.cancelled");
check(cancelled === null || cancelled.querySelector(".card-flag") !== null, "une carte annulée affiche son étiquette dédiée sur téléphone");

console.log("\n— ciel de nuit : étoiles filantes —");
check($("#sky") !== null && $("#skyMeteors") !== null, "la couche « ciel » existe");
check(/@keyframes meteor-fly/.test(html) && /\.meteor\{/.test(html), "les étoiles filantes sont animées en CSS");
check(/prefers-reduced-motion:reduce\)\{\s*\n?\s*\.meteor/.test(html), "les animations sont coupées si l'utilisateur préfère réduire les mouvements");
window.document.documentElement.dataset.theme = "dark";
window.startSky();
window.spawnMeteor("star");
await wait(10);
const meteor = $("#skyMeteors .meteor");
check(meteor !== null, "une étoile filante est créée en mode sombre");
const meteorStyle = meteor?.getAttribute("style") ?? "";
check(/--angle:\s*[\d.]+deg/.test(meteorStyle) && /--dur:\s*[\d.]+s/.test(meteorStyle) && /--travel:\s*[\d.]+vw/.test(meteorStyle), "sa trajectoire et sa durée varient à chaque passage");
window.stopSky();
check($$("#skyMeteors .meteor").length === 0, "passer en thème clair (ou masquer l'onglet) nettoie le ciel");
window.document.documentElement.dataset.theme = "light";

console.log("\n— ciel bleu et soleil (thème clair) —");
check($("#sky .sky-sun") !== null, "un soleil dégradé occupe le fond");
check($$("#sky .sky-cloud").length >= 2, "des nuages doux accompagnent le ciel");
check(/linear-gradient\(178deg,#cfe5fd 0%,#e3f0fe 38%/.test(html), "le fond est un dégradé de ciel bleu");
check(/@keyframes sun-breathe/.test(html) && /@keyframes cloud-drift/.test(html), "le soleil et les nuages sont animés en douceur");
check(/\[data-theme="dark"\] \.sky-sun,\[data-theme="dark"\] \.sky-cloud\{display:none\}/.test(html), "le soleil disparaît en mode sombre");
check(/\.sky-sun,\.sky-cloud\{animation:none!important\}/.test(html) || /\.sky-constellation,\.sky-sun,\.sky-cloud\{animation:none!important\}/.test(html), "les animations du ciel suivent « réduire les mouvements »");

console.log("\n— verre dépoli en mode sombre —");
check(/\[data-theme="dark"\] \.card\.maths\{background:color-mix\(in srgb,var\(--maths-bg\) 74%,transparent\)\}/.test(html), "les cartes de matière laissent voir le ciel (transparence légère)");
check(/\[data-theme="dark"\] \.day\{background:color-mix\(in srgb,var\(--surface\) 46%,transparent\)\}/.test(html), "les colonnes sont translucides en mode sombre");
check(/\[data-theme="dark"\] \.bar\{background:color-mix\(in srgb,var\(--surface\) 62%,transparent\)\}/.test(html), "la barre d'outils est translucide en mode sombre");

console.log("\n— mise en page mobile —");
check(/body\[data-view="all"\] \.day-head\{cursor:pointer\}/.test(html), "les en-têtes sont cliquables en vue « Tous »");
check(/\.day-head\{\s*\n\s*position:sticky/.test(html), "les en-têtes de jour restent visibles pendant le défilement");
check(/\.ct-sep\{display:none\}/.test(html), "sur téléphone, l'heure s'affiche sur deux lignes");
check(/\.grid\{[\s\S]{0,200}display:flex;[\s\S]{0,80}flex-direction:column;/.test(html), "la grille mobile empile les jours en colonne");

console.log("\n— pauses de l’agenda mobile —");
function breaksFor(times) {
  // Isoler le calcul des pauses du contenu des cartes.
  return window.eval(`(() => {
    const original = cardHTML;
    try {
      cardHTML = () => '<article class="card"></article>';
      const courses = ${JSON.stringify(times)}.map(([startMin, endMin]) => ({ startMin, endMin }));
      const box = document.createElement('div');
      box.innerHTML = agendaCardsHTML({ courses }, new Map());
      return [...box.querySelectorAll('.agenda-break')].map(el => ({ text: el.textContent, height: el.style.getPropertyValue('--break-height') }));
    } finally { cardHTML = original; }
  })()`);
}
check(breaksFor([[480, 540], [1020, 1080]])[0]?.text === "Pause · 8 h", "un cours à 8h puis à 17h laisse une pause explicite de 8h");
check(breaksFor([[840, 960]])[0]?.text === "Début des cours à 14:00", "un premier cours l’après-midi est précédé d’un espace explicite");
check(breaksFor([[480, 540], [540, 600]]).length === 0, "aucune fausse pause entre deux cours consécutifs");
check(breaksFor([[480, 720], [540, 600], [660, 780]]).length === 0, "les chevauchements ne créent pas de fausse pause");
check(breaksFor([[480, 540], [555, 600]])[0]?.text === "Pause · 15 min", "les petites pauses sont également visibles");
check(breaksFor([[480, 540], [1020, 1080]])[0]?.height === "56px", "les longues pauses gardent un espacement compact");
check(breaksFor([]).length === 0, "un jour vide ne reçoit pas de séparateur");
check(/\.agenda-break\{display:none\}/.test(html), "les séparateurs sont masqués par défaut sur ordinateur");

console.log("\n— samedi de cours sur téléphone —");
const satMonday = window.eval("displayedWeekKey()");
const satISO = window.eval(`addDaysISO("${satMonday}", 5)`);
const saturdayEvent = {
  id: "cm-samedi-mobile",
  start: `${satISO}T09:40:00`,
  end: `${satISO}T11:10:00`,
  description: "CM\r\n\r\n<br />\r\n\r\nAMPHI G - FERMAT\r\n\r\n<br />\r\n\r\nLSMA302-Analyse et Algèbre linéaire 2 [LSMA302]\r\n\r\n<br />\r\n\r\nL2 MIASHS S3 [S3MIASHS]",
  eventCategory: "CM",
  backgroundColor: "#00FFFF",
  modules: ["LSMA302"],
};
window.eval(`(() => {
  state.weeks[${JSON.stringify(satMonday)}].events.push(${JSON.stringify(saturdayEvent)});
  state_view.recurring = findRecurringCancellations(state.weeks);
  refreshDisplayedWeek();
})()`);
await wait(30);
check($('.tab[data-day="5"]').hidden === false, "l'onglet Sam apparaît quand un cours du samedi est publié");
$('.tab[data-day="5"]').click();
await wait(30);
check(visibleDays().length === 1 && visibleDays()[0].dataset.day === "5", "l'onglet Sam isole le samedi");
check(/Analyse et Algèbre linéaire 2/.test(visibleDays()[0].textContent), "le cours du samedi est visible sur téléphone");
$("#weekTitleBtn").click();
await wait(30);
const satCell = $(`#calGrid .cal-day[data-date="${satISO}"]`);
check(satCell !== null && !satCell.disabled, "le calendrier rend le samedi de cours sélectionnable");
check(satCell.querySelector(".cal-dot")?.classList.contains("has"), "le calendrier signale le cours du samedi par un point");
satCell.click();
await wait(60);
check($("#calendarDialog").hidden === true, "le choix du samedi referme le calendrier");
check(visibleDays().length === 1 && visibleDays()[0].dataset.day === "5", "le calendrier ouvre le samedi isolé");
window.eval(`showDay("${satISO}")`);
$("#nextDay").click();
await wait(30);
check(/Dimanche/.test($("#dayNavLabel").textContent), "samedi de cours → dimanche avec le bouton ›");
check($("#grid .day.weekend-day") !== null, "le dimanche sans cours reste un panneau isolé");
$("#prevDay").click();
await wait(30);
check(/Samedi/.test($("#dayNavLabel").textContent) && $("#grid .day.weekend-day") === null, "dimanche → samedi de cours retrouve la colonne officielle");

console.log("\n— erreurs JavaScript —");
check(errors.length === 0, `aucune erreur console (${errors.length})`);
if (errors.length) errors.forEach((error) => console.log(`      ${error}`));

if (failures.length) {
  console.log(`\n❌ ${failures.length} échec(s)`);
  failures.forEach((failure) => console.log(`   - ${failure}`));
  process.exitCode = 1;
} else {
  console.log("\n✅ tout est vert");
}
