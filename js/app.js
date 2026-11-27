// config.js(배포 때 생성)가 있으면 window.SCRIPT_URL이 채워진다. 없어도 화면은 동작.
const SCRIPT_URL = window.SCRIPT_URL || '';

const $ = (id) => document.getElementById(id);
const MIN_PEOPLE = 3;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// ---------- 참가자 줄 ----------
function addPerson() {
  const name = el('input', { className: 'name', placeholder: '이름' });
  const email = el('input', { className: 'email', type: 'email', placeholder: '이메일' });
  const del = el('button', { type: 'button', className: 'del', title: '삭제', textContent: '✕' });
  const line = el('div', { className: 'line' }, [name, email, del]);
  name.addEventListener('input', refreshSelects);
  del.onclick = () => { line.remove(); refreshPeople(); refreshSelects(); };
  $('people').append(line);
  refreshPeople();
}

// 최소 인원보다 적게 지울 수 없게
function refreshPeople() {
  const lines = $('people').querySelectorAll('.line');
  lines.forEach(l => (l.querySelector('.del').disabled = lines.length <= MIN_PEOPLE));
}

function readPeople() {
  return [...$('people').querySelectorAll('.line')]
    .map(l => ({ name: l.querySelector('.name').value.trim(), email: l.querySelector('.email').value.trim() }))
    .filter(p => p.name || p.email);
}

// ---------- 제외 조건 줄 ----------
function addExclude() {
  const a = el('select');
  const b = el('select');
  const del = el('button', { type: 'button', className: 'del', title: '삭제', textContent: '✕' });
  const line = el('div', { className: 'line' }, [a, el('span', { className: 'sep', textContent: '↔' }), b, del]);
  del.onclick = () => { line.remove(); refreshExcludeEmpty(); };
  $('excludes').append(line);
  refreshSelects();
  refreshExcludeEmpty();
}

function refreshExcludeEmpty() {
  const has = $('excludes').querySelector('.line');
  let msg = $('excludes').querySelector('.empty');
  if (!has && !msg) $('excludes').append(el('p', { className: 'empty', textContent: '없음' }));
  if (has && msg) msg.remove();
}

// 참가자 이름이 바뀌면 선택 목록도 갱신
function refreshSelects() {
  const names = [...new Set(readPeople().map(p => p.name).filter(Boolean))];
  for (const sel of $('excludes').querySelectorAll('select')) {
    const keep = sel.value;
    sel.replaceChildren(
      el('option', { value: '', textContent: '선택' }),
      ...names.map(n => el('option', { value: n, textContent: n })),
    );
    sel.value = names.includes(keep) ? keep : '';
  }
}

function readExcludes() {
  return [...$('excludes').querySelectorAll('.line')]
    .map(l => [...l.querySelectorAll('select')].map(s => s.value))
    .filter(([a, b]) => a && b);
}

// ---------- 발송 ----------
function validate(people, excludes) {
  if (!SCRIPT_URL) return 'Apps Script 주소가 설정되지 않았어요. (GitHub 저장소 변수 APPS_SCRIPT_URL 확인)';
  if (people.length < MIN_PEOPLE) return `참가자는 ${MIN_PEOPLE}명 이상이어야 해요.`;
  const missing = people.filter(p => !p.name || !p.email);
  if (missing.length) return '이름과 이메일을 모두 입력해 주세요.';
  const badEmail = people.filter(p => !EMAIL_RE.test(p.email));
  if (badEmail.length) return '이메일 형식이 이상해요: ' + badEmail.map(p => p.email).join(', ');
  const dup = (arr) => [...new Set(arr.filter((v, i) => arr.indexOf(v) !== i))];
  const dupName = dup(people.map(p => p.name));
  if (dupName.length) return '같은 이름이 있어요: ' + dupName.join(', ');
  const dupEmail = dup(people.map(p => p.email.toLowerCase()));
  if (dupEmail.length) return '같은 이메일이 있어요: ' + dupEmail.join(', ');
  if (excludes.some(([a, b]) => a === b)) return '제외 조건에 같은 사람이 양쪽에 들어가 있어요.';
  if (!$('password').value) return '주최자 비밀번호를 입력해 주세요.';
  return null;
}

$('send').onclick = async () => {
  $('err').textContent = '';
  const people = readPeople();
  const excludes = readExcludes();
  const problem = validate(people, excludes);
  if (problem) return ($('err').textContent = problem);
  if (!confirm(`${people.length}명에게 결과 메일을 보낼게요.\n보낸 뒤에는 되돌릴 수 없어요. 이메일 주소를 한 번 더 확인하셨나요?`)) return;

  $('send').disabled = true;
  $('send').textContent = '보내는 중…';
  try {
    // Content-Type을 지정하지 않으면(text/plain) Apps Script 호출 시 CORS 사전 요청이 생기지 않음
    const res = await fetch(SCRIPT_URL, {
      method: 'POST',
      body: JSON.stringify({
        password: $('password').value,
        group: $('group').value.trim(),
        memo: $('memo').value.trim(),
        people,
        excludes,
      }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || '알 수 없는 오류');
    $('doneMsg').textContent = `${data.count}명에게 메일을 보냈어요.\n\n` +
      `⚠️ 주최자 Gmail 보낸편지함의 사본은 약 ${data.eraseAfterMin || 10}분 뒤 자동으로 영구 삭제돼요. 그 전에 보낸편지함을 열지 마세요.`;
    $('form').classList.add('hidden');
    $('done').classList.remove('hidden');
  } catch (e) {
    $('err').textContent = '발송 실패: ' + e.message;
  } finally {
    $('send').disabled = false;
    $('send').textContent = '추첨하고 메일 보내기';
  }
};

$('again').onclick = () => location.reload();
$('addPerson').onclick = addPerson;
$('addExclude').onclick = addExclude;

for (let i = 0; i < MIN_PEOPLE; i++) addPerson();
refreshExcludeEmpty();
