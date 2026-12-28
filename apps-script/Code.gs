// 민턴보드 데이터를 구글시트에 저장·공유하는 Apps Script 웹앱
// 비밀번호: 비워 두면('') 비밀번호 없이 씁니다 — 게임판 주소를 아는 사람은 누구나 판을 보고 고칠 수 있습니다.
// 비밀번호를 걸려면 따옴표 안에 운영진끼리 정한 값을 넣고 다시 배포하세요(기기마다 「설정」에 한 번 넣어야 연결됩니다).
const PASSWORD = '';

function doPost(e) {
  const q = JSON.parse(e.postData.contents || '{}');
  if (PASSWORD && q.pw !== PASSWORD) return out({ ok: false, err: 'pw' });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = dataSheet();
    const ver = Number(sh.getRange('A1').getValue()) || 0;
    const read = () => ({
      ok: true, ver,
      m: JSON.parse(sh.getRange('A2').getValue() || '[]'),
      s: JSON.parse(sh.getRange('A3').getValue() || 'null')
    });
    if (q.op === 'get') {
      if (q.ver === ver) return out({ ok: true, same: true, ver });
      return out(read());
    }
    if (q.op === 'put') {
      if (q.ver !== ver) { const r = read(); r.ok = false; r.err = 'conflict'; return out(r); }
      const mj = JSON.stringify(q.m || []), sj = JSON.stringify(q.s || null);
      // 셀 하나에는 5만 자까지만 들어간다. 넘치면 저장하지 않고 알려 준다 (게임판이 「오늘 모임 마감」을 안내한다)
      if (mj.length > 49000 || sj.length > 49000) return out({ ok: false, err: 'big' });
      const changed = sh.getRange('A2').getValue() !== mj;
      sh.getRange('A1:A3').setValues([[ver + 1], [mj], [sj]]);
      if (changed) writeMembers(q.m || []);
      // 잠금을 풀기 전에 시트에 확실히 적는다 (두 기기가 거의 동시에 저장해도 한쪽이 사라지지 않게)
      SpreadsheetApp.flush();
      return out({ ok: true, ver: ver + 1 });
    }
    return out({ ok: false, err: 'op' });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return out({ ok: true, hello: '민턴보드' });
}

// 게임판 데이터는 숨김 시트 _data에 보관
function dataSheet() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('_data');
  if (!sh) { sh = ss.insertSheet('_data'); sh.getRange('A1').setValue(0); sh.hideSheet(); }
  return sh;
}

// 운영진이 보기 쉽게 회원명단 탭에도 그대로 적어둠 (보기 전용)
function writeMembers(m) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName('회원명단(보기용)') || ss.insertSheet('회원명단(보기용)');
  sh.clearContents();
  // = + - @ 로 시작하는 글자는 수식으로 읽히지 않게 앞에 ' 를 붙인다
  const txt = v => { const t = String(v == null ? '' : v); return /^[=+\-@]/.test(t) ? "'" + t : t; };
  const rows = [['이름', '급수', '세부 실력', '성별', '운영진', '게스트']].concat(
    m.map(p => [txt(p.name), txt(p.grade), txt(p.lv), p.gender === 'F' ? '여' : '남', p.staff ? 'O' : '', p.guest ? 'O' : '']));
  sh.getRange(1, 1, rows.length, 6).setValues(rows);
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
