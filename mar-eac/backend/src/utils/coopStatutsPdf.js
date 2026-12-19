// Statuts of a cooperative, following the ODCO model (law 112.12), filled with
// the data collected by the founding wizard. Arabic, RTL, pdfkit + Amiri.
const PDFDocument = require('pdfkit');
const path = require('path');
const arabicReshaper = require('arabic-reshaper');

const FONT = path.join(__dirname, '../assets/fonts/Amiri-Regular.ttf');
const BOLD = path.join(__dirname, '../assets/fonts/Amiri-Bold.ttf');
const W = 595, M = 50, CW = W - 2 * M;
const BLANK = '..............';

// Only Arabic words are reshaped: the reshaper turns '.' into an Arabic comma in numbers like 112.12
const shape = (t) => (/[\u0600-\u06FF]/.test(String(t ?? '')) ? arabicReshaper.convertArabic(String(t)) : String(t ?? ''));
const val = (v) => (v === undefined || v === null || v === '' ? BLANK : String(v));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : BLANK);
const list = (arr) => (Array.isArray(arr) && arr.filter(Boolean).length ? arr.filter(Boolean) : [BLANK]);

const MIR = { '(': ')', ')': '(', '[': ']', ']': '[' };
// Draw one logical word with its right edge at xRight; returns its width.
// Brackets are drawn as separate mirrored glyphs on the correct side (RTL).
function drawWord(doc, word, xRight, y) {
  const m = /^([([]*)(.*?)([)\]]*)$/.exec(word);
  const lead = m[1].split('').map((c) => MIR[c]).join('');
  const trail = m[3].split('').map((c) => MIR[c]).join('');
  const core = shape(m[2]);
  let x = xRight;
  for (const piece of [lead, core, trail]) {
    if (!piece) continue;
    const w = doc.widthOfString(piece);
    x -= w;
    doc.text(piece, x, y, { lineBreak: false });
  }
  return xRight - x;
}
const isArabic = (w) => /[\u0600-\u06FF]/.test(w);
// Group consecutive non-Arabic words (French names, numbers) into one run, so that
// "Coopérative Al Amal" keeps its left-to-right order inside the RTL line.
// Only Latin words are grouped; numbers stay separate so dates like "1436 (21" keep RTL order.
const isLatin = (w) => !isArabic(w) && /[A-Za-zÀ-ÿ]/.test(w);
const toRuns = (words) => words.reduce((runs, w) => {
  const last = runs[runs.length - 1];
  const isNum = (x) => /^[\d.,/-]+$/.test(x);
  // Latin words join each other, and plain numbers join a Latin run ("Douar Tighmi 12", "12 Rue Atlas")
  if (last && ((isLatin(w) && (isLatin(last) || isNum(last.split(' ').pop()))) || (isNum(w) && isLatin(last)))) runs[runs.length - 1] = `${last} ${w}`;
  else runs.push(w);
  return runs;
}, []);
const wordWidth = (doc, w) => doc.widthOfString(shape(w));
// Draws a line of words from xRight leftwards; returns nothing.
function drawLine(doc, words, xRight, y, space) {
  let x = xRight;
  for (const run of toRuns(words)) x -= drawWord(doc, run, x, y) + space;
}
const lineWidth = (doc, words, space) => {
  const runs = toRuns(words);
  return runs.reduce((a, r) => a + wordWidth(doc, r), 0) + space * (runs.length - 1);
};

