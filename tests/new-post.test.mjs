import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dateParts } from '../src/lib/posts-pure.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_SCRIPT = join(REPO_ROOT, 'scripts', 'new-post.mjs');
const SOURCE_POSTS_PURE = join(REPO_ROOT, 'src', 'lib', 'posts-pure.mjs');

function seoulToday() {
	const { year, month, day } = dateParts(new Date());
	return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function withTempWorkspace(fn) {
	const dir = mkdtempSync(join(tmpdir(), 'blog-new-post-test-'));
	const scriptsDir = join(dir, 'scripts');
	mkdirSync(scriptsDir, { recursive: true });
	const scriptPath = join(scriptsDir, 'new-post.mjs');
	copyFileSync(SOURCE_SCRIPT, scriptPath);
	// new-post.mjs 가 '../src/lib/posts-pure.mjs' 를 import 한다 (이 파일은 다른 것을 import 하지 않음).
	const libDir = join(dir, 'src', 'lib');
	mkdirSync(libDir, { recursive: true });
	copyFileSync(SOURCE_POSTS_PURE, join(libDir, 'posts-pure.mjs'));

	const run = (args = [], env = {}) =>
		spawnSync(process.execPath, [scriptPath, ...args], {
			cwd: dir,
			encoding: 'utf8',
			env: { ...process.env, ...env },
		});

	try {
		return fn({ dir, run });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

describe('new-post 스크립트', () => {
	test('임시 폴더에서 파일 경로와 머리말·본문 틀을 올바르게 만든다', () => {
		withTempWorkspace(({ dir, run }) => {
			const res = run([
				'--title',
				"오늘의 기록: Astro's Test 101",
				'--category',
				'회고',
				'--date',
				'2026-11-11',
			]);
			assert.equal(res.status, 0, res.stderr);

			const expected = join(
				dir,
				'src',
				'content',
				'blog',
				'2026',
				'11',
				'2026-11-11-astro-s-test-101.md',
			);
			assert.equal(existsSync(expected), true);

			const content = readFileSync(expected, 'utf8');
			assert.match(content, /^---\n/);
			assert.match(content, /title: '오늘의 기록: Astro''s Test 101'/);
			assert.match(content, /description: ''/);
			assert.match(content, /pubDate: '2026-11-11'/);
			assert.match(content, /category: '회고'/);
			assert.match(content, /tags: \[\]/);
			assert.match(content, /draft: true/);
			assert.match(content, /## 무슨 일이 있었나/);
			assert.match(content, /## 다음에는/);
		});
	});

	test('한글만 있는 제목이면 날짜만으로 파일 이름을 만들고 긴 제목도 처리한다', () => {
		withTempWorkspace(({ dir, run }) => {
			const longKoreanTitle = '가나다라마바사아자차'.repeat(12); // 120자 한글 제목
			const res = run([
				'--title',
				longKoreanTitle,
				'--category',
				'아키텍처',
				'--date',
				'2026-03-05',
			]);
			assert.equal(res.status, 0, res.stderr);

			const expected = join(dir, 'src', 'content', 'blog', '2026', '03', '2026-03-05.md');
			assert.equal(existsSync(expected), true);
			assert.ok(readFileSync(expected, 'utf8').includes(`title: '${longKoreanTitle}'`));
		});
	});

	test('중복 실행은 실패하고 이미 있는 파일을 덮어쓰지 않는다', () => {
		withTempWorkspace(({ dir, run }) => {
			const args = [
				'--title',
				'Duplicate Check',
				'--category',
				'회고',
				'--date',
				'2026-11-11',
			];
			const first = run(args);
			assert.equal(first.status, 0, first.stderr);

			const created = join(
				dir,
				'src',
				'content',
				'blog',
				'2026',
				'11',
				'2026-11-11-duplicate-check.md',
			);
			writeFileSync(created, '직접 수정한 본문 보관 확인', 'utf8');

			const second = run(args);
			assert.notEqual(second.status, 0);
			assert.match(second.stderr, /이미 같은 파일이 있습니다/);
			assert.equal(readFileSync(created, 'utf8'), '직접 수정한 본문 보관 확인');
		});
	});

	test('빈 제목·공백 제목·누락된 필수 인자·잘못된 날짜는 실패한다', () => {
		withTempWorkspace(({ dir, run }) => {
			for (const badArgs of [
				['--title', '', '--category', '회고', '--date', '2026-11-11'],
				['--title', '   \t  ', '--category', '회고', '--date', '2026-11-11'],
				['--category', '회고', '--date', '2026-11-11'],
				['--title', '제목', '--category', '', '--date', '2026-11-11'],
				['--title', '제목', '--category', '회고', '--date', ''],
				['--title', '제목', '--category', '회고', '--date', '   '],
				['--title', '제목', '--category', '회고', '--date', '2026-02-30'],
				['--title', '제목', '--category', '회고', '--date', '2026-11-11', '--slug', '한글만'],
			]) {
				const res = run(badArgs, { TZ: 'UTC' });
				assert.notEqual(res.status, 0, `실패해야 하는 인자: ${badArgs.join(' ')}`);
			}
			assert.equal(existsSync(join(dir, 'src', 'content', 'blog')), false);
		});
	});

	test('--date 없이 TZ=UTC 로 실행하면 서울 날짜로 파일을 만든다', () => {
		withTempWorkspace(({ dir, run }) => {
			// 실행 도중 서울 날짜가 바뀌어도 걸리지 않게 실행 전·후 날짜를 둘 다 받아 준다.
			const before = seoulToday();
			const res = run(['--title', 'Seoul Date', '--category', 'test'], { TZ: 'UTC' });
			const after = seoulToday();
			assert.equal(res.status, 0, res.stderr);

			const match = res.stdout.match(/만들었습니다: (\S+)/);
			assert.ok(match, res.stdout);
			const created = match[1];
			const parts = created.split('/');
			assert.equal(parts.slice(0, 3).join('/'), 'src/content/blog', created);

			const fileName = parts.at(-1);
			const date = fileName?.match(/^(\d{4}-\d{2}-\d{2})-/)?.[1];
			assert.ok(date, created);
			assert.ok(
				date === before || date === after,
				`파일 날짜 ${date} 가 서울 날짜(${before}/${after})와 다름`,
			);

			const [year, month] = date.split('-');
			assert.equal(parts[3], year, created);
			assert.equal(parts[4], month, created);
			assert.ok(fileName.startsWith(`${date}-`), fileName);

			const expected = join(dir, 'src', 'content', 'blog', year, month, `${date}-seoul-date.md`);
			assert.equal(existsSync(expected), true);
			assert.match(readFileSync(expected, 'utf8'), new RegExp(`pubDate: '${date}'`));

			// 한글만 있는 제목도 --date 없이 TZ=UTC 에서 서울 날짜(YYYY-MM-DD.md)로 만들어진다.
			const koBefore = seoulToday();
			const koRes = run(['--title', '날짜 시험', '--category', 'test'], { TZ: 'UTC' });
			const koAfter = seoulToday();
			assert.equal(koRes.status, 0, koRes.stderr);

			const koMatch = koRes.stdout.match(/만들었습니다: (\S+)/);
			assert.ok(koMatch, koRes.stdout);
			const koDate = koMatch[1].match(/(\d{4}-\d{2}-\d{2})\.md$/)?.[1];
			assert.ok(koDate, koMatch[1]);
			assert.ok(
				koDate === koBefore || koDate === koAfter,
				`파일 날짜 ${koDate} 가 서울 날짜(${koBefore}/${koAfter})와 다름`,
			);
			const [koYear, koMonth] = koDate.split('-');
			const koExpected = join(dir, 'src', 'content', 'blog', koYear, koMonth, `${koDate}.md`);
			assert.equal(existsSync(koExpected), true);
			assert.match(readFileSync(koExpected, 'utf8'), new RegExp(`pubDate: '${koDate}'`));
		});
	});

	test('다른 시간대(America/Los_Angeles·Etc/GMT+12·Pacific/Kiritimati)에서도 서울 날짜를 쓰고 --date 는 그대로 유지한다', () => {
		// Etc/GMT+12(UTC-12) 와 Pacific/Kiritimati(UTC+14) 를 함께 돌리면
		// 하루 어느 시각에 시험해도 최소 한 시간대는 서울과 날짜가 달라서 회귀를 놓치지 않는다.
		for (const tz of ['America/Los_Angeles', 'Etc/GMT+12', 'Pacific/Kiritimati']) {
			withTempWorkspace(({ dir, run }) => {
				const before = seoulToday();
				const res = run(['--title', 'Timezone Check', '--category', 'test'], { TZ: tz });
				const after = seoulToday();
				assert.equal(res.status, 0, `[${tz}] ${res.stderr}`);

				const match = res.stdout.match(/만들었습니다: (\S+)/);
				assert.ok(match, `[${tz}] ${res.stdout}`);
				const created = match[1];
				const date = created.match(/\/(\d{4}-\d{2}-\d{2})-timezone-check\.md$/)?.[1];
				assert.ok(date, `[${tz}] ${created}`);
				assert.ok(
					date === before || date === after,
					`[${tz}] 파일 날짜 ${date} 가 서울 날짜(${before}/${after})와 다름`,
				);

				const [year, month] = date.split('-');
				const expected = join(dir, 'src', 'content', 'blog', year, month, `${date}-timezone-check.md`);
				assert.equal(existsSync(expected), true, `[${tz}] ${expected}`);
				assert.match(readFileSync(expected, 'utf8'), new RegExp(`pubDate: '${date}'`));

				// --date 를 명시하면 TZ 와 상관없이 지정한 날짜가 경로·파일 이름·pubDate 에 그대로 쓰인다.
				const explicit = run(
					['--title', 'Explicit Date', '--category', 'test', '--date', '2026-01-02'],
					{ TZ: tz },
				);
				assert.equal(explicit.status, 0, `[${tz}] ${explicit.stderr}`);

				const explicitPath = join(
					dir,
					'src',
					'content',
					'blog',
					'2026',
					'01',
					'2026-01-02-explicit-date.md',
				);
				assert.equal(existsSync(explicitPath), true, `[${tz}] ${explicitPath}`);
				assert.match(readFileSync(explicitPath, 'utf8'), /pubDate: '2026-01-02'/);
			});
		}
	});

	test('대상 폴더에 쓰기 권한이 없으면 실패한다', (t) => {
		if (typeof process.getuid === 'function' && process.getuid() === 0) {
			t.skip('root 계정에서는 읽기 전용 폴더 권한 제한이 적용되지 않음');
			return;
		}
		withTempWorkspace(({ dir, run }) => {
			const targetMonthDir = join(dir, 'src', 'content', 'blog', '2026', '11');
			mkdirSync(targetMonthDir, { recursive: true });
			chmodSync(targetMonthDir, 0o555);
			try {
				const res = run([
					'--title',
					'Permission Denied Post',
					'--category',
					'회고',
					'--date',
					'2026-11-11',
				]);
				assert.notEqual(res.status, 0);
			} finally {
				chmodSync(targetMonthDir, 0o755);
			}
		});
	});
});
