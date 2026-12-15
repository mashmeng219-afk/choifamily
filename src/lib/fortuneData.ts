export interface DailyFortuneItem {
  grade: string;
  title: string;
  message: string;
  luckyDirection: string;
  luckyItem: string;
}

export const DAILY_FORTUNES: readonly DailyFortuneItem[] = [
  {
    grade: '대길 (大吉)',
    title: '맑은 물결 위로 반가운 소식이 당도하는 날',
    message:
      '명태가 모진 바람을 대신 막아주듯 오늘 하루 크고 작은 근심이 조용히 비켜갑니다. 미뤄두었던 따뜻한 안부 인사를 건네면 배 이상의 기쁨으로 돌아옵니다.',
    luckyDirection: '동쪽 (청람의 방위)',
    luckyItem: '따뜻한 차 한 잔',
  },
  {
    grade: '길 (吉)',
    title: '차분한 호흡 속에 귀한 인연이 깊어지는 날',
    message:
      '서두르지 않고 한 걸음씩 내딛으면 엉켜 있던 일도 매끄럽게 풀려나갑니다. 함께 달력을 나누는 식구나 친구의 말에 귀 기울여 보세요.',
    luckyDirection: '남동쪽',
    luckyItem: '푸른빛 손수건이나 필기구',
  },
  {
    grade: '중길 (中吉)',
    title: '묵은 걱정을 털어내고 가벼운 웃음을 얻는 날',
    message:
      '작은 실수가 있더라도 넉넉히 웃어넘기면 오히려 전화위복의 계기가 됩니다. 오후 시간대에는 잠깐 하늘을 올려다보며 숨을 고르는 여유가 복을 부릅니다.',
    luckyDirection: '북동쪽',
    luckyItem: '담백한 간식',
  },
  {
    grade: '소길 (小吉)',
    title: '소소한 일상 속에서 단단한 보람을 찾는 날',
    message:
      '화려한 변화보다 늘 하던 자리를 정돈하고 지키는 마음이 큰 복을 부릅니다. 오늘의 일정을 차근히 챙기면 저녁 무렵 뿌듯한 만족감이 찾아옵니다.',
    luckyDirection: '정남쪽',
    luckyItem: '깨끗한 유리컵',
  },
  {
    grade: '길 (吉)',
    title: '막혔던 물길이 트이고 새로운 생각이 맑아지는 날',
    message:
      '오래 고민하던 일에 뜻밖의 실마리가 보입니다. 혼자 끙끙대기보다 가까운 이에게 가볍게 이야기를 나누어 보면 좋은 지혜를 얻을 수 있습니다.',
    luckyDirection: '서쪽',
    luckyItem: '좋아하는 노래 한 곡',
  },
  {
    grade: '대길 (大吉)',
    title: '집안과 마음에 온기가 가득 차오르는 날',
    message:
      '액운은 명태에 묶어 띄워 보내고 반가운 웃음만 곁에 남는 날입니다. 오늘 나누는 식사와 대화가 앞으로의 든든한 버팀목이 되어 줄 것입니다.',
    luckyDirection: '북쪽',
    luckyItem: '둥근 그릇에 담긴 과일',
  },
  {
    grade: '중길 (中吉)',
    title: '작은 다정함이 큰 행운으로 되돌아오는 날',
    message:
      '먼저 건넨 칭찬 한마디와 짧은 배려가 주변 공기를 부드럽게 바꿉니다. 급한 결정은 한 번만 더 살핀 뒤 움직이면 더욱 안전하고 이롭습니다.',
    luckyDirection: '남서쪽',
    luckyItem: '작은 메모지',
  },
  {
    grade: '길 (吉)',
    title: '고요한 바람처럼 마음이 흔들리지 않는 날',
    message:
      '주변의 분주함에 휩쓸리지 않고 나만의 속도를 지킬 수 있는 날입니다. 하루 끝에 따뜻한 물로 피로를 씻어내면 내일의 기운이 한결 맑아집니다.',
    luckyDirection: '정동쪽',
    luckyItem: '은은한 비누 향',
  },
] as const;
