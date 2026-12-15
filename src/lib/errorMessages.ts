function extractInnerErrorText(error: unknown): string {
  if (!error) return '';
  const raw = error instanceof Error ? error.message : String(error);
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Not valid JSON
    }
  }
  return trimmed;
}

function hasHangul(text: string): boolean {
  return /[가-힣]/.test(text);
}

export function toKoreanErrorMessage(
  error: unknown,
  fallback = '요청을 처리하는 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.',
): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = extractInnerErrorText(error);
  const lower = `${code} ${msg}`.toLowerCase();

  if (
    lower.includes('did not match') ||
    lower.includes('expected pattern') ||
    lower.includes('unexpected token') ||
    lower.includes('json.parse')
  ) {
    return '데이터 형식이 올바르지 않거나 응답을 해석하지 못했습니다. 입력값을 확인하거나 새로고침 후 다시 시도해 주세요.';
  }

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return '접근 권한이 없거나 초대 코드·방 멤버 인증이 확인되지 않았습니다. 로그인 상태와 초대 코드(0116)를 확인해 주세요.';
  }

  if (lower.includes('unauthenticated') || lower.includes('auth/user-token-expired')) {
    return '로그인 인증이 만료되었습니다. 다시 로그인해 주세요.';
  }

  if (lower.includes('popup-closed-by-user')) {
    return 'Google 로그인 창이 닫혔습니다. 다시 시도해 주세요.';
  }

  if (lower.includes('popup-blocked')) {
    return '브라우저에서 로그인 팝업이 차단되었습니다. 팝업 차단을 해제한 뒤 다시 시도해 주세요.';
  }

  if (lower.includes('unauthorized-domain')) {
    return '현재 배포 도메인이 Firebase 승인 도메인에 등록되지 않았습니다. Firebase 콘솔에서 도메인을 추가해 주세요.';
  }

  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return '오늘의 무료 Firebase 사용량을 초과했습니다. 내일(태평양 표준시 자정) 이후 다시 이용할 수 있습니다.';
  }

  if (
    lower.includes('unavailable') ||
    lower.includes('client is offline') ||
    lower.includes('network-request-failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('load failed')
  ) {
    return '네트워크 또는 Firebase 서버에 연결할 수 없습니다. 인터넷 연결 상태를 확인해 주세요.';
  }

  if (lower.includes('not-found')) {
    return '요청한 달력 방 또는 문서를 찾을 수 없습니다.';
  }

  if (lower.includes('already-exists')) {
    return '이미 등록되어 있는 항목입니다.';
  }

  if (lower.includes('invalid-argument') || lower.includes('failed-precondition')) {
    return '입력한 값이나 요청 조건이 올바르지 않습니다. 내용을 다시 확인해 주세요.';
  }

  if (msg && hasHangul(msg)) {
    return msg;
  }

  return fallback;
}