// Right-aligned paragraph, laid out word by word from the right edge.
function para(doc, text, { font = FONT, size = 12, gap = 4, indent = 0, align = 'right' } = {}) {
  doc.font(font).fontSize(size);
  const words = String(text).split(/\s+/).filter(Boolean);
  const space = doc.widthOfString(' ') * 1.2;
  const width = CW - indent;
  const lines = [];
  let cur = [];
  for (const w of words) {
    if (cur.length && lineWidth(doc, [...cur, w], space) > width) { lines.push([cur, lineWidth(doc, cur, space)]); cur = [w]; }
    else cur.push(w);
  }
  if (cur.length) lines.push([cur, lineWidth(doc, cur, space)]);
  const lh = doc.currentLineHeight(true) + 2;
  for (const [l, lw] of lines) {
    if (doc.y > 780) doc.addPage();
    const y = doc.y;
    const x = align === 'center' ? M + (CW + lw) / 2 : W - M - indent;
    drawLine(doc, l, x, y, space);
    doc.y = y + lh;
  }
  doc.x = M;
  doc.moveDown(gap / 10);
}
const center = (doc, text, size = 13, font = BOLD) => para(doc, text, { font, size, gap: 1, align: 'center' });
const article = (doc, n) => { doc.moveDown(0.4); center(doc, n === 1 ? 'المادة الأولى' : `المادة ${n}`, 12); };
const chapter = (doc, num, title) => { doc.moveDown(0.8); center(doc, `الباب ${num}`, 13); center(doc, title, 12); };
const bullets = (doc, arr) => list(arr).forEach((x) => para(doc, `- ${x}`, { indent: 10 }));

// Simple RTL table: columns right to left.
function table(doc, headers, rows, widths) {
  const rowH = 22;
  const draw = (cells, bold) => {
    if (doc.y > 760) doc.addPage();
    let x = W - M;
    const y = doc.y;
    cells.forEach((c, i) => {
      x -= widths[i];
      doc.rect(x, y, widths[i], rowH).stroke('#333');
      doc.font(bold ? BOLD : FONT).fontSize(10);
      const ws = String(c || '-').split(/\s+/).filter(Boolean);
      const sp = doc.widthOfString(' ') * 1.2;
      drawLine(doc, ws, x + (widths[i] + lineWidth(doc, ws, sp)) / 2, y + 5, sp);
    });
    doc.y = y + rowH;
  };
  draw(headers, true);
  rows.forEach((r) => draw(r, false));
  doc.x = M;
  doc.moveDown(0.5);
}

const BOARD_LABELS = [
  ['PRESIDENT', 'رئيس(ة) مجلس الإدارة'], ['VICE_PRESIDENT', 'نائب(ة) رئيس مجلس الإدارة'],
  ['SECRETARY', 'كاتب(ة) مجلس الإدارة'], ['VICE_SECRETARY', 'نائب(ة) كاتب مجلس الإدارة'],
  ['TREASURER', 'أمين(ة) مال مجلس الإدارة'], ['VICE_TREASURER', 'نائب(ة) أمين مال مجلس الإدارة'],
  ['ADMINISTRATOR', 'المتصرف(ة)'], ['VICE_ADMINISTRATOR', 'نائب(ة) المتصرف'], ['BOARD_MEMBER', 'عضو(ة) مجلس الإدارة'],
  ['ADVISOR', 'مساعد(ة)'],
];

