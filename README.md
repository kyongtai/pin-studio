# Pin Studio Web ALPHA 05
Pinterest API v5 연결용 Vercel 웹앱 프로젝트.

## 구현
- 모바일 웹 UI
- Pinterest OAuth 2.0 연결 및 CSRF state 검사
- AES-256-GCM 암호화 HttpOnly 세션 쿠키
- 액세스 토큰 만료 시 refresh token 갱신
- 보드 목록 조회
- 이미지 파일을 Vercel Blob에 업로드한 뒤 Pinterest Create Pin API 호출
- Redbubble 기본 링크

## 미구현
- AI 이미지 분석 및 제목/설명 자동 생성
- 예약 게시/백그라운드 작업
- 다중 사용자 및 정식 보안 감사

## 배포 순서
1. 이 프로젝트를 GitHub 저장소에 올리고 Vercel에서 Import 합니다.
2. Vercel Storage에서 Blob 저장소를 만들고 `BLOB_READ_WRITE_TOKEN`을 준비합니다.
3. Vercel Environment Variables에 `.env.example`의 항목을 등록합니다.
4. `APP_URL`에는 실제 배포 주소를 입력합니다.
5. Pinterest 개발자 설정의 Redirect URI에 다음 주소를 정확히 등록합니다.
   `https://YOUR-APP.vercel.app/api/oauth/callback`
6. 권한은 `boards:read`, `pins:write`, `user_accounts:read`를 요청합니다.
7. 재배포 후 웹앱에서 Pinterest 계정 연결을 누릅니다.

## 보안 및 주의
- 이전 채팅에 입력한 Client Secret과 Access Token은 폐기/재발급 후 사용하세요.
- Secret과 토큰은 브라우저 코드에 넣지 않습니다.
- 게시할 이미지는 Vercel Blob의 공개 URL에 업로드됩니다. 민감한 이미지는 올리지 마세요.
- 현재 이미지는 15MB 이하, JPG/PNG/WEBP 권장입니다.
- Pinterest 앱의 승인 등급/권한에 따라 실제 게시가 거부될 수 있습니다.
