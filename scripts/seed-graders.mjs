// 생성: 2026-11-27 14:02 KST
// 채점용 계정 5개를 만들거나 맞추고 프로필을 넣음(DESIGN 9.1절, 공고 4.2절). 로컬에서만 실행함.
// .env.grader(계정)와 .env.local의 SUPABASE_SECRET_KEY를 읽음. 비밀번호는 출력하지 않음.
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';

for (const f of ['.env.local', '.env.grader']) if (existsSync(f)) process.loadEnvFile(f);

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음`);
  return v;
};

const admin = createClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const ACCOUNTS = [
  ['setter1', 'setter'],
  ['setter2', 'setter'],
  ['player1', 'player'],
  ['player2', 'player'],
  ['player3', 'player'],
];

// 이메일로 기존 사용자 찾기(사용자 수가 적으므로 앞쪽 몇 쪽만 봄)
async function findUser(email) {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`사용자 목록 실패: ${error.message}`);
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

let failed = 0;
for (const [key, role] of ACCOUNTS) {
  const K = key.toUpperCase();
  const email = need(`GRADER_${K}_EMAIL`);
  const password = need(`GRADER_${K}_PASSWORD`);
  const name = need(`GRADER_${K}_NAME`);
  try {
    let user = await findUser(email);
    let how;
    if (user) {
      const { error } = await admin.auth.admin.updateUserById(user.id, { password, email_confirm: true });
      if (error) throw new Error(`계정 맞추기 실패: ${error.message}`);
      how = 'updated';
    } else {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw new Error(`계정 만들기 실패: ${error.message}`);
      user = data.user;
      how = 'created';
    }
    const { error: pe } = await admin
      .from('qz_profiles')
      .upsert({ user_id: user.id, display_name: name, role }, { onConflict: 'user_id' });
    if (pe) throw new Error(`프로필 실패: ${pe.message}`);
    console.log(`${key} ok (${how}) ${email} ${role} ${name}`);
  } catch (e) {
    failed++;
    console.log(`${key} FAIL ${email} — ${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