/** st: wizard statuts data; founders: members [{name, address, cin}]; board: members with roles */
function generateStatuts(res, org, st = {}, founders = [], board = []) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 50, left: M, right: M } });
  doc.pipe(res);
  const name = org.nameAr || org.name;
  const capital = Number(st.capital) || 1000;
  const partValue = Number(st.partValue) || 100;

  center(doc, `النظام الأساسي لتعاونية "${name}"`, 18);

  chapter(doc, 'الأول', 'التأسيس – التسمية');
  article(doc, 1);
  para(doc, `طبقا للقانون رقم 112.12 المتعلق بالتعاونيات الصادر بتنفيذه الظهير الشريف رقم 1.14.189 الصادر في 27 من محرم 1436 (21 نوفمبر 2014) تأسست ب ${val(st.foundingCity)} بتاريخ ${fmtDate(st.foundingDate)} التعاونية والتي تحمل تسمية ${name} (بالفرنسية ${val(st.nameFr || org.name)}) بين المكتتبين بالحصص المحدثة بعده والذين سيكتتبون فيما بعد:`);
  para(doc, 'الأشخاص الذاتيون:', { font: BOLD });
  table(doc, ['الاسم الشخصي والعائلي', 'العنوان', 'رقم وثيقة التعريف', 'نوعها'],
    (founders.length ? founders : Array(5).fill({})).map((f) => [f.name, f.address, f.cin, f.cin ? 'ب.ت.و' : '']),
    [150, 175, 100, 70]);

  chapter(doc, 'الثاني', 'المقر – المدة – الغرض');
  article(doc, 2); para(doc, `يوجد المقر الرسمي للتعاونية ب ${val(st.seat || org.addressAr || org.address)}`);
  article(doc, 3); para(doc, 'حددت مدة التعاونية في: 99 سنة.');
  article(doc, 4); para(doc, 'حددت التعاونية غرضها في:'); bullets(doc, st.purposes);

  chapter(doc, 'الثالث', 'الرأس المال – الحصص');
  article(doc, 5);
  para(doc, `يبلغ رأس مال التعاونية المكتتب به ${capital} درهم، ويتكون من ${Math.floor(capital / partValue)} حصة بقيمة ${partValue} درهم عن كل حصة، وقد سلم منه مبلغ ${val(st.paidAmount)} درهم.`);
  para(doc, 'يدفع الباقي طبقا للمادة 26 من القانون رقم 112.12.');
  para(doc, `يحدد العدد الأدنى من الحصص بالنسبة لكل متعاون في ${val(st.minParts)} حصة.`);
  article(doc, 6);
  para(doc, 'تخضع كيفيات تحرير وتفويت الحصص لأحكام المواد 26 و 27 و 28 من القانون رقم 112.12.');
  para(doc, 'يجب على العضو في حالة ما إذا تنازل لغيره عن ملكية المؤسسة التي كانت محل الالتزامات المتعلقة بنشاطه تجاه التعاونية أو عن حق الانتفاع بها، بنقل حصصه في التعاونية إلى المتنازل له الذي يحل محل سلفه في جميع حقوقه والتزاماته تجاهها بالنسبة للمدة التالية لعقد التنازل، إن تم قبوله في التعاونية مع مراعاة أحكام المادة 28 من القانون رقم 112.12 السالف الذكر.');
  article(doc, 7);
  para(doc, 'يحدد الحد الأقصى من الحصص الذي يمكن أن يملكها الأشخاص الاعتباريون المتعاونون في 35 بالمائة من مجموع الحصص التي يتكون منها مبلغ رأس مال التعاونية مع مراعاة أحكام المادة 26 من القانون رقم 112.12.');
  article(doc, 8);
  para(doc, `يمكن الزيادة في رأس المال إلى مبلغ ${val(st.maxCapital)} درهما، ولا يجوز تخفيضه إلى ما دون ثلاث أرباع 3/4 أعلى مبلغ وصل إليه منذ تأسيس التعاونية، أو ما يعادل على الأقل القيمة الإجمالية للبنايات المزمع إنجازها.`);
  article(doc, 9);
  para(doc, 'يجوز مكافأة رأس المال المملوك من طرف الأعضاء المتعاونين بنسبة فائدة محددة بقرار من الجمعية العامة للتعاونية، تبت الجمعية العامة العادية في اقتراح مجلس الإدارة أو المسير أو المسيرين المتعلق بتخصيص مكافأة لرأس المال وفق ما تنص عليه المادة 31 من القانون بواسطة اقتطاعات من الفائض السنوي.');

  chapter(doc, 'الرابع', 'القبول – الانسحاب – الإقالة');
  article(doc, 10);
  para(doc, 'لا يجوز أن ينخرط في التعاونية إلا الأشخاص الذاتيون والأشخاص الاعتباريون الذين تتوفر فيهم الشروط التالية:');
  bullets(doc, st.admission);
  article(doc, 11);
  para(doc, 'يقرر مجلس الإدارة أو أحد المسيرين قبول الأعضاء على أن توافق على ذلك الجمعية العامة في أقرب اجتماع لها بالأغلبية المطلوبة في الجمعيات العامة العادية.');
  para(doc, 'ويتم قبولهم أو انسحابهم أو فصلهم طبقا لمقتضيات الباب الثالث الفرعين الأول والثاني من القانون رقم 112.12.');

  chapter(doc, 'الخامس', 'الالتزامات – المسؤولية – التعهدات');
  article(doc, 12);
  para(doc, 'يلتزم العضو بتسخير كل جهوده للمشاركة في نشاط التعاونية وتحقيق غرضها، ويحق له أن يستفيد من خدماتها فيما يلي:');
  bullets(doc, st.services);
  article(doc, 13);
  para(doc, `تحدد مسؤولية كل عضو عن تعهدات التعاونية في ${val(st.liability)} أمثال مبلغ الحصص التي اكتتب بها، طبقا لمقتضيات المادة 32 من القانون رقم 112.12.`);
  article(doc, 14);
  para(doc, 'يتعهد كل عضو اتجاه التعاونية بما يلي:'); bullets(doc, st.commitments);
  para(doc, 'ويترتب عن إخلال المتعاون لهذه التعهدات الجزاءات التالية:'); bullets(doc, st.sanctions);

  chapter(doc, 'السادس', 'التنظيم والتسيير');
  article(doc, 15);
  para(doc, 'تنعقد الجمعية العامة وفق الشروط الواردة في المواد 35 و36 و40 و43 من القانون رقم 112.12 وتقرر في جميع القضايا التي تهم التعاونية، وتجتمع في صورة جمعية عامة عادية كلما دعت الضرورة إلى ذلك، ووجوبا مرة واحدة على الأقل خلال الستة أشهر الموالية لاختتام السنة المالية للنظر في جدول الأعمال المنصوص عليه في المادة 41 من القانون رقم 112.12.');
  para(doc, 'وتنعقد في صورة جمعية عامة غير عادية للبت في الحالات المنصوص عليها في المادة 42 من القانون رقم 112.12.');
  article(doc, 16);
  para(doc, `يتألف مجلس إدارة التعاونية من ${val(st.boardSize)} أعضاء قصد إدارتها والسهر على حسن سيرها، ويتم انتخابهم وعزلهم من طرف الجمعية العامة.`);
  para(doc, 'يجتمع مجلس الإدارة مرة كل (6) أشهر على الأقل وكلما دعت الضرورة إلى ذلك، وتكون اجتماعاته صحيحة بحضور نصف أعضائه على الأقل.');
  para(doc, 'تخضع شروط الدعوة والنصاب واتخاذ القرارات داخل اجتماعات مجلس الإدارة لأحكام المادتين 57 و58 من القانون رقم 112.12.');
  BOARD_LABELS.forEach(([role, label]) => {
    const m = board.find((b) => b.role === role);
    if (m || ['PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'TREASURER'].includes(role)) {
      para(doc, `الاسم الشخصي والعائلي: ${val(m?.name)} الحامل(ة) لبطاقة التعريف الوطنية رقم ${val(m?.cin)} ${label}`);
    }
  });
  para(doc, 'يفوض لرئيس(ة) مجلس الإدارة وأمين(ة) المال تسيير الحساب البنكي للتعاونية معا.');
  article(doc, 17);
  para(doc, 'لكل عضو ذاتي في الجمعيات العامة صوت واحد ويمكن لعضو أن ينيب عنه عضوا آخر كتابة، في حالة تعذر حضوره، بواسطة وكالة مكتوبة ومصادق عليها من طرف السلطات المحلية تضاف إلى ورقة الحضور.');
  para(doc, 'ويمثل الأشخاص الاعتباريين الأعضاء في التعاونية ممثلهم الشرعي أو أي شخص ذاتي آخر يوكل إليه ذلك كتابة.');
  para(doc, 'يمكن للعضو أن ينيب عنه شخصا آخر يتعين أن يكون عضوا في التعاونية في الحالات التالية:'); bullets(doc, st.proxyCases);
  article(doc, 18);
  para(doc, 'كل عضو في مجلس الإدارة لم يحضر ثلاثة اجتماعات متوالية لمجلس الإدارة بدون عذر مقبول يعتبر مستقيلا من مجلس إدارة التعاونية.');

  chapter(doc, 'السابع', 'السنة المالية – المراقبة – الفائض السنوي');
  article(doc, 19);
  para(doc, 'تبتدئ السنة المالية في فاتح يناير (1) من كل سنة وتنتهي في واحد وثلاثين دجنبر (31) من نفس السنة مع مراعاة أحكام المادة 68 من القانون رقم 112.12.');
  article(doc, 20);
  para(doc, 'توزع عند انتهاء السنة المحاسبية، الفوائض الصافية طبقا لما تنص عليه المادة 69 من القانون رقم 112.12 ويخصص منه في آخر كل سنة مالية:');
  bullets(doc, ['10% لتكوين احتياطي قانوني إلى أن يعادل مبلغ رأس مال التعاونية؛',
    'يوزع كلا أو بعضا على المتعاونين بحسب العمليات التي أجروها مع التعاونية أو العمل الذي قدموه لها خلال السنة المحاسبية المنصرمة؛',
    'يرصد كلا أو بعضا لاحتياطي خاص؛', 'يرصد لأي غرض له علاقة بهدف التعاونية؛', 'يرحل من جديد.']);

  chapter(doc, 'الثامن', 'التحويل – الاندماج – الانفصال – الحل – التصفية');
  article(doc, 21);
  para(doc, 'يمكن أن تتحول التعاونية إلى شركة، كيفما كان شكلها القانوني، بقرار من الجمعية العامة غير العادية. تتم عملية التحويل وفق الشروط والشكليات المنصوص عليها بالمادة 80 من القانون رقم 112.12.');
  article(doc, 22);
  para(doc, 'يمكن للتعاونية أن تندمج في تعاونيات أخرى لها نفس الغرض بقرار من الجمعية العامة غير العادية، ويترتب عن كل عملية الانفصال تقديم كل أو جزء من الذمة المالية للتعاونية كحصة لتعاونيات جديدة أو قائمة. تخضع عمليات الاندماج والانفصال لأحكام المادة 81 من القانون رقم 112.12.');
  article(doc, 23);
  para(doc, 'في حالة تصفية التعاونية يؤول رصيد التصفية إلى مكتب تنمية التعاون مع مراعاة أحكام المادة 84 من القانون رقم 112.12.');

  chapter(doc, 'التاسع', 'تسوية المنازعات');
  article(doc, 24);
  para(doc, 'في حالة نشوء نزاع في حظيرة التعاونية يجوز عرض الأمر على المحكمة المختصة عند فشل تسويته أمام الاتحاد المختص أو أمام الجامعة الوطنية للتعاونيات إن لم يكن هناك اتحاد طبقا لأحكام المادة 79 من القانون رقم 112.12. ويكون موطن التعاونية هو مقرها.');

  chapter(doc, 'العاشر', 'مقتضيات عامة');
  article(doc, 25);
  para(doc, 'تخضع التعاونية لمراقبة الإدارة المنصوص عليها في المادة 78 من القانون رقم 112.12. يتعرض للعقوبات المنصوص عليها في المادة 99 من القانون رقم 112.12 كل من عرقل إجراء البحث المنصوص عليه في المادة 78 من القانون السالف الذكر.');

  doc.moveDown(1);
  center(doc, 'توقيع الأعضاء المؤسسين', 13);
  doc.moveDown(0.5);
  table(doc, ['الاسم الشخصي والعائلي', 'التوقيع'],
    (founders.length ? founders : Array(8).fill({})).map((f) => [f.name, '']), [250, 245]);

  doc.end();
}

module.exports = { generateStatuts };
