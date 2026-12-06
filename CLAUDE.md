@AGENTS.md

# kangcalculate

## 1. 프로젝트 목적

급여 담당자용 브라우저 도구. 급여명세서 PDF를 브라우저 안에서 읽어 정산 입력값을 만들고, 결과를 엑셀 정산표에 붙여넣기 좋게 복사한다. 명세서 PDF는 서버로 보내지 않는다. 회원사·구성원 데이터는 Supabase에 저장할 예정이며, 어떤 항목을 저장할지는 정해지지 않음 (확인 필요).

- `/` 회원사 입력(시작 화면): 회원사를 입력하면 `/companies/[name]` 구성원 목록으로 이동. 왼쪽 사이드바에 회원사 목록
- `/companies/[name]` 구성원 목록: 아직 빈 틀. 구성원 데이터는 DB 작업 때 연결 (확인 필요)
- `/insurance` 급여명세서 보험료 합산기: 명세서에서 월급여·건강보험·장기요양·비과세를 읽어 국민건강보험공단 '퇴직(연말)정산 보험료 모의계산'과 같은 식으로 정산보험료를 계산
- `/dc` 퇴직연금 DC형 납입액: 근로자별 연도 임금총액 ÷ 12(올림)로 납입액을 산정하고 산정내역 PDF를 만든다

원래 정적 웹앱(HTML/JS + Go 실행 파일)이었고 Next.js로 옮겼다. 사용자는 사내 급여 담당자로 추정 (확인 필요). 배포 방식(Vercel, 사내 서버, 로컬 실행)은 정해지지 않음 (확인 필요).

## 2. 기술 스택

- Next.js 16.5 (App Router, Turbopack). `cacheComponents`, `partialPrefetching` 켜짐
- React 19.3, TypeScript 5 (strict)
- ESLint 10 + `eslint-config-next`
- Supabase (`@supabase/supabase-js`, `@supabase/ssr`): 클라이언트 헬퍼는 `lib/supabase/`(server·client·proxy). 프로젝트 MCP 서버는 `.mcp.json`. 아직 화면에서 쓰지 않음
- pdf.js (Mozilla, 2023년 빌드 3.x로 추정, 확인 필요): `public/lib/`에 원본 파일로 두고 런타임에 불러옴
- 폰트: `next/font/google`의 IBM Plex Sans KR, IBM Plex Mono
- 스타일: `app/globals.css` 단일 파일(원본 style.css 이식)
- Tailwind 4는 package.json과 `next.config.ts`에 남아 있지만 코드에서 쓰지 않는다. 제거할지 확인 필요
- 개발 환경: Windows, Node 26.13 / npm 11.20 (지원 Node 버전은 고정 안 됨, 확인 필요)

## 3. 명령

```
npm install            # 설치
npm run dev            # 개발 서버 http://localhost:3000
npx tsc --noEmit       # 타입 검사
npm run lint           # = eslint
npm run build          # 프로덕션 빌드
npm run start          # 빌드 결과 실행
```

테스트: 아직 없다. 계산 로직(`lib/nhis.ts`, `lib/dc.ts`)부터 단위 테스트를 붙일 예정 (도구 선택 확인 필요).

## 4. 코딩 규칙

구조
- `lib/`: 순수 로직. React·DOM 상태에 의존하지 않는다(`dcPdf.ts`, `pdfjs.ts`는 브라우저 API만 사용).
- `components/`: 화면. 모두 클라이언트 컴포넌트(`"use client"`). 공용 UI는 `components/ui.tsx`.
- `app/`: 라우트. 페이지는 서버 컴포넌트로 두고 metadata와 화면 컴포넌트만 렌더한다.
- 동적 라우트의 `params`, 레이아웃에서 `usePathname`을 쓰는 컴포넌트(SiteNav, Sidebar)는 `<Suspense>` 안에 둔다. 빠지면 `next build`가 사전 렌더링 오류로 실패한다.

Next.js
- 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 확인한다(AGENTS.md).
- `cacheComponents` 때문에 렌더 중에 `Date.now()`, `new Date()`, `Math.random()`, `crypto.randomUUID()`를 부르지 않는다. 이벤트 핸들러 안에서만 쓴다.
- `localStorage`는 `lib/useStored.ts`로만 읽고 쓴다(하이드레이션 불일치 방지).

스타일
- UI 문구는 한국어. 금액은 `lib/format.ts`의 `fmt`(ko-KR, 반올림)로 표시한다.
- 새 스타일은 `app/globals.css`의 기존 CSS 변수(`--accent`, `--line` 등)를 쓴다. 다크 모드 값도 함께 정한다.
- 접근성: 입력에는 label 또는 `aria-label`, 아이콘은 `aria-hidden`.

계산
- 정산식은 공단 모의계산을 그대로 옮긴 것이다. 절사(10원 단위 버림), 올림 같은 처리를 임의로 바꾸지 않는다.
- 계산을 바꾸면 손으로 검산한 예시를 커밋/PR 설명에 적는다.

## 5. 보안상 주의할 파일

- `.env.local`: Supabase URL과 publishable 키. 커밋하지 않는다(`.gitignore`). Claude는 읽고 쓸 수 없다(`.claude/settings.json`에서 차단) — 값이 바뀌면 사람이 직접 고친다.
- Supabase secret/service_role 키: 코드, `NEXT_PUBLIC_` 변수, 클라이언트 번들에 절대 넣지 않는다. publishable 키만 브라우저에 노출해도 된다.
- Supabase 테이블: 행 수준 보안(RLS)을 켜지 않은 테이블을 만들지 않는다. 테이블 생성·마이그레이션·데이터 삭제는 사람에게 확인받고 실행한다.
- 급여명세서 PDF, 엑셀 정산표: 실명·주민번호·임금이 들어 있다. 저장소, 커밋, 로그, 테스트 데이터, 스크린샷에 넣지 않는다. 예시는 가짜 값으로 만든다.
- `localStorage`: 회원사 목록·선택(`members`), 회사명(`dc`), 비과세 항목(`nontax`)만 저장한다. 근로자 명단·주민번호·임금은 메모리에만 둔다.
- 외부 요청: Supabase 외에는 분석 도구, 외부 API, CDN 스크립트를 추가하지 않는다(폰트는 빌드 때 자체 호스팅됨).
- `public/lib/`: pdf.js 원본. 수정하지 않는다. 버전을 바꿀 때는 공식 배포본으로 교체한다.
- `lib/nhis.ts`의 `NHIS_RATES`, `NHIS_PAY_LIMITS`: 연도별 공단 기준값. 고시 근거 없이 바꾸지 않는다.
- `.claude/settings.local.json`: 개인 설정. 커밋하지 않는다.

## 6. 작업 완료 기준

- [ ] `npx tsc --noEmit` 오류 없음
- [ ] `npm run lint` 오류 없음
- [ ] `npm run build` 성공
- [ ] 바뀐 화면을 브라우저에서 직접 확인(콘솔 오류 없음). 확인 못 한 부분은 보고에 명시
- [ ] 계산 로직을 바꿨으면 검산 예시 첨부
- [ ] 개인정보가 담긴 파일이나 값이 diff에 없음
- [ ] 사용자에게 보이는 변경은 `CHANGELOG.md`에 기록
- [ ] `main`에 직접 커밋하지 않고 작업 브랜치에서 커밋
