/**
 * 마니또 추첨 + 메일 발송 (Google Apps Script 웹 앱)
 *
 * - 추첨은 여기(구글 서버)에서만 일어나고, 결과는 브라우저로 돌려보내지 않는다.
 * - 메일은 Gmail API로 보낸 직후 "보낸편지함"에서 영구 삭제한다.
 *   → 주최자 계정으로 보내지만 주최자 메일함에 결과가 남지 않는다.
 * - 결과를 로그에 남기지 않는다.
 *
 * 설정: 프로젝트 설정 → 스크립트 속성 → ADMIN_PASSWORD 추가
 */

const MAX_PEOPLE = 50; // Gmail 일일 발송 한도 보호용

function doPost(e) {
  let res;
  try {
    res = handle_(JSON.parse(e.postData.contents));
  } catch (err) {
    res = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(req) {
  const password = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!password) throw new Error('Apps Script에 ADMIN_PASSWORD가 설정되지 않았어요.');
  if (req.password !== password) throw new Error('주최자 비밀번호가 틀렸어요.');

  const people = (req.people || []).map(p => ({ name: String(p.name || '').trim(), email: String(p.email || '').trim() }));
  const group = String(req.group || '').trim();
  const memo = String(req.memo || '').trim();

  if (people.length < 3) throw new Error('참가자는 3명 이상이어야 해요.');
  if (people.length > MAX_PEOPLE) throw new Error('참가자는 최대 ' + MAX_PEOPLE + '명까지예요.');
  const names = people.map(p => p.name);
  people.forEach(p => {
    if (!p.name) throw new Error('이름이 빈 참가자가 있어요.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) throw new Error('이메일 형식이 이상해요: ' + p.email);
  });
  if (new Set(names).size !== names.length) throw new Error('같은 이름이 있어요.');
  if (new Set(people.map(p => p.email.toLowerCase())).size !== people.length) throw new Error('같은 이메일이 있어요.');

  const banned = {};
  (req.excludes || []).forEach(pair => {
    const a = String(pair[0]), b = String(pair[1]);
    if (names.indexOf(a) < 0 || names.indexOf(b) < 0) throw new Error('제외 조건에 참가자가 아닌 이름이 있어요.');
    banned[a + '\u0000' + b] = true;
    banned[b + '\u0000' + a] = true;
  });

  const pairs = assign_(names, banned);
  if (!pairs) throw new Error('제외 조건 때문에 배정할 수 없어요. 조건을 줄여주세요.');

  // 동시에 두 번 눌러도 한 번씩 처리
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  const sentIds = [];
  try {
    const emailOf = {};
    people.forEach(p => (emailOf[p.name] = p.email));
    pairs.forEach(pair => {
      sentIds.push(send_(emailOf[pair[0]], subject_(group), body_(pair[0], pair[1], group, memo)));
    });
  } catch (err) {
    scheduleErase_(sentIds);
    throw new Error(sentIds.length + '명에게 보낸 뒤 실패했어요: ' + (err.message || err));
  } finally {
    lock.releaseLock();
  }
  scheduleErase_(sentIds);
  return { ok: true, count: sentIds.length, eraseAfterMin: ERASE_DELAY_MIN };
}

// 참가자를 하나의 원(A→B→C→…→A)으로 배정. 자기 자신은 절대 안 뽑힘.
function assign_(names, banned) {
  for (let tries = 0; tries < 20000; tries++) {
    const order = shuffle_(names.slice());
    const pairs = order.map((n, i) => [n, order[(i + 1) % order.length]]);
    if (pairs.every(p => !banned[p[0] + '\u0000' + p[1]])) return pairs;
  }
  return null;
}

function shuffle_(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function subject_(group) {
  return (group ? '[' + group + '] ' : '') + '마니또 추첨 결과가 도착했어요 🎁';
}

function body_(giver, target, group, memo) {
  return [
    '<div style="font-family:sans-serif;max-width:480px;margin:0 auto;text-align:center;padding:24px">',
    '<p>' + esc_(giver) + '님, 안녕하세요!</p>',
    group ? '<p style="color:#777">' + esc_(group) + '</p>' : '',
    '<p style="margin-top:32px">당신의 마니또는</p>',
    '<p style="font-size:32px;font-weight:800;color:#c0392b;margin:8px 0 32px">' + esc_(target) + '</p>',
    memo ? '<p style="white-space:pre-line;color:#555;border-top:1px solid #ddd;padding-top:16px">' + esc_(memo) + '</p>' : '',
    '<p style="color:#999;font-size:12px;margin-top:32px">자동 발송된 메일이에요. 주최자도 결과를 알 수 없어요. 들키지 않게 조심하세요 🤫</p>',
    '</div>',
  ].join('');
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const SENDER_NAME = '마니또'; // 받는 사람에게 보이는 보낸 사람 이름

// 한글 등 비ASCII 헤더 값 인코딩 (RFC 2047)
function encodeHeader_(s) {
  return '=?UTF-8?B?' + Utilities.base64Encode(s, Utilities.Charset.UTF_8) + '?=';
}

let cachedSender_ = null;
function senderEmail_() {
  if (!cachedSender_) cachedSender_ = Gmail.Users.getProfile('me').emailAddress;
  return cachedSender_;
}

// Gmail API로 보내고 메시지 id를 돌려준다
function send_(to, subject, html) {
  const mime = [
    'From: ' + encodeHeader_(SENDER_NAME) + ' <' + senderEmail_() + '>',
    'To: ' + to,
    'Subject: ' + encodeHeader_(subject),
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Utilities.base64Encode(html, Utilities.Charset.UTF_8),
  ].join('\r\n');
  return Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(mime) }, 'me').id;
}

// ---------- 보낸편지함 사본 삭제 ----------
// 보낸 직후에 지우면 외부 메일(네이버, 회사 메일 등)로 나가기 전에 사라져서 배달이 안 된다.
// 그래서 메시지 id만 저장해 두고, ERASE_DELAY_MIN분 뒤 트리거로 영구 삭제한다.
const ERASE_DELAY_MIN = 10;
const PENDING_KEY = 'PENDING_ERASE'; // [{ id, at }]

function scheduleErase_(ids) {
  if (!ids.length) return;
  const props = PropertiesService.getScriptProperties();
  const now = Date.now();
  const pending = JSON.parse(props.getProperty(PENDING_KEY) || '[]')
    .concat(ids.map(id => ({ id: id, at: now })));
  props.setProperty(PENDING_KEY, JSON.stringify(pending));
  ScriptApp.newTrigger('cleanup').timeBased().after(ERASE_DELAY_MIN * 60 * 1000).create();
}

// 트리거가 실행하는 함수. 편집기에서 직접 실행해도 된다.
function cleanup() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const pending = JSON.parse(props.getProperty(PENDING_KEY) || '[]');
    const due = Date.now() - ERASE_DELAY_MIN * 60 * 1000 + 30 * 1000; // 30초 여유
    const later = pending.filter(p => p.at > due);
    const left = later.slice();

    pending.filter(p => p.at <= due).forEach(p => {
      try {
        Gmail.Users.Messages.remove('me', p.id);
      } catch (err) {
        // 이미 지워졌으면(없으면) 끝, 아직 있으면 다음에 다시 시도
        try { Gmail.Users.Messages.get('me', p.id, { format: 'minimal' }); left.push(p); } catch (e) { /* 이미 없음 */ }
      }
    });
    props.setProperty(PENDING_KEY, JSON.stringify(left));

    // 실행이 끝난 cleanup 트리거 정리 후, 남은 게 있으면 다시 예약
    ScriptApp.getProjectTriggers()
      .filter(t => t.getHandlerFunction() === 'cleanup')
      .forEach(t => ScriptApp.deleteTrigger(t));
    if (left.length) ScriptApp.newTrigger('cleanup').timeBased().after(ERASE_DELAY_MIN * 60 * 1000).create();
  } finally {
    lock.releaseLock();
  }
}

// 설정 확인용: 편집기에서 이 함수를 한 번 실행하면 권한 승인 창이 뜸 (메일은 안 보냄)
function setupCheck() {
  const pw = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  Logger.log(pw ? 'ADMIN_PASSWORD 설정됨' : 'ADMIN_PASSWORD가 없어요');
  Logger.log('Gmail 계정: ' + Gmail.Users.getProfile('me').emailAddress);
}
